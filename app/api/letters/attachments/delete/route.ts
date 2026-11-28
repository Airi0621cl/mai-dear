import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const maxDuration = 60;

const BUCKET = "letter-attachments";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization");
    const token = authorization?.startsWith("Bearer ")
      ? authorization.slice(7).trim()
      : null;

    if (!token) return jsonError("ログインが必要です。", 401);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!supabaseUrl || !supabaseKey) {
      throw new Error("Supabaseの接続情報がありません。");
    }

    const userSupabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: { user }, error: authError } =
      await userSupabase.auth.getUser(token);
    if (authError || !user) {
      return jsonError("ログインを確認できませんでした。", 401);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError("リクエストの形式が正しくありません。", 400);
    }

    const attachmentId =
      body && typeof body === "object" && "attachmentId" in body
        ? (body as { attachmentId: unknown }).attachmentId
        : undefined;

    if (!isUuid(attachmentId)) {
      return jsonError("画像IDが正しくありません。", 400);
    }

    // The RPC verifies the authenticated owner, draft status, and lease.
    const { data: started, error: startError } = await userSupabase.rpc(
      "begin_mai_dear_attachment_delete",
      { p_attachment_id: attachmentId }
    );

    if (startError) {
      console.error("画像削除開始エラー:", startError);
      return jsonError(
        "画像の削除を開始できませんでした。少し待ってから再度お試しください。",
        409
      );
    }

    const job = Array.isArray(started) ? started[0] : null;
    if (!job || !isUuid(job.job_id) || !isUuid(job.lease_token) ||
        typeof job.storage_path !== "string") {
      throw new Error("画像削除ジョブの応答が不正です。");
    }

    // Defense in depth: never trust a path supplied by the browser.
    if (!job.storage_path.startsWith(`${user.id}/`) ||
        job.storage_path.split("/").length !== 3) {
      throw new Error("画像の保存先が正しくありません。");
    }

    // Removing a missing object is safe to retry; the completion RPC
    // independently checks storage.objects before deleting the DB row.
    const { error: removeError } = await supabaseAdmin.storage
      .from(BUCKET)
      .remove([job.storage_path]);

    if (removeError) {
      console.error("画像Storage削除エラー:", removeError);
      return jsonError(
        "画像を削除できませんでした。時間をおいて再度お試しください。",
        500
      );
    }

    const { data: finished, error: finishError } = await userSupabase.rpc(
      "finish_mai_dear_attachment_delete",
      { p_job_id: job.job_id, p_lease_token: job.lease_token }
    );

    if (finishError || finished !== true) {
      console.error("画像削除完了エラー:", finishError);
      return jsonError(
        "画像の整理が途中で止まりました。少し待ってから再度お試しください。",
        500
      );
    }

    return NextResponse.json({ deleted: true, attachmentId });
  } catch (error) {
    console.error("画像削除APIエラー:", error);
    return jsonError("画像の削除中にエラーが発生しました。", 500);
  }
}
