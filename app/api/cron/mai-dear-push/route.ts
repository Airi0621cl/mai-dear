import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { setVapidDetails, sendNotification } from "web-push";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const maxDuration = 60;

const BATCH_SIZE = 20;
const TIME_BUDGET_MS = 40_000;
const PUSH_TIMEOUT_MS = 8_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENTS = new Set(["letter_published", "user_reply", "admin_reply", "letter_resolved"]);

type Claim = { job_id: string; claim_token: string; attempt_count: number };
type Delivery = {
  job_id: string; recipient_user_id: string; subscription_id: string;
  registration_version: string; endpoint: string; p256dh: string;
  auth_secret: string; event_type: string; letter_id: string;
};
type Outcome = "sent" | "retry" | "invalid_subscription" | "failed";

function validCronAuthorization(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  if (!secret || !header?.startsWith("Bearer ")) return false;
  const provided = Buffer.from(header.slice(7), "utf8");
  const expected = Buffer.from(secret, "utf8");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

function validEndpoint(value: string): boolean {
  if (typeof value !== "string" || value.length > 4096 || !/^https:\/\/[a-zA-Z0-9.-]+\/[^\s#]+$/.test(value)) return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && !u.port && !u.hash && (
      u.hostname === "web.push.apple.com" ||
      /^[a-z0-9-]+\.push\.apple\.com$/.test(u.hostname) ||
      u.hostname === "fcm.googleapis.com" ||
      u.hostname === "updates.push.services.mozilla.com" ||
      /^wns2-[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname)
    );
  } catch { return false; }
}

function validDelivery(d: Delivery, claim: Claim): boolean {
  return d.job_id === claim.job_id && UUID.test(d.recipient_user_id) &&
    UUID.test(d.subscription_id) && UUID.test(d.letter_id) &&
    typeof d.registration_version === "string" && /^[1-9][0-9]*$/.test(d.registration_version) &&
    EVENTS.has(d.event_type) && validEndpoint(d.endpoint) &&
    /^B[A-Za-z0-9_-]{86}$/.test(d.p256dh) && /^[A-Za-z0-9_-]{22}$/.test(d.auth_secret);
}

function classifyError(error: unknown): { outcome: Outcome; status: number | null; retryAfter: number | null } {
  const e = error as { statusCode?: unknown; headers?: Record<string, unknown>; code?: unknown } | null;
  const status = typeof e?.statusCode === "number" && Number.isInteger(e.statusCode) && e.statusCode >= 100 && e.statusCode <= 599 ? e.statusCode : null;
  const raw = e?.headers?.["retry-after"];
  let retryAfter: number | null = null;
  if (typeof raw === "string") {
    const seconds = /^\d+$/.test(raw) ? Number(raw) : Math.ceil((Date.parse(raw) - Date.now()) / 1000);
    if (Number.isFinite(seconds)) retryAfter = Math.min(86400, Math.max(0, seconds));
  }
  const outcome: Outcome = status === 404 || status === 410 ? "invalid_subscription" :
    status === 408 || status === 429 || (status !== null && status >= 500) || status === null ? "retry" : "failed";
  return { outcome, status, retryAfter };
}
async function getPushBadgeSnapshot(
  recipientUserId: string
): Promise<{
  unreadLetterCount: number;
  badgeSnapshotAt: number;
} | null> {
  const badgeSnapshotAt = Date.now();

  try {
    const { data, error } = await supabaseAdmin.rpc(
      "get_mai_dear_push_unread_count",
      {
        p_recipient_user_id: recipientUserId,
      }
    );

    if (error || data === null || data === undefined) {
      return null;
    }

    const count = Number(data);

    if (!Number.isSafeInteger(count) || count < 0) {
      return null;
    }

    return {
      unreadLetterCount: count,
      badgeSnapshotAt,
    };
  } catch {
    return null;
  }
}

async function finish(claim: Claim, outcome: Outcome, status: number | null = null, retryAfter: number | null = null): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("finish_mai_dear_push_delivery", {
    p_job_id: claim.job_id, p_claim_token: claim.claim_token, p_outcome: outcome,
    p_http_status: status, p_retry_after_seconds: retryAfter,
  });
  if (error) throw new Error("FINISH_RPC_FAILED");
  return data === true;
}

