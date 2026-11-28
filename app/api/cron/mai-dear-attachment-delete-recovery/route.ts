
import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";



const BUCKET = "letter-attachments";
const MAX_JOBS = 20;

type RecoveryJob = {
  job_id: string;
  attachment_id: string;
  letter_id: string;
  storage_path: string;
  lease_token: string;
};

function validCronAuthorization(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");

  if (!secret || !header?.startsWith("Bearer ")) {
    return false;
  }

  const provided = Buffer.from(header.slice(7), "utf8");
  const expected = Buffer.from(secret, "utf8");

  return (
    provided.length === expected.length &&
    timingSafeEqual(provided, expected)
  );
}

export async function GET(request: NextRequest) {
  if (!validCronAuthorization(request)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  // Do not allow deletion until explicitly enabled.
  if (process.env.MAI_DEAR_DELETE_RECOVERY_ENABLED !== "true") {
    return NextResponse.json({
      enabled: false,
      processed: 0,
      message: "Recovery is disabled.",
    });
  }

  try {
    const { data: candidates, error: listError } =
      await supabaseAdmin.rpc(
        "list_mai_dear_stalled_attachment_deletes",
        { p_limit: MAX_JOBS }
      );

    if (listError) {
      throw listError;
    }

    let recovered = 0;
    let skipped = 0;
    let failed = 0;

    for (const candidate of candidates ?? []) {
      const { data: claimed, error: claimError } =
        await supabaseAdmin.rpc(
          "claim_mai_dear_stalled_attachment_delete",
          { p_job_id: candidate.job_id }
        );

      if (claimError) {
        console.error("Recovery claim failed:", claimError);
        failed += 1;
        continue;
      }

      const job = (Array.isArray(claimed)
        ? claimed[0]
        : null) as RecoveryJob | null;

      if (
        !job ||
        !job.job_id ||
        !job.lease_token ||
        !job.storage_path
      ) {
        skipped += 1;
        continue;
      }

      // Confirm the path structure before using service-role Storage.
      const expectedPrefix =
        `${candidate.letter_id}`;

      const parts = job.storage_path.split("/");

      if (
        parts.length !== 3 ||
        parts[1] !== expectedPrefix ||
        job.letter_id !== candidate.letter_id ||
        job.attachment_id !== candidate.attachment_id
      ) {
        console.error("Recovery path mismatch:", job.job_id);
        failed += 1;
        continue;
      }

      const { error: removeError } =
        await supabaseAdmin.storage
          .from(BUCKET)
          .remove([job.storage_path]);

      if (removeError) {
        console.error("Recovery storage removal failed:", removeError);
        failed += 1;
        continue;
      }

      const { data: finished, error: finishError } =
        await supabaseAdmin.rpc(
          "finish_mai_dear_stalled_attachment_delete",
          {
            p_job_id: job.job_id,
            p_lease_token: job.lease_token,
          }
        );

      if (finishError || finished !== true) {
        console.error("Recovery finish failed:", {
          jobId: job.job_id,
          error: finishError,
        });
        failed += 1;
        continue;
      }

      recovered += 1;
    }

    return NextResponse.json({
      enabled: true,
      examined: candidates?.length ?? 0,
      recovered,
      skipped,
      failed,
    });
  } catch (error) {
    console.error("Attachment delete recovery failed:", error);

    return NextResponse.json(
      { error: "Recovery failed" },
      { status: 500 }
    );
  }
}
