import { syncBadgeLocked } from "@/lib/mai-dear-badge";
import { supabase } from "@/lib/supabase";

import {
  getOrCreateDeviceToken,
  getExistingDeviceToken,
  getPushPreference,
  savePushPreference,
  getActivePushRegistration,
  saveActivePushRegistration,
  clearActivePushRegistration,
} from "@/lib/mai-dear-push-device";

import {
  withPushLock,
} from "@/lib/mai-dear-push-lock";

export type PushStatus =
  | "checking"
  | "unsupported"
  | "unavailable"
  | "blocked"
  | "on"
  | "off"
  | "error";

let logoutInProgress = false;

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window &&
    "indexedDB" in window
  );
}

function decodeVapidKey(
  value: string
): Uint8Array<ArrayBuffer> {
  const normalized = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const padded = normalized.padEnd(
    Math.ceil(normalized.length / 4) * 4,
    "="
  );

  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

async function getRegistration():
  Promise<ServiceWorkerRegistration> {
  const registration =
    await navigator.serviceWorker.getRegistration("/");

  if (!registration?.active) {
    throw new Error(
      "通知の準備が完了していません。画面を再読み込みしてください。"
    );
  }

  return registration;
}

async function requireUser(): Promise<string> {
  const { data, error } =
    await supabase.auth.getUser();

  if (error || !data.user) {
    throw new Error(
      "ログイン情報を確認できませんでした。"
    );
  }

  return data.user.id;
}

async function assertCurrentUser(
  expectedUserId: string
): Promise<void> {
  const currentUserId = await requireUser();

  if (
    currentUserId !== expectedUserId ||
    logoutInProgress
  ) {
    throw new Error(
      "ログイン情報が変更されました。"
    );
  }
}

export async function getPushStatus():
  Promise<PushStatus> {
  if (!isPushSupported()) {
    return "unsupported";
  }

  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) {
    return "unavailable";
  }

  if (Notification.permission === "denied") {
    return "blocked";
  }

  return withPushLock(async () => {
    if (logoutInProgress) {
      return "off";
    }

    const userId = await requireUser();

    const registration = await getRegistration();

    const subscription =
      await registration.pushManager.getSubscription();

    const deviceToken =
      await getExistingDeviceToken();

    const activeRegistration =
      await getActivePushRegistration();

    const preference =
      await getPushPreference(userId);

    if (
      !subscription ||
      !deviceToken ||
      !activeRegistration ||
      activeRegistration.userId !== userId ||
      !preference ||
      Notification.permission !== "granted"
    ) {
      return "off";
    }

    const { data, error } = await supabase.rpc(
      "get_mai_dear_push_device_binding",
      {
        p_expected_user_id: userId,
        p_endpoint: subscription.endpoint,
        p_device_token: deviceToken,
      }
    );

    if (error) throw error;

    await assertCurrentUser(userId);

    const binding = Array.isArray(data) ? data[0] : null;
    return binding?.subscription_id === activeRegistration.subscriptionId &&
      binding?.registration_version === activeRegistration.registrationVersion
      ? "on" : "off";
  });
}

async function registerPushSubscription(
  userId: string,
  subscription: PushSubscription,
  deviceToken: string
): Promise<void> {
  const subscriptionData = subscription.toJSON();

  const p256dh = subscriptionData.keys?.p256dh;
  const authSecret = subscriptionData.keys?.auth;

  if (!p256dh || !authSecret) {
    throw new Error(
      "通知に必要な端末情報を取得できませんでした。"
    );
  }

  await assertCurrentUser(userId);

  const { data, error } = await supabase
    .rpc(
      "register_mai_dear_push_subscription_checked",
      {
        p_expected_user_id: userId,
        p_endpoint: subscription.endpoint,
        p_p256dh: p256dh,
        p_auth_secret: authSecret,
        p_device_token: deviceToken,
      }
    )
    .single();

  if (error) throw error;

  const result = data as {
    subscription_id: string;
    registration_version: number | string;
  } | null;

  if (
    !result ||
    typeof result.subscription_id !== "string" ||
    !/^[1-9][0-9]*$/.test(
      String(result.registration_version)
    ) ||
    (
      typeof result.registration_version === "number" &&
      !Number.isSafeInteger(result.registration_version)
    )
  ) {
    throw new Error(
      "通知登録情報を取得できませんでした。"
    );
  }

  await assertCurrentUser(userId);

  await saveActivePushRegistration({
    userId,
    subscriptionId: result.subscription_id,
    registrationVersion: String(
      result.registration_version
    ),
  });
}

