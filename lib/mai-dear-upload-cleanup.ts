
import "server-only";

import { supabaseAdmin } from "@/lib/supabase-admin";

const BUCKET = "letter-attachments";

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

type CleanupResult = {
  jobId: string;
  status: "cleaned" | "skipped" | "failed";
};

type CleanupScope = {
  userId: string;
  letterId: string;
};

export async function cleanupExpiredUpload(
  jobId: string,
  scope?: CleanupScope
): Promise<CleanupResult> {
  try {
    if (!isUuid(jobId)) {
      throw new Error("Invalid upload job ID");
    }

    // 利用者側からの呼び出しでは
    // 本人のジョブであることを再確認する

    if (scope) {
      const { data: ownedJob, error: ownedError } =
        await supabaseAdmin
          .from("mai_dear_attachment_upload_jobs")
          .select("id")
          .eq("id", jobId)
          .eq("user_id", scope.userId)
          .eq("letter_id", scope.letterId)
          .maybeSingle();

      if (ownedError) throw ownedError;

      if (!ownedJob) {
        return { jobId, status: "skipped" };
      }
    }

    // ① 削除対象を確定

    const { data: claimed, error: claimError } =
      await supabaseAdmin.rpc(
        "claim_mai_dear_expired_upload",
        {
          p_job_id: jobId,
        }
      );

    if (claimError) throw claimError;

    const job = Array.isArray(claimed)
      ? claimed[0]
      : null;

    if (!job) {
      return { jobId, status: "skipped" };
    }

    // ② 保存先の安全確認

    if (
      job.job_id !== jobId ||
      !isUuid(job.letter_id) ||
      !isUuid(job.user_id) ||
      typeof job.storage_path !== "string"
    ) {
      throw new Error("Invalid cleanup job");
    }

    if (
      scope &&
      (
        job.user_id !== scope.userId ||
        job.letter_id !== scope.letterId
      )
    ) {
      throw new Error("Invalid cleanup scope");
    }

    const parts = job.storage_path.split("/");

    if (
      parts.length !== 3 ||
      parts[0] !== job.user_id ||
      parts[1] !== job.letter_id ||
      !/^[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/i.test(
        parts[2]
      )
    ) {
      throw new Error("Invalid storage path");
    }

    // ③ Storageから不要な画像を削除

    const { error: removeError } =
      await supabaseAdmin.storage
        .from(BUCKET)
        .remove([job.storage_path]);

    if (removeError) throw removeError;

    // ④ 削除結果をDB側で確認

    const { data: finished, error: finishError } =
      await supabaseAdmin.rpc(
        "finish_mai_dear_expired_upload",
        {
          p_job_id: jobId,
        }
      );

    if (finishError) throw finishError;

    if (finished !== true) {
      throw new Error("Cleanup was not confirmed");
    }

    return { jobId, status: "cleaned" };

  } catch (error) {
    console.error(
      "期限切れ画像の後片付けエラー:",
      jobId,
      error
    );

    return { jobId, status: "failed" };
  }
}
