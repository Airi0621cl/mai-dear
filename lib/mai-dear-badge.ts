import { supabase } from "@/lib/supabase";
import { getActivePushRegistration, getPushPreference, saveBadgeSnapshot } from "@/lib/mai-dear-push-device";
import { withPushLock } from "@/lib/mai-dear-push-lock";

// Call only while holding the push-operation lock.
export async function syncBadgeLocked(expectedUserId?: string): Promise<void> {
  try {
    if (typeof navigator === "undefined" ||
        typeof navigator.setAppBadge !== "function" ||
        typeof navigator.clearAppBadge !== "function" ||
        !("indexedDB" in window)) return;
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return;
    const userId = data.user.id;
    if (expectedUserId && userId !== expectedUserId) return;
    const active = await getActivePushRegistration();
    if (!active || active.userId !== userId ||
        !(await getPushPreference(userId)) ||
        typeof Notification === "undefined" || Notification.permission !== "granted") {
      await navigator.clearAppBadge();
      return;
    }
    const at = Date.now();
    const { data: summary, error: summaryError } = await supabase.rpc("get_mai_dear_unread_summary").single();
    if (summaryError || !summary) return;
    const count = Number((summary as { total_unread_letters: number | string }).total_unread_letters);
    if (!Number.isSafeInteger(count) || count < 0) return;
    const { data: current, error: currentError } = await supabase.auth.getUser();
    const latest = await getActivePushRegistration();
    if (currentError || current.user?.id !== userId || !latest ||
        latest.userId !== active.userId || latest.subscriptionId !== active.subscriptionId ||
        latest.registrationVersion !== active.registrationVersion ||
        !(await getPushPreference(userId)) || Notification.permission !== "granted") return;
    if (count === 0) await navigator.clearAppBadge();
    else await navigator.setAppBadge(count);
    await saveBadgeSnapshot(active, at);
  } catch {
    // Badge errors must not break reading or push settings.
    console.warn("まいディアのバッジ同期に失敗しました。");
  }
}

export async function syncBadge(expectedUserId?: string): Promise<void> {
  try { await withPushLock(() => syncBadgeLocked(expectedUserId)); }
  catch { console.warn("まいディアのバッジ同期に失敗しました。"); }
}