export async function enablePushNotifications():
  Promise<void> {
  if (!isPushSupported()) {
    throw new Error(
      "この環境では通知を利用できません。"
    );
  }

  if (logoutInProgress) {
    throw new Error(
      "ログアウト処理中です。"
    );
  }

  const publicKey =
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  if (!publicKey) {
    throw new Error(
      "通知の設定が完了していません。"
    );
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const expectedUserId = sessionData.session?.user.id;
  if (!expectedUserId) throw new Error("ログイン情報を確認できませんでした。");
  // 通知許可は利用者のボタン操作から要求する
  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();

  if (permission !== "granted") {
    throw new Error(
      "通知の許可が必要です。"
    );
  }

  const userId = expectedUserId;

  await withPushLock(async () => {
    await assertCurrentUser(userId);

    const registration = await getRegistration();

    await clearActivePushRegistration();

    const existingToken =
      await getExistingDeviceToken();

    let subscription =
      await registration.pushManager.getSubscription();

    // 端末識別情報を失った古い購読先は再利用しない
    if (!existingToken && subscription) {
      await subscription.unsubscribe();

      subscription =
        await registration.pushManager.getSubscription();

      if (subscription) {
        throw new Error(
          "古い通知登録を解除できませんでした。"
        );
      }
    }

    const deviceToken =
      existingToken ??
      await getOrCreateDeviceToken();

    if (!subscription) {
      subscription =
        await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey:
            decodeVapidKey(publicKey),
        });
    }

    try {
      await registerPushSubscription(
        userId,
        subscription,
        deviceToken
      );

      await assertCurrentUser(userId);

      await savePushPreference(userId, true);
      await syncBadgeLocked(userId);
    } catch (error) {
      await clearActivePushRegistration();

      // 登録途中で失敗した場合は、
      // 可能な範囲でサーバー側も停止する
      try {
        const currentUserId = await requireUser();

        if (currentUserId === userId) {
          const { error: cleanupError } =
            await supabase.rpc(
              "disable_mai_dear_push_device_checked",
              {
                p_expected_user_id: userId,
            p_device_token: deviceToken,
              }
            );

          if (cleanupError) throw cleanupError;
        }
      } catch {
        console.error(
          "通知登録の後片付けに失敗しました。"
        );
      }

      throw error;
    }
  });
}

async function clearPushIndicators(
  registration?: ServiceWorkerRegistration
): Promise<void> {
  if (registration) {
    const notifications =
      await registration.getNotifications();

    for (const notification of notifications) {
      notification.close();
    }
  }

  if (
    "clearAppBadge" in navigator &&
    typeof navigator.clearAppBadge === "function"
  ) {
    await navigator.clearAppBadge();
  }
}

async function stopPushNotifications(
  userId: string,
  preservePreference: boolean
): Promise<void> {
  let registration: ServiceWorkerRegistration | undefined;
  try {
    if ("indexedDB" in window) {
      await clearActivePushRegistration();
      if (!preservePreference) await savePushPreference(userId, false);
      const deviceToken = await getExistingDeviceToken();
      if (deviceToken) {
        const { error } = await supabase.rpc(
          "disable_mai_dear_push_device_checked",
          { p_expected_user_id: userId, p_device_token: deviceToken }
        );
        if (error) throw error;
      }
    }
  } finally {
    try {
      if ("serviceWorker" in navigator) {
        registration = await navigator.serviceWorker.getRegistration("/");
      }
      if (!preservePreference && registration?.pushManager) {
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) await subscription.unsubscribe();
        if (await registration.pushManager.getSubscription()) {
          throw new Error("端末の通知登録を解除できませんでした。");
        }
      }
    } finally {
      try { await clearPushIndicators(registration); }
      catch { console.error("通知表示またはバッジを消去できませんでした。"); }
    }
  }
}

export async function disablePushNotifications(): Promise<void> {
  const userId = await requireUser();
  await withPushLock(async () => {
    await assertCurrentUser(userId);
    await stopPushNotifications(userId, false);
  });
}

// Keep the device lock until sign-out completes.
export async function stopPushForLogout(expectedUserId: string): Promise<void> {
  logoutInProgress = true;
  await withPushLock(async () => {
    if (await requireUser() !== expectedUserId) {
      throw new Error("ログイン情報が変更されました。");
    }
    await stopPushNotifications(expectedUserId, true);
    if (await requireUser() !== expectedUserId) {
      throw new Error("ログイン情報が変更されました。");
    }
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
  });
}

