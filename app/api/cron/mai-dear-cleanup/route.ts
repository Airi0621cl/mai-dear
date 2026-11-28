
import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

import { supabaseAdmin } from "@/lib/supabase-admin";

import { cleanupExpiredUpload } from
  "@/lib/mai-dear-upload-cleanup";

export const maxDuration = 60;

const BATCH_SIZE = 20;
const TIME_BUDGET_MS = 40_000;
const ORPHAN_BATCH_SIZE = 20;

function validCronAuthorization(
  request: NextRequest
): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");

  if (!secret || !header?.startsWith("Bearer ")) {
    return false;
  }

  const provided = Buffer.from(
    header.slice("Bearer ".length),
    "utf8"
  );

  const expected = Buffer.from(
    secret,
    "utf8"
  );

  return (
    provided.length === expected.length &&
    timingSafeEqual(provided, expected)
  );
}

export async function GET(request: NextRequest) {
  const startedAt = Date.now();

  // ① Cronの認証

  if (!validCronAuthorization(request)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  // ② 本番実行の安全スイッチ
  // 明示的に有効化するまで削除しない

  if (
    process.env.MAI_DEAR_UPLOAD_CLEANUP_ENABLED
      !== "true"
  ) {
    return NextResponse.json({
      enabled: false,
      mode: "disabled",
      note: "Upload cleanup is disabled.",
    });
  }

  try {
    // ③ 期限切れアップロードを取得

    const { data: jobs, error: jobsError } =
      await supabaseAdmin.rpc(
        "list_mai_dear_expired_uploads",
        {
          p_limit: BATCH_SIZE,
        }
      );

    if (jobsError) throw jobsError;

    let processed = 0;
    let cleaned = 0;
    let skipped = 0;
    let failed = 0;

    // ④ 不成立画像を順番に整理

    for (const job of jobs ?? []) {
      if (
        Date.now() - startedAt >= TIME_BUDGET_MS
      ) {
        break;
      }

      const result = await cleanupExpiredUpload(
        job.job_id
      );

      processed += 1;

      if (result.status === "cleaned") {
        cleaned += 1;
      } else if (result.status === "skipped") {
        skipped += 1;
      } else {
        failed += 1;
      }
    }

// 孤立画像の検出・後片付け

let orphanDetected = 0;
let orphanCleaned = 0;
let orphanSkipped = 0;
let orphanFailed = 0;

if (Date.now() - startedAt < TIME_BUDGET_MS) {
  const {
    data: orphanImages,
    error: orphanListError,
  } = await supabaseAdmin.rpc(
    "list_mai_dear_orphan_attachments",
    {
      p_limit: ORPHAN_BATCH_SIZE,
    }
  );

  if (orphanListError) throw orphanListError;

  orphanDetected = (orphanImages ?? []).length;

  for (const orphan of orphanImages ?? []) {
    if (
      Date.now() - startedAt >= TIME_BUDGET_MS
    ) {
      break;
    }

    try {
      const storagePath = orphan.storage_path;

      // 保存先形式の確認

      if (
        typeof storagePath !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i.test(
          storagePath
        )
      ) {
        throw new Error("Invalid orphan path");
      }

      // 削除直前にSupabase側で再確認

      const {
        data: canDelete,
        error: checkError,
      } = await supabaseAdmin.rpc(
        "can_mai_dear_delete_orphan_attachment",
        {
          p_storage_path: storagePath,
        }
      );

      if (checkError) throw checkError;

      if (canDelete !== true) {
        orphanSkipped += 1;
        continue;
      }

      // Storageから孤立画像を削除

      const { error: removeError } =
        await supabaseAdmin.storage
          .from("letter-attachments")
          .remove([storagePath]);

      if (removeError) throw removeError;

      orphanCleaned += 1;

    } catch (error) {
      orphanFailed += 1;

      console.error(
        "孤立画像の後片付けエラー:",
        error
      );
    }
  }
}

    
// ⑤ 実行結果を返す

return NextResponse.json(
  {
    enabled: true,
    mode: "attachment_cleanup",
    checkedAt: new Date().toISOString(),

    detected: (jobs ?? []).length,
    processed,
    cleaned,
    skipped,
    failed,

    remainingInBatch:
      (jobs ?? []).length - processed,

    orphanDetected,
    orphanCleaned,
    orphanSkipped,
    orphanFailed,

    orphanRemainingInBatch:
      orphanDetected -
      orphanCleaned -
      orphanSkipped -
      orphanFailed,

    durationMs: Date.now() - startedAt,
  },
  {
    status:
      failed > 0 || orphanFailed > 0
        ? 500
        : 200,
  }
);


  } catch (error) {
    console.error(
      "Upload cleanup failed:",
      error
    );

    return NextResponse.json(
      {
        error: "Upload cleanup failed",
      },
      { status: 500 }
    );
  }
}