export async function GET(request: NextRequest) {
  const startedAt = Date.now();
  if (!validCronAuthorization(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.MAI_DEAR_PUSH_ENABLED !== "true") return NextResponse.json({ enabled: false, mode: "disabled" });

  const subject = process.env.VAPID_SUBJECT;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!subject || !publicKey || !privateKey) return NextResponse.json({ error: "PUSH_CONFIGURATION_MISSING" }, { status: 500 });

  const counts = { claimed: 0, sent: 0, skippedOrLost: 0, retryScheduled: 0, failed: 0, unconfirmed: 0 };
  try {
    setVapidDetails(subject, publicKey, privateKey);
    for (let i = 0; i < BATCH_SIZE && Date.now() - startedAt < TIME_BUDGET_MS - PUSH_TIMEOUT_MS; i++) {
      const { data, error } = await supabaseAdmin.rpc("claim_mai_dear_push_delivery").maybeSingle();
      if (error) throw new Error("CLAIM_RPC_FAILED");
      if (!data) break;
      const claim = data as Claim;
      counts.claimed++;
      const { data: prepared, error: prepareError } = await supabaseAdmin.rpc("prepare_mai_dear_push_delivery", {
        p_job_id: claim.job_id, p_claim_token: claim.claim_token,
      }).maybeSingle();
      if (prepareError) throw new Error("PREPARE_RPC_FAILED");
      if (!prepared) { counts.skippedOrLost++; continue; }
      const d = prepared as Delivery;
      let outcome: Outcome = "failed";
      let status: number | null = null;
      let retryAfter: number | null = null;
      if (validDelivery(d, claim)) {
        if (Date.now() - startedAt >= TIME_BUDGET_MS - PUSH_TIMEOUT_MS) {
          outcome = "retry";
        } else {
          try {
  const badgeSnapshot = await getPushBadgeSnapshot(
    d.recipient_user_id
  );

  if (
    Date.now() - startedAt >=
    TIME_BUDGET_MS - PUSH_TIMEOUT_MS
  ) {
    outcome = "retry";
  } else {
    const response = await sendNotification(
      {
        endpoint: d.endpoint,
        keys: {
          p256dh: d.p256dh,
          auth: d.auth_secret,
        },
      },
      JSON.stringify({
        userId: d.recipient_user_id,
        subscriptionId: d.subscription_id,
        registrationVersion: d.registration_version,
        eventType: d.event_type,
        letterId: d.letter_id,
        ...(badgeSnapshot ?? {}),
      }),
      {
        TTL: 300,
        urgency: "high",
        timeout: PUSH_TIMEOUT_MS,
      }
    );

    outcome = "sent";
    status = response.statusCode;
  }
} catch (error) {
  ({ outcome, status, retryAfter } = classifyError(error));
}
        }
      }
      // Never retry the external send in this invocation if recording its result fails.
      if (!(await finish(claim, outcome, status, retryAfter))) { counts.unconfirmed++; continue; }
      if (outcome === "sent") counts.sent++;
      else if (outcome === "retry" && claim.attempt_count < 5) counts.retryScheduled++;
      else counts.failed++;
    }
    return NextResponse.json({ enabled: true, mode: "push_delivery", ...counts, durationMs: Date.now() - startedAt }, { status: counts.unconfirmed ? 500 : 200 });
  } catch {
    // Do not log endpoints, keys, payloads, or raw provider errors.
    console.error("maidear push worker failed");
    return NextResponse.json({ enabled: true, mode: "push_delivery", error: "PUSH_WORKER_FAILED", ...counts }, { status: 500 });
  }
}
