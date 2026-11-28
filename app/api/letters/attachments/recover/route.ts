
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { cleanupExpiredUpload } from
  "@/lib/mai-dear-upload-cleanup";

export const maxDuration = 60;

function jsonError(
  message: string,
  status: number
) {
  return NextResponse.json(
    { error: message },
    { status }
  );
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();

  try {
    // ① ログイン確認

    const authorization =
      request.headers.get("authorization");

    const token = authorization?.startsWith("Bearer ")
      ? authorization.slice(7).trim()
      : null;

    if (!token) {
      return jsonError(
        "ログインが必要です。",
        401
      );
    }

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const supabaseKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      throw new Error(
        "Supabaseの接続情報がありません。"
      );
    }

    const supabase = createClient(
      supabaseUrl,
      supabaseKey,
      {
        global: {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return jsonError(
        "ログインを確認できませんでした。",
        401
      );
    }

    // ② お手紙IDを確認

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return jsonError(
        "リクエストの形式が正しくありません。",
        400
      );
    }

    const letterId =
      body &&
      typeof body === "object" &&
      "letterId" in body
        ? body.letterId
        : undefined;

    if (!isUuid(letterId)) {
      return jsonError(
        "お手紙IDが正しくありません。",
        400
      );
    }

    // ③ 本人のアップロードジョブを取得

    const { data: jobs, error: jobsError } =
      await supabase.rpc(
        "get_mai_dear_recovery_jobs",
        {
          p_letter_id: letterId,
        }
      );

    if (jobsError) {
      if (jobsError.code === "P0001") {
        return jsonError(
          "対象のお手紙を確認できませんでした。",
          403
        );
      }

      throw jobsError;
    }

    // ④ 期限切れ画像を安全に整理

    const recoveryResults = [];

    for (const job of jobs ?? []) {
      // 実行時間に余裕を残す

      if (Date.now() - startedAt >= 40_000) {
        break;
      }

      if (!isUuid(job.job_id)) {
        continue;
      }

      if (
        job.job_status !== "uploading" &&
        job.job_status !== "recovering"
      ) {
        continue;
      }

      const expiresAt = Date.parse(
        job.expires_at ?? ""
      );

      if (
        !Number.isFinite(expiresAt) ||
        Date.now() < expiresAt
      ) {
        continue;
      }

      const result = await cleanupExpiredUpload(
        job.job_id,
        {
          userId: user.id,
          letterId,
        }
      );

      recoveryResults.push(result);
    }

    // ⑤ 後片付け後の最新状態を取得

    const {
      data: latestJobs,
      error: latestError,
    } = await supabase.rpc(
      "get_mai_dear_recovery_jobs",
      {
        p_letter_id: letterId,
      }
    );

    if (latestError) throw latestError;

    const cleanedCount = recoveryResults.filter(
      (result) => result.status === "cleaned"
    ).length;

    const failedCount = recoveryResults.filter(
      (result) => result.status === "failed"
    ).length;

    return NextResponse.json({
      recovered: cleanedCount > 0,
      cleanedCount,
      failedCount,
      recoveryResults,
      pendingJobs: latestJobs ?? [],
      message:
        failedCount > 0
          ? "一部の画像の整理が完了していません。"
          : cleanedCount > 0
            ? "期限切れの画像を整理しました。"
            : "画像の状態を確認しました。",
    });

  } catch (error) {
    console.error(
      "画像復旧APIエラー:",
      error
    );

    return jsonError(
      "画像の状態を確認できませんでした。",
      500
    );
  }
}
