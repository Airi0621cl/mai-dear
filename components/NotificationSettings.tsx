"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

type Props = {
  isAdmin?: boolean;
};

import {
  getPushStatus,
  enablePushNotifications,
  disablePushNotifications,
  diagnosePushStatus,
  type PushStatus,
} from "@/lib/mai-dear-push";

const STATUS_MESSAGES: Record<PushStatus, string> = {
  checking:
    "お届けの設定を確認しています。",
  unsupported:
    "通知に対応した環境でご利用ください。iPhoneの場合は、ホーム画面に追加したmaidearから設定してください。",
  unavailable:
    "現在、通知をご利用いただけません。",
  blocked:
    "端末の設定から、通知を許可してください。",
  on:
    "この端末で通知を受け取れます。",
  off:
    "この端末では通知を受け取らない設定です。",
  error:
    "お届けの設定を確認できませんでした。",
};

export default function NotificationSettings({
  isAdmin = false,
}: Props) {
  const [status, setStatus] =
    useState<PushStatus>("checking");

  const [busy, setBusy] = useState(false);

  const [errorMessage, setErrorMessage] =
    useState("");
    const [diagnostic, setDiagnostic] =
  useState("");

  const mounted = useRef(false);
  const operationInProgress = useRef(false);
  const requestVersion = useRef(0);

  const refreshStatus = useCallback(async () => {
    if (operationInProgress.current) return;

    const version = ++requestVersion.current;

    try {
      const nextStatus = await getPushStatus();

      if (
        mounted.current &&
        version === requestVersion.current
      ) {
        setStatus(nextStatus);
      }
    } catch {
      if (
        mounted.current &&
        version === requestVersion.current
      ) {
        setStatus("error");
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;

    void refreshStatus();

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void refreshStatus();
      }
    }

    window.addEventListener(
      "focus",
      refreshStatus
    );

    window.addEventListener(
      "online",
      refreshStatus
    );
    window.addEventListener(
  "maidear:push-status-changed",
  refreshStatus
);

    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange
    );

    return () => {
      mounted.current = false;
      requestVersion.current += 1;

      window.removeEventListener(
        "focus",
        refreshStatus
      );

      window.removeEventListener(
        "online",
        refreshStatus
      );
      window.removeEventListener(
  "maidear:push-status-changed",
  refreshStatus
);

      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );
    };
  }, [refreshStatus]);

  async function handleToggle() {
    if (operationInProgress.current) return;

    if (status !== "on" && status !== "off") {
      return;
    }

    operationInProgress.current = true;
    requestVersion.current += 1;

    setBusy(true);
    setErrorMessage("");

    try {
      if (status === "on") {
        await disablePushNotifications();
      } else {
        await enablePushNotifications();
      }
    } catch (error) {
      if (mounted.current) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "通知の設定を変更できませんでした。"
        );
      }
    } finally {
      operationInProgress.current = false;

      if (mounted.current) {
        await refreshStatus();

        if (mounted.current) {
          setBusy(false);
        }
      }
    }
  }

  const isOn = status === "on";

  const canToggle =
    !busy &&
    (status === "on" || status === "off");

  return (
    <section className="rounded-xl border border-[#ead9dd] bg-white px-5 py-6 sm:px-7">
      <p className="text-xs tracking-widest text-[#b18b97]">
        NOTIFICATION
      </p>

      <div className="mt-3 flex items-center justify-between gap-4">
        <h2 className="text-lg font-medium">
          通知を受け取る
        </h2>

        <button
          type="button"
          role="switch"
          aria-label="通知を受け取る"
          aria-checked={isOn}
          aria-busy={busy}
          disabled={!canToggle}
          onClick={handleToggle}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
            isOn
              ? "bg-[#b58a97]"
              : "bg-[#e4dadd]"
          } ${
            canToggle
              ? "cursor-pointer"
              : "cursor-not-allowed opacity-70"
          }`}
        >
          <span
            className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
              isOn
                ? "translate-x-5"
                : "translate-x-0"
            }`}
          />
        </button>
      </div>

      <p className="mt-4 text-sm leading-7 text-[#997783]">
        {isAdmin
          ? "お手紙が届いたときなどに、郵便車があなたにお知らせします。"
          : "お返事が届いたときに、郵便車があなたにお知らせします。"}
      </p>

      <div
        className="mt-5 border-t border-[#f0e5e7] pt-4"
        aria-live="polite"
      >
        <p className="text-xs leading-6 text-[#b18b97]">
          {busy
            ? "お届けの設定を変更しています。"
            : STATUS_MESSAGES[status]}
        </p>

        {errorMessage && (
          <p
            role="alert"
            className="mt-2 text-xs leading-6 text-[#d94c50]"
          >
            {errorMessage}
          </p>
        )}

        {status === "error" && !busy && (
          <button
            type="button"
            onClick={() => {
              setErrorMessage("");
              setStatus("checking");
              void refreshStatus();
            }}
            className="mt-3 text-xs text-[#997783] underline underline-offset-4"
          >
            もう一度確認する
          </button>
        )}
      </div>
      {/* 一時的な通知診断用 */}
<div className="mt-5 border-t pt-4">
  <button
    type="button"
    disabled={busy}
    onClick={async () => {
      setDiagnostic("確認中...");
      const result = await diagnosePushStatus();
      setDiagnostic(result);
    }}
    className="text-xs underline"
  >
    通知設定を診断する
  </button>

  {diagnostic && (
    <pre className="mt-3 whitespace-pre-wrap break-all text-xs">
      {diagnostic}
    </pre>
  )}
</div>
    </section>
  );
}