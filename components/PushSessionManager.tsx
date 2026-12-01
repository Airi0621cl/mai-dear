"use client";

import { useEffect } from "react";
import { syncBadge } from "@/lib/mai-dear-badge";
import { supabase } from "@/lib/supabase";

import {
  restorePushNotifications,
  resetPushLogoutState,
} from "@/lib/mai-dear-push";

import {
  getActivePushRegistration,
  clearActivePushRegistration,
} from "@/lib/mai-dear-push-device";

import {
  withPushLock,
} from "@/lib/mai-dear-push-lock";
function getSessionId(
  accessToken: string | undefined
): string | null {
  if (!accessToken) return null;

  try {
    const payload = accessToken.split(".")[1];

    const normalized = payload
      .replace(/-/g, "+")
      .replace(/_/g, "/");

    const padded = normalized.padEnd(
      Math.ceil(normalized.length / 4) * 4,
      "="
    );

    const claims = JSON.parse(atob(padded));

    return typeof claims.session_id === "string"
      ? claims.session_id
      : null;
  } catch {
    return null;
  }
}
export default function PushSessionManager() {
  useEffect(() => {
    let active = true;
    let initialized = false;
    let currentUserId: string | null = null;
    let currentSessionId: string | null = null;
    let revision = 0;

    let timer: ReturnType<typeof setTimeout> | null =
      null;

    async function synchronize(
      expectedRevision: number,
      expectedUserId: string | null
    ) {
      if (
        !active ||
        expectedRevision !== revision
      ) {
        return;
      }

      try {
        if (!("indexedDB" in window)) {
          return;
        }

        await withPushLock(async () => {
          if (
            !active ||
            expectedRevision !== revision
          ) {
            return;
          }

          const registration =
            await getActivePushRegistration();

          if (
            !expectedUserId ||
            (
              registration &&
              registration.userId !== expectedUserId
            )
          ) {
            await clearActivePushRegistration();

            if ("serviceWorker" in navigator) {
              const worker =
                await navigator.serviceWorker
                  .getRegistration("/");

              if (worker) {
                const notifications =
                  await worker.getNotifications();

                for (const notification of notifications) {
                  notification.close();
                }
              }
            }

            if (
              "clearAppBadge" in navigator &&
              typeof navigator.clearAppBadge === "function"
            ) {
              await navigator.clearAppBadge();
            }
          }
        });

        if (
          !active ||
          expectedRevision !== revision ||
          !expectedUserId
        ) {
          return;
        }

        await restorePushNotifications(
  expectedUserId
);

if (
  active &&
  expectedRevision === revision
) {
  window.dispatchEvent(
    new Event("maidear:push-status-changed")
  );
}
      } catch {
        console.error(
          "通知設定の同期に失敗しました。"
        );
      }
    }

    function scheduleSynchronization() {
      if (!active || !initialized) return;

      if (timer !== null) {
        clearTimeout(timer);
      }

      const expectedRevision = revision;
      const expectedUserId = currentUserId;

      timer = setTimeout(() => {
        timer = null;

        void synchronize(
          expectedRevision,
          expectedUserId
        );
      }, 0);
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!active) return;

        const nextUserId =
  session?.user.id ?? null;

const nextSessionId =
  getSessionId(session?.access_token);

if (
  initialized &&
  currentUserId === nextUserId &&
  currentSessionId === nextSessionId
) {
  return;
}

initialized = true;
currentUserId = nextUserId;
currentSessionId = nextSessionId;
revision += 1;

        resetPushLogoutState();

        scheduleSynchronization();
      }
    );

    let badgeRefreshing = false;
    function refreshBadge() {
      if (!active || !currentUserId || badgeRefreshing || document.visibilityState !== "visible") return;
      badgeRefreshing = true;
      void syncBadge(currentUserId).finally(() => { badgeRefreshing = false; });
    }
    const badgeTimer = window.setInterval(refreshBadge, 30000);
    document.addEventListener("visibilitychange", refreshBadge);
    window.addEventListener("focus", refreshBadge);
    window.addEventListener("pageshow", refreshBadge);

    function handleControllerChange() {
      scheduleSynchronization();
    }

    function handleOnline() {
      scheduleSynchronization();
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        handleControllerChange
      );
    }

    window.addEventListener(
      "online",
      handleOnline
    );

    return () => {
      active = false;
      revision += 1;

      if (timer !== null) {
        clearTimeout(timer);
      }

      window.clearInterval(badgeTimer);
      document.removeEventListener("visibilitychange", refreshBadge);
      window.removeEventListener("focus", refreshBadge);
      window.removeEventListener("pageshow", refreshBadge);
      subscription.unsubscribe();

      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          handleControllerChange
        );
      }

            window.removeEventListener(
        "online",
        handleOnline
      );
    };
  }, []);

  return null;
}
