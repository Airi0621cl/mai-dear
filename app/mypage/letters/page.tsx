
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  stopPushForLogout,
  recoverPushAfterFailedLogout,
} from "@/lib/mai-dear-push";
import { useMaiDearUnreadLetters } from "@/lib/use-mai-dear-unread-letters";
import Image from "next/image";

type Letter = {
  id: string;
  title: string;
  category: string;
  status: "open" | "resolved";
  created_at: string;
};

export default function LettersPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [letters, setLetters] = useState<Letter[]>([]);
 const [userId, setUserId] = useState<string | null>(null);

const unreadLetters = useMaiDearUnreadLetters(userId);

const unreadLetterIds = new Set(
  (unreadLetters ?? []).map((letter) => letter.letter_id)
);
  const [loadError, setLoadError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
const [loggingOut, setLoggingOut] = useState(false);
const logoutInProgress = useRef(false);
const [logoutError, setLogoutError] = useState("");

  const [activeTab, setActiveTab] = useState<
    "open" | "resolved"
  >("open");

  useEffect(() => {
    let active = true;

    async function loadPage() {
      const { data: userData, error: userError } =
        await supabase.auth.getUser();

      if (!active) return;

      if (userError || !userData.user) {
        router.replace("/login");
        return;
      }
setUserId(userData.user.id);
      const fullName =
        userData.user.user_metadata?.full_name;

      setName(
        typeof fullName === "string"
          ? fullName
          : ""
      );

      const { data, error } = await supabase
        .from("letters")
        .select("id, title, category, status, created_at")
        .eq("user_id", userData.user.id)
        .order("created_at", { ascending: false });

      if (!active) return;

      if (error) {
        console.error(
          "お手紙一覧の取得に失敗しました:",
          error
        );
        setLoadError(
          "お手紙を読み込めませんでした。ページを再読み込みしてください。"
        );
      } else {
        setLetters((data ?? []) as Letter[]);
      }

      setLoading(false);
    }

    loadPage();

    return () => {
      active = false;
    };
  }, [router]);

  const filteredLetters = letters.filter(
    (letter) => letter.status === activeTab
  );

  const openCount = letters.filter(
    (letter) => letter.status === "open"
  ).length;

  const albumCount = letters.filter(
    (letter) => letter.status === "resolved"
  ).length;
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

  function formatDate(value: string) {
    return new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(new Date(value));
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
        お手紙を準備しています...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-8 text-[#755761] sm:py-14">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">
        
<header className="relative flex items-center justify-between gap-2 border-b border-[#eedfe2] px-6 py-5 sm:px-10">
  <button
    type="button"
    onClick={() => window.location.reload()}
    disabled={loggingOut}
    className="text-lg font-medium tracking-wider hover:opacity-70"
  >
    maidear
  </button>

  <div className="flex items-center gap-2 sm:gap-3">
    <Link
      href="/mypage"
          onClick={(event) => { if (logoutInProgress.current) event.preventDefault(); }}
      className="flex items-center gap-1 whitespace-nowrap text-sm text-[#956d7b] transition hover:opacity-70"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m15 18-6-6 6-6" />
      </svg>
      お手紙を書く
    </Link>

    <button
      type="button"
      aria-label="設定メニュー"
      aria-expanded={menuOpen}
      aria-controls="user-settings-menu"
      disabled={loggingOut}
      onClick={() => setMenuOpen((current) => !current)}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#b18b97] transition hover:bg-[#f8f1f0] hover:text-[#755761]"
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

  {menuOpen && (
    <>
      <button
        type="button"
        aria-label="メニューを閉じる"
        className="fixed inset-0 z-20 cursor-default"
        onClick={() => {
          if (!loggingOut) setMenuOpen(false);
        }}
      />

      <div
        id="user-settings-menu"
        className="absolute right-6 top-full z-30 w-44 overflow-hidden rounded-lg border border-[#e8d8db] bg-[#fffcfa] shadow-md sm:right-10"
      >
        <Link
          href="/mypage/settings"
          onClick={(event) => { if (logoutInProgress.current) event.preventDefault(); }}
          className="block px-4 py-3 text-sm text-[#755761] transition hover:bg-[#f8f1f0]"
        >
          お届けの設定
        </Link>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="block w-full border-t border-[#eedfe2] px-4 py-3 text-left text-sm text-[#997783] transition hover:bg-[#f8f1f0] disabled:opacity-50"
        >
          {loggingOut ? "ログアウト中…" : "ログアウト"}
        </button>

        {logoutError && (
          <p role="alert" className="px-4 pb-3 text-xs text-red-600">
            {logoutError}
          </p>
        )}
      </div>
    </>
  )}
</header>


        <div className="px-6 pb-12 pt-10 sm:px-10">
          <div className="text-center">
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">
              My Idea Post.
            </p>
<Image
  src="/illustrations/mailbox.png"
  alt="マイディアのちいさなポスト"
  width={240}
  height={240}
  className="mx-auto mt-2 h-20 w-auto object-contain sm:h-24"
  priority
  unoptimized
/>
            <h1 className="mt-2 text-2xl font-medium tracking-wide sm:text-3xl">
              
              この町はずれの<br />とある、ちいさなポスト
            </h1>

            <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />

            
<p className="mt-6 text-sm leading-8 text-[#997783]">
  それは、マイディアの片田舎に住む、あなたのポスト。<br />
  あなたの想いをそっとしまう、大切なポスト。
  
</p>

          </div>

          <div className="mt-10 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setActiveTab("open")}
              aria-pressed={activeTab === "open"}
              className={`rounded-md border px-2 py-3 text-sm transition ${
                activeTab === "open"
                  ? "border-[#ac7c8c] bg-[#ac7c8c] text-white"
                  : "border-[#e4d3d8] bg-white text-[#997783] hover:bg-[#f8f1f0]"
              }`}
            >
              交換中のお手紙
              {openCount > 0 && (
                <span className="ml-2 text-xs opacity-80">
                  ({openCount})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("resolved")}
              aria-pressed={activeTab === "resolved"}
              className={`rounded-md border px-2 py-3 text-sm transition ${
                activeTab === "resolved"
                  ? "border-[#ac7c8c] bg-[#ac7c8c] text-white"
                  : "border-[#e4d3d8] bg-white text-[#997783] hover:bg-[#f8f1f0]"
              }`}
            >
              お手紙のアルバム
              {albumCount > 0 && (
                <span className="ml-2 text-xs opacity-80">
                  ({albumCount})
                </span>
              )}
            </button>
          </div>

          {loadError ? (
            <section className="mt-7 rounded-lg border border-[#e8d8db] bg-white px-5 py-12 text-center">
              <p role="alert" className="text-sm text-red-600">
                {loadError}
              </p>
            </section>
          ) : filteredLetters.length > 0 ? (
            <section
              className="mt-7 space-y-3"
              aria-live="polite"
            >
              {filteredLetters.map((letter) => (
                <Link
                  key={letter.id}
                  href={`/mypage/letters/${letter.id}`}
          onClick={(event) => { if (logoutInProgress.current) event.preventDefault(); }}
                  className="block rounded-lg border border-[#e8d8db] bg-white px-5 py-5 shadow-sm transition hover:border-[#d4b7bf] hover:bg-[#fffcfa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ac7c8c]"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[#b18b97]">
                        {letter.category}
                      </p>

                     <h2 className="mt-2 break-words text-base font-medium">
  {letter.title}
</h2>

                      <p className="mt-3 text-xs text-[#a98b94]">
                        {formatDate(letter.created_at)}
                      </p>
                    </div>

                    <div className="mt-1 flex shrink-0 items-center gap-2">
  {unreadLetterIds.has(letter.id) && (
    <span
      role="img"
      aria-label="未読"
      className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#d94c50]"
    />
  )}

  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="text-[#ac7c8c]"
    aria-hidden="true"
  >
    <path d="m9 18 6-6-6-6" />
  </svg>
</div>
                  </div>
                </Link>
              ))}
            </section>
          ) : (
            <section
              className="mt-7 rounded-lg border border-[#e8d8db] bg-white px-5 py-12 text-center"
              aria-live="polite"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f8f1f0] text-[#ac7c8c]">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="25"
                  height="25"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect
                    x="2"
                    y="4"
                    width="20"
                    height="16"
                    rx="2"
                  />
                  <path d="m2 7 10 7 10-7" />
                </svg>
              </div>

              {activeTab === "open" ? (
                <>
                  <h2 className="mt-6 text-base font-medium">
                    まだお手紙はありません。
                  </h2>

                  <p className="mt-4 text-sm leading-7 text-[#997783]">
                    {letters.length === 0 ? (
                      <>
                        あなたの「こんなことできたら」を、
                        <br />
                        最初のお手紙にしてみませんか？
                      </>
                    ) : (
                      "現在、交換中のお手紙はありません。"
                    )}
                  </p>
                </>
              ) : (
                <>
                  <h2 className="mt-6 text-base font-medium">
                    アルバムには、まだお手紙がありません。
                  </h2>

                  <p className="mt-4 text-sm leading-7 text-[#997783]">
        役目を終えたお手紙は、
                    <br />
                    こちらのアルバムに大切にしまわれます。
                  </p>
                </>
              )}

              {letters.length === 0 && (
                <Link
                  href="/mypage"
          onClick={(event) => { if (logoutInProgress.current) event.preventDefault(); }}
                  className="mt-7 inline-block rounded-md bg-[#ac7c8c] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#956a79]"
                >
                  新しいお手紙を書く
                </Link>
              )}
            </section>
          )}

          <p className="mt-7 text-center text-xs leading-6 text-[#a98b94]">
            新しいお手紙は、右上の「お手紙を書く」から
            <br />
            いつでも送ることができます。
          </p>
        </div>

        <footer className="border-t border-[#eedfe2] px-6 py-6 text-center text-xs text-[#a98b94]">
          © maidear
        </footer>
      </div>
    </main>
  );
}
