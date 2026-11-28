
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import NotificationSettings from "@/components/NotificationSettings";

export default function UserSettingsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;

    async function checkUser() {
      try {
        const { data, error } =
          await supabase.auth.getUser();

        if (!active) return;

        if (error || !data.user) {
          router.replace("/login");
          return;
        }

        const {
          data: isAdmin,
          error: adminError,
        } = await supabase.rpc("is_mai_dear_admin");

        if (!active) return;
        if (adminError) throw adminError;

        if (isAdmin === true) {
          router.replace("/admin/settings");
          return;
        }

        setAuthorized(true);
      } catch (error) {
        console.error(
          "設定ページの読み込みに失敗しました:",
          error
        );

        if (active) {
          setErrorMessage(
            "ページを読み込めませんでした。再読み込みしてください。"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void checkUser();

    return () => {
      active = false;
    };
  }, [router]);

  if (loading || (!authorized && !errorMessage)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
        お届けの準備をしています...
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

        <header className="flex items-center justify-between gap-3 border-b border-[#eedfe2] px-6 py-5 sm:px-10">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="text-lg font-medium tracking-wider transition hover:opacity-70"
          >
            maidear
          </button>

          <Link
            href="/mypage/letters"
            className="flex items-center gap-2 whitespace-nowrap text-sm text-[#956d7b] transition hover:opacity-70"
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
            ポストにもどる
          </Link>
        </header>

        <div className="px-6 pb-14 pt-12 sm:px-10">
          <div className="text-center">
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">
              My Dear, My Idea.
            </p>

            <h1 className="mt-6 text-2xl font-medium tracking-wide sm:text-3xl">
              お届けの設定
            </h1>

            <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />

            <p className="mt-6 text-sm leading-7 text-[#997783]">
              あなたのもとへ、届くお知らせ。
            </p>
          </div>

          <div className="mt-12">
            <NotificationSettings />
          </div>
        </div>

        <footer className="border-t border-[#eedfe2] px-6 py-6 text-center text-xs text-[#a98b94]">
          © maidear
        </footer>
      </div>
    </main>
  );
}