export function resetPushLogoutState(): void {
  logoutInProgress = false;
}
export async function restorePushNotifications(
  expectedUserId: string
): Promise<void> {
  if (
    !isPushSupported() ||
    logoutInProgress ||
    !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  ) {
    return;
  }

  await withPushLock(async () => {
    await assertCurrentUser(expectedUserId);

    const active =
      await getActivePushRegistration();

    if (
      active &&
      active.userId !== expectedUserId
    ) {
      await clearActivePushRegistration();

      const registration =
        await navigator.serviceWorker.getRegistration("/");

      await clearPushIndicators(registration);
    }

    const preference =
      await getPushPreference(expectedUserId);

    if (
      !preference ||
      Notification.permission !== "granted"
    ) {
      await clearActivePushRegistration();
      try { await clearPushIndicators(); } catch {}
      return;
    }

    const registration =
      await navigator.serviceWorker.getRegistration("/");

    if (!registration?.active) {
      return;
    }

    const deviceToken =
      await getExistingDeviceToken();

    const subscription =
      await registration.pushManager.getSubscription();

    if (!deviceToken || !subscription) {
      await clearActivePushRegistration();
      try { await clearPushIndicators(); } catch {}
      return;
    }

    try {
      const { data, error } = await supabase.rpc(
        "get_mai_dear_push_device_binding",
        { p_expected_user_id: expectedUserId,
          p_endpoint: subscription.endpoint,
          p_device_token: deviceToken }
      );
      if (error) throw error;
      await assertCurrentUser(expectedUserId);
      const binding = Array.isArray(data) ? data[0] : null;
      if (active?.userId === expectedUserId &&
          binding?.subscription_id === active.subscriptionId &&
          binding?.registration_version === active.registrationVersion) {
        await syncBadgeLocked(expectedUserId);
        return;
      }
      await clearActivePushRegistration();
      await registerPushSubscription(
        expectedUserId,
        subscription,
        deviceToken
      );

      await assertCurrentUser(expectedUserId);
      await syncBadgeLocked(expectedUserId);
    } catch (error) {
      await clearActivePushRegistration();
      throw error;
    }
  });
}
export async function recoverPushAfterFailedLogout(
  expectedUserId: string
): Promise<
  "restored" |
  "signed-out" |
  "account-changed" |
  "unconfirmed"
> {
  try {
    const { data, error } =
      await supabase.auth.getUser();

    if (error) {
      if (error.name === "AuthSessionMissingError") {
        resetPushLogoutState();
        return "signed-out";
      }

      return "unconfirmed";
    }

    if (!data.user) {
      resetPushLogoutState();
      return "signed-out";
    }

    if (data.user.id !== expectedUserId) {
      resetPushLogoutState();
      return "account-changed";
    }

    resetPushLogoutState();

    await restorePushNotifications(
      expectedUserId
    );

    return "restored";
  } catch {
    console.error(
      "ログアウト失敗後の通知設定の復旧に失敗しました。"
    );

    return "unconfirmed";
  }
}
// 一時的な通知設定の診断用
export async function diagnosePushStatus(): Promise<string> {
  const results: string[] = [];

  try {
    return await withPushLock(async () => {
      results.push(
        `対応環境: ${isPushSupported()}`
      );

      if (!isPushSupported()) {
        return results.join("\n");
      }

      results.push(
        `VAPID設定: ${!!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY}`
      );

      results.push(
        `ログアウト処理中: ${logoutInProgress}`
      );

      results.push(
        `通知許可: ${Notification.permission}`
      );

      const userId = await requireUser();

      results.push("ログイン確認: OK");

      const registration = await getRegistration();

      results.push("Service Worker: OK");

      const subscription =
        await registration.pushManager.getSubscription();

      const deviceToken =
        await getExistingDeviceToken();

      const active =
        await getActivePushRegistration();

      const preference =
        await getPushPreference(userId);

      results.push(
        `購読情報: ${!!subscription}`
      );

      results.push(
        `端末トークン: ${!!deviceToken}`
      );

      results.push(
        `有効な登録情報: ${!!active}`
      );

      results.push(
        `ユーザー一致: ${active?.userId === userId}`
      );

      results.push(
        `通知希望設定: ${preference}`
      );

      if (subscription && deviceToken) {
        const { data, error } = await supabase.rpc(
          "get_mai_dear_push_device_binding",
          {
            p_expected_user_id: userId,
            p_endpoint: subscription.endpoint,
            p_device_token: deviceToken,
          }
        );

        results.push(
          `RPCエラー: ${error ? error.code ?? "あり" : "なし"}`
        );

        const binding =
          Array.isArray(data) ? data[0] : null;

        results.push(
          `サーバー登録情報: ${!!binding}`
        );

        results.push(
          `登録ID一致: ${
            !!binding &&
            !!active &&
            binding.subscription_id === active.subscriptionId
          }`
        );

        results.push(
          `バージョン一致: ${
            !!binding &&
            !!active &&
            binding.registration_version === active.registrationVersion
          }`
        );
        // サーバー登録情報の詳細診断
if (active) {
  const { data: detail, error: detailError } =
    await supabase.rpc(
      "diagnose_mai_dear_push_binding",
      {
        p_subscription_id: active.subscriptionId,
        p_endpoint: subscription.endpoint,
        p_device_token: deviceToken,
      }
    );

  results.push("----- 詳細診断 -----");

  if (detailError) {
    results.push(
      `詳細診断エラー: ${detailError.code ?? "あり"}`
    );
  } else {
    const row = Array.isArray(detail)
      ? detail[0]
      : null;

    results.push(
      `登録の存在: ${!!row?.registration_exists}`
    );

    if (row) {
      results.push(
        `購読先一致: ${row.endpoint_matches}`
      );

      results.push(
        `トークン一致: ${row.token_matches}`
      );

      results.push(
        `セッション一致: ${row.session_matches}`
      );

      results.push(
        `サーバー側有効: ${row.enabled}`
      );
    }
  }
}
      }

      return results.join("\n");
    });
  } catch {
    results.push("診断途中でエラーが発生");
    return results.join("\n");
  }
}