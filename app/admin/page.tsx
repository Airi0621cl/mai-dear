"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useMaiDearUnreadSummary } from "@/lib/use-mai-dear-unread-summary";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  stopPushForLogout,
  recoverPushAfterFailedLogout,
} from "@/lib/mai-dear-push";

type LetterCounts = {
  open: number;
  resolved: number;
};

export default function AdminPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const unreadSummary = useMaiDearUnreadSummary(userId);
  const [counts, setCounts] = useState<LetterCounts>({
    open: 0,
    resolved: 0,
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const logoutInProgress = useRef(false);

  useEffect(() => {
    let active = true;

    async function loadPage() {
      try {
        const { data: userData, error: userError } =
          await supabase.auth.getUser();

        if (!active) return;

        if (userError || !userData.user) {
          router.replace("/login");
          return;
        }

        const { data: isAdmin, error: adminError } =
          await supabase.rpc("is_mai_dear_admin");

        if (!active) return;

        if (adminError) {
          throw adminError;
        }

        if (isAdmin !== true) {
          router.replace("/mypage");
          return;
        }

        setUserId(userData.user.id);
        setAuthorized(true);

        const [openResult, resolvedResult] =
          await Promise.all([
            supabase
              .from("letters")
              .select("id", {
                count: "exact",
                head: true,
              })
              .eq("status", "open"),

            supabase
              .from("letters")
              .select("id", {
                count: "exact",
                head: true,
              })
              .eq("status", "resolved"),
          ]);

        if (!active) return;

        if (openResult.error) {
          throw openResult.error;
        }

        if (resolvedResult.error) {
          throw resolvedResult.error;
        }

        setCounts({
          open: openResult.count ?? 0,
          resolved: resolvedResult.count ?? 0,
        });
      } catch (error) {
        console.error(
          "管理者ページの読み込みに失敗しました:",
          error
        );

        if (active) {
          setErrorMessage(
            "情報を読み込めませんでした。ページを再読み込みしてください。"
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadPage();

    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (!menuOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !logoutInProgress.current
      ) {
        setMenuOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  async function handleLogout() {
    if (logoutInProgress.current || !userId) return;

    const expectedUserId = userId;
    logoutInProgress.current = true;
    setLoggingOut(true);
    setLogoutError("");

    try {
      const { data, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (data.user?.id !== expectedUserId) {
        window.location.replace("/login");
        return;
      }

      await stopPushForLogout(expectedUserId);

      window.location.replace("/");
    } catch (error) {
      console.error("ログアウトに失敗しました:", error);

      const result = await recoverPushAfterFailedLogout(expectedUserId);
      if (result === "signed-out") {
        window.location.replace("/");
        return;
      }
      if (result === "account-changed") {
        window.location.replace("/login");
        return;
      }

      setLogoutError(
        result === "restored"
          ? "ログアウトに失敗しました。もう一度お試しください。"
          : "ログアウトまたは通知設定を確認できませんでした。通信状況をご確認のうえ、もう一度お試しください。"
      );
      logoutInProgress.current = false;
      setLoggingOut(false);
    }
  }

  if (loading || (!authorized && !errorMessage)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
        管理者ページを準備しています...
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] px-4">
        <div className="text-center text-sm text-[#997783]">
          <p role="alert">{errorMessage}</p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 underline underline-offset-4"
          >
            再読み込みする
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-8 text-[#755761] sm:py-14">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">

        <header className="relative border-b border-[#eedfe2] px-6 py-5 sm:px-10">
          <div className="flex items-center justify-between gap-4">

            <button
              type="button"
              onClick={() => window.location.reload()}
              disabled={loggingOut}
              className="text-lg font-medium tracking-wider transition hover:opacity-70 disabled:opacity-50"
            >
              maidear
            </button>

            <div className="flex items-center gap-3">

              <button
                type="button"
                aria-label="設定メニュー"
                aria-expanded={menuOpen}
                aria-controls="admin-settings-menu"
                title="設定メニュー"
                disabled={loggingOut}
                onClick={() => {
                  setMenuOpen((current) => !current);
                  setLogoutError("");
                }}
                className="relative z-30 inline-flex h-9 w-9 items-center justify-center rounded-full text-[#b18b97] transition hover:bg-[#f8f1f0] hover:text-[#755761] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ac7c8c] disabled:opacity-50"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="h-5 w-5"
                >
                  <circle cx="5" cy="12" r="1" />
                  <circle cx="12" cy="12" r="1" />
                  <circle cx="19" cy="12" r="1" />
                </svg>
              </button>
            </div>
          </div>

          {menuOpen && (
            <>
              <div
                aria-hidden="true"
                className="fixed inset-0 z-20"
                onClick={() => {
                  if (!logoutInProgress.current) {
                    setMenuOpen(false);
                  }
                }}
              />

              <div
                id="admin-settings-menu"
                className="absolute right-6 top-full z-30 w-44 overflow-hidden rounded-lg border border-[#e8d8db] bg-white shadow-lg sm:right-10"
              >
                {loggingOut ? (
                  <span className="block px-4 py-3 text-sm opacity-50">
                    お仕立ての時間
                  </span>
                ) : (
                  <Link
                    href="/admin/settings"
                    onClick={() => setMenuOpen(false)}
                    className="block px-4 py-3 text-sm transition hover:bg-[#f8f1f0]"
                  >
                    お仕立ての時間
                  </Link>
                )}

                <div className="border-t border-[#eedfe2]" />

                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="block w-full px-4 py-3 text-left text-sm text-[#956d7b] transition hover:bg-[#f8f1f0] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loggingOut
                    ? "ログアウト中..."
                    : "ログアウト"}
                </button>
              </div>
            </>
          )}
        </header>

        {logoutError && (
          <p
            role="alert"
            className="px-6 pt-5 text-sm text-red-600 sm:px-10"
          >
            {logoutError}
          </p>
        )}

        <div className="px-6 pb-14 pt-12 sm:px-10">
          <div className="text-center">
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">
              Dear Postmaster,
            </p>

            <Image src="/illustrations/post-office.png" alt="" width={320} height={190} className="mx-auto mt-6 h-auto w-40 sm:w-48" />

            <h1 className="mt-6 text-2xl font-medium tracking-wide sm:text-3xl">
              マイディアの<br />ちいさな郵便局
            </h1>

            <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />
            <p className="mt-6 text-sm leading-8 text-[#997783]">
              今日もどこかのポストから、<br />
              ひとつの想いが届くようです。
            </p>
          </div>

          {errorMessage ? (
            <section className="mt-10 rounded-lg border border-[#e8d8db] bg-white px-5 py-10 text-center">
              <p
                role="alert"
                className="text-sm leading-7 text-red-600"
              >
                {errorMessage}
              </p>
            </section>
          ) : (
            <section className="mt-12 grid grid-cols-2 gap-3 sm:gap-5">
              <Link
                href="/admin/letters/open"
                onClick={(event) => {
                  if (logoutInProgress.current) {
                    event.preventDefault();
                  }
                }}
                className="group relative flex min-h-44 flex-col justify-between rounded-xl border border-[#e8d8db] bg-[#f8f1f0] p-4 transition hover:border-[#cba7b2] hover:bg-[#f5e9eb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ac7c8c] sm:p-6"
              >
                <h2 className="text-sm font-medium leading-6 text-[#956d7b]">
                  交換中
                </h2>
                {(unreadSummary?.open_unread_letters ?? 0) > 0 && !loggingOut && (
                  <span role="img" aria-label="未読あり" className="absolute right-4 top-4 h-2.5 w-2.5 rounded-full bg-[#d94c50] sm:right-6 sm:top-6" />
                )}

                <div className="mt-6 flex items-baseline gap-1">
                  <span className="break-all text-3xl font-medium tabular-nums sm:text-4xl">
                    {counts.open.toLocaleString("ja-JP")}
                  </span>
                  <span className="text-xs text-[#997783]">
                    通
                  </span>
                </div>

                <span
                  aria-hidden="true"
                  className="mt-4 self-end text-xl text-[#ac7c8c] transition group-hover:translate-x-1"
                >
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                </span>
              </Link>

              <Link
                href="/admin/letters/resolved"
                onClick={(event) => {
                  if (logoutInProgress.current) {
                    event.preventDefault();
                  }
                }}
                className="group relative flex min-h-44 flex-col justify-between rounded-xl border border-[#e8d8db] bg-[#f8f1f0] p-4 transition hover:border-[#cba7b2] hover:bg-[#f5e9eb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ac7c8c] sm:p-6"
              >
                <h2 className="text-sm font-medium leading-6 text-[#956d7b]">
                  アルバム
                </h2>
                {(unreadSummary?.resolved_unread_letters ?? 0) > 0 && !loggingOut && (
                  <span role="img" aria-label="未読あり" className="absolute right-4 top-4 h-2.5 w-2.5 rounded-full bg-[#d94c50] sm:right-6 sm:top-6" />
                )}

                <div className="mt-6 flex items-baseline gap-1">
                  <span className="break-all text-3xl font-medium tabular-nums sm:text-4xl">
                    {counts.resolved.toLocaleString("ja-JP")}
                  </span>
                  <span className="text-xs text-[#997783]">
                    通
                  </span>
                </div>

                <span
                  aria-hidden="true"
                  className="mt-4 self-end text-xl text-[#ac7c8c] transition group-hover:translate-x-1"
                >
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                </span>
              </Link>
            </section>
          )}

          {!errorMessage && (
            <div className="mt-8 border-t border-[#eedfe2] pt-7 text-center">
              <p className="text-sm text-[#997783]">
                これまでに届いたお手紙
                <span className="mt-2 block text-3xl font-medium tabular-nums text-[#755761]">
                  {(counts.open + counts.resolved).toLocaleString("ja-JP")}
                <span className="ml-1 text-xs">通</span>
                </span>
              </p>
            </div>
          )}
        </div>

        <footer className="border-t border-[#eedfe2] px-6 py-6 text-center text-xs text-[#a98b94]">
          © maidear
        </footer>
      </div>
    </main>
  );
}
