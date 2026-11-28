import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const maxDuration = 60;

type RouteContext = { params: Promise<{ id: string }> };
const BUCKET = "letter-attachments";
const PAGE_SIZE = 100;
const MAX_PATHS = 1000; // Stop rather than silently truncate unexpected historical data.
const MAX_LEASE_WORK_MS = 40_000; // Leave substantial margin before the 5-minute lease expires.

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const authorization = request.headers.get("authorization");
    if (!authorization?.startsWith("Bearer ")) return jsonError("ログイン情報がありません。", 401);
    const token = authorization.slice(7).trim();
    if (!token) return jsonError("ログイン情報がありません。", 401);

    const { id: letterId } = await context.params;
    if (!isUuid(letterId)) return jsonError("お手紙IDが正しくありません。", 400);

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return jsonError("サーバーの接続設定を確認できませんでした。", 500);

    const userSupabase = createClient(url, key, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await userSupabase.auth.getUser(token);
    if (userError || !userData.user) return jsonError("ログイン情報を確認できませんでした。", 401);

    const { data: isAdmin, error: adminError } = await userSupabase.rpc("is_mai_dear_admin");
    if (adminError) {
      console.error("管理者権限の確認に失敗:", adminError);
      return jsonError("管理者権限を確認できませんでした。", 500);
    }
    if (isAdmin !== true) return jsonError("この操作を行う権限がありません。", 403);

    const { data: leaseToken, error: acquireError } = await userSupabase.rpc(
      "acquire_mai_dear_admin_letter_delete", { p_letter_id: letterId }
    );
    if (acquireError) {
      console.error("削除処理の開始に失敗:", acquireError);
      return jsonError("削除処理を開始できませんでした。", 500);
    }
    if (typeof leaseToken !== "string" || !isUuid(leaseToken)) {
      return jsonError("お手紙が見つからないか、画像処理中・別の削除処理中です。しばらくしてから再試行してください。", 409);
    }

    const startedAt = Date.now();
    function ensureTimeBudget() {
      if (Date.now() - startedAt >= MAX_LEASE_WORK_MS) {
        throw new Error("DELETE_TIME_BUDGET_EXCEEDED");
      }
    }

    // Do not use .select() without pagination: PostgREST may cap the returned rows.
    
async function getAllPaths(
  table:
    | "letter_attachments"
    | "mai_dear_attachment_upload_jobs"
) {
  const result: string[] = [];

  for (
    let start = 0;
    start < MAX_PATHS;
    start += PAGE_SIZE
  ) {
    ensureTimeBudget();

    const query =
      table === "letter_attachments"
        ? supabaseAdmin
            .from("letter_attachments")
            .select("storage_path,uploaded_by")
            .eq("letter_id", letterId)
            .order("storage_path", {
              ascending: true,
            })
            .range(
              start,
              start + PAGE_SIZE - 1
            )
        : supabaseAdmin
            .from("mai_dear_attachment_upload_jobs")
            .select("storage_path,status,user_id")
            .eq("letter_id", letterId)
            .order("storage_path", {
              ascending: true,
            })
            .range(
              start,
              start + PAGE_SIZE - 1
            );

    const { data, error } = await query;

    if (error) throw error;

    const rows = (data ?? []) as Array<{
      storage_path: string | null;
      status?: string;
      uploaded_by?: string;
      user_id?: string;
    }>;

    for (const row of rows) {
      if (
        row.status === "uploading" ||
        row.status === "recovering"
      ) {
        throw new Error("ACTIVE_UPLOAD_JOB");
      }

      const uploaderId =
        table === "letter_attachments"
          ? row.uploaded_by
          : row.user_id;

      if (
        typeof uploaderId !== "string" ||
        !isUuid(uploaderId) ||
        typeof row.storage_path !== "string"
      ) {
        throw new Error("INVALID_STORAGE_PATH");
      }

      const parts = row.storage_path.split("/");

      if (
        parts.length !== 3 ||
        parts[0] !== uploaderId ||
        parts[1] !== letterId ||
        !parts[2] ||
        parts[2] === "." ||
        parts[2] === ".."
      ) {
        throw new Error("INVALID_STORAGE_PATH");
      }

      result.push(row.storage_path);
    }

    if (rows.length < PAGE_SIZE) {
      return result;
    }
  }

  throw new Error("TOO_MANY_PATHS");
}


    let paths: string[];
    try {
      const attachments = await getAllPaths("letter_attachments");
      const jobs = await getAllPaths("mai_dear_attachment_upload_jobs");
      paths = [...new Set([...attachments, ...jobs])];
    } catch (error) {
      console.error("削除対象画像の取得に失敗:", error);
      return jsonError("画像情報を確認できませんでした。削除待ちの状態です。しばらくしてから再試行してください。", 500);
    }

    async function renewLease() {
      const { data, error } = await userSupabase.rpc("renew_mai_dear_admin_letter_delete", {
        p_letter_id: letterId, p_token: leaseToken,
      });
      if (error || data !== true) throw new Error("LEASE_EXPIRED");
    }

    try {
      ensureTimeBudget();
      await renewLease();
      for (let index = 0; index < paths.length; index += PAGE_SIZE) {
        ensureTimeBudget();
        await renewLease();
        const { error } = await supabaseAdmin.storage.from(BUCKET)
          .remove(paths.slice(index, index + PAGE_SIZE));
        if (error) throw error;
      }
      ensureTimeBudget();
      await renewLease();
    } catch (error) {
      console.error("画像削除・リース更新に失敗:", error);
      return jsonError("画像削除を完了できませんでした。しばらくしてから再試行してください。", 500);
    }

    // DB deletion is atomic and allowed only to the current lease holder.
    try { ensureTimeBudget(); } catch {
      return jsonError("削除処理が時間上限に達しました。しばらくしてから再試行してください。", 503);
    }
    const { data: deleted, error: finishError } = await userSupabase.rpc(
      "finish_mai_dear_admin_letter_delete", {
        p_letter_id: letterId, p_token: leaseToken,
      }
    );
    if (finishError || deleted !== true) {
      console.error("お手紙の最終削除に失敗:", finishError);
      return jsonError("お手紙の最終削除を完了できませんでした。しばらくしてから再試行してください。", 500);
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("お手紙削除APIエラー:", error);
    return jsonError("削除処理中にエラーが発生しました。", 500);
  }
}
