"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type LetterCounts = {
  open: number;
  resolved: number;
};

export default function AdminPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [counts, setCounts] = useState<LetterCounts>({
    open: 0,
    resolved: 0,
  });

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

  if (loading || !authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
        管理者ページを準備しています...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-8 text-[#755761] sm:py-14">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">
        <header className="border-b border-[#eedfe2] px-6 py-5 sm:px-10">
          <div className="flex items-center justify-between gap-4">
            <Link
              href="/admin"
              className="text-lg font-medium tracking-wider transition hover:opacity-70"
            >
              maidear
            </Link>

            <div className="flex items-center gap-3">
              <span className="text-xs tracking-widest text-[#b18b97]">
                ADMIN
              </span>
              <Link
                href="/admin/settings"
                aria-label="ちょっと、お仕立て"
                title="ちょっと、お仕立て"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#b18b97] transition hover:bg-[#f8f1f0] hover:text-[#755761] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ac7c8c]"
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


              </Link>
            </div>
          </div>
        </header>

        <div className="px-6 pb-14 pt-12 sm:px-10">
          <div className="text-center">
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">
              My Dear, My Idea.
            </p>

            <h1 className="mt-6 text-2xl font-medium tracking-wide sm:text-3xl">
              マイディアのちいさな郵便局
            </h1>

            <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />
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
                className="group flex min-h-44 flex-col justify-between rounded-xl border border-[#e8d8db] bg-[#f8f1f0] p-4 transition hover:border-[#cba7b2] hover:bg-[#f5e9eb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ac7c8c] sm:p-6"
              >
                <h2 className="text-sm font-medium leading-6 text-[#956d7b]">
                  交換中
                </h2>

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
                  ↗
                </span>
              </Link>

              <Link
                href="/admin/letters/resolved"
                className="group flex min-h-44 flex-col justify-between rounded-xl border border-[#e8d8db] bg-[#f8f1f0] p-4 transition hover:border-[#cba7b2] hover:bg-[#f5e9eb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ac7c8c] sm:p-6"
              >
                <h2 className="text-sm font-medium leading-6 text-[#956d7b]">
                  アルバム
                </h2>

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
                  ↗
                </span>
              </Link>
            </section>
          )}
          {!errorMessage && (
            <div className="mt-8 border-t border-[#eedfe2] pt-7 text-center">
              <p className="text-sm text-[#997783]">
                これまでに届いたお手紙：
                <span className="ml-2 text-xl font-medium tabular-nums text-[#755761]">
                  {(counts.open + counts.resolved).toLocaleString("ja-JP")}
                </span>
                <span className="ml-1 text-xs">通</span>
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
