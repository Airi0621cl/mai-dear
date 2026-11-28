
"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useState,
} from "react";
import Link from "next/link";
import {
  useRouter,
  useSearchParams,
} from "next/navigation";
import { supabase } from "@/lib/supabase";

const PAGE_SIZE = 20;

type Letter = {
  id: string;
  title: string;
  category: string;
  created_at: string;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(value));
}

function AdminOpenLettersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const requestedPage = Number(
    searchParams.get("page") ?? "1"
  );

  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage > 0
      ? requestedPage
      : 1;

  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [letters, setLetters] = useState<Letter[]>([]);
  const [totalCount, setTotalCount] = useState(0);

  const loadLetters = useCallback(async () => {
    setLoading(true);
    setAuthorized(false);
    setErrorMessage("");

    try {
      const {
        data: userData,
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !userData.user) {
        router.replace("/login");
        return;
      }

      const {
        data: isAdmin,
        error: adminError,
      } = await supabase.rpc("is_mai_dear_admin");

      if (adminError) {
        throw adminError;
      }

      if (isAdmin !== true) {
        router.replace("/mypage");
        return;
      }

      setAuthorized(true);

      const from = (page - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;

      const {
        data,
        count,
        error,
      } = await supabase
        .from("letters")
        .select(
          "id, title, category, created_at",
          { count: "exact" }
        )
        .eq("status", "open")
        .order("created_at", {
          ascending: false,
        })
        .order("id", {
          ascending: false,
        })
        .range(from, to);

      if (error) {
        throw error;
      }

      setLetters((data ?? []) as Letter[]);
      setTotalCount(count ?? 0);
    } catch (error) {
      console.error(
        "お手紙一覧の取得に失敗しました:",
        error
      );

      setErrorMessage(
        "お手紙を読み込めませんでした。ページを再読み込みしてください。"
      );
    } finally {
      setLoading(false);
    }
  }, [page, router]);

  useEffect(() => {
    void loadLetters();
  }, [loadLetters]);

  const totalPages = Math.max(
    1,
    Math.ceil(totalCount / PAGE_SIZE)
  );

  const fromNumber =
    totalCount === 0
      ? 0
      : (page - 1) * PAGE_SIZE + 1;

  const toNumber = Math.min(
    page * PAGE_SIZE,
    totalCount
  );

  if (loading || !authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
        お手紙を準備しています...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-8 text-[#755761] sm:py-14">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">
        <header className="flex items-center justify-between border-b border-[#eedfe2] px-6 py-5 sm:px-10">
          <Link
            href="/admin"
            className="text-lg font-medium tracking-wider transition hover:opacity-70"
          >
            maidear
          </Link>

          <span className="text-xs tracking-widest text-[#b18b97]">
            ADMIN
          </span>
        </header>

        <div className="px-6 pb-12 pt-10 sm:px-10">
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 text-sm text-[#956d7b] transition hover:opacity-70"
          >
            <span aria-hidden="true">←</span>
            郵便局にもどる
          </Link>

          <div className="mt-9 text-center">
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">
              My Dear, My Idea.
            </p>

            <h1 className="mt-6 text-2xl font-medium tracking-wide sm:text-3xl">
              交換中のお手紙
            </h1>

            <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />

            <p className="mt-6 text-sm leading-7 text-[#997783]">
              届いたお手紙に、素敵なあいディアを。
            </p>
          </div>

          {errorMessage ? (
            <section className="mt-10 rounded-lg border border-[#e8d8db] bg-white px-5 py-10 text-center">
              <p
                role="alert"
                className="text-sm text-red-600"
              >
                {errorMessage}
              </p>

              <button
                type="button"
                onClick={() => void loadLetters()}
                className="mt-5 rounded-md border border-[#d4b7bf] px-5 py-2 text-sm text-[#956d7b] transition hover:bg-[#f8f1f0]"
              >
                再読み込み
              </button>
            </section>
          ) : (
            <>
              <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium">
                  届いているお手紙：{" "}
                  {totalCount.toLocaleString("ja-JP")}{" "}
                  通
                </p>

                <p className="text-xs text-[#997783]">
                  {fromNumber.toLocaleString("ja-JP")}
                  〜
                  {toNumber.toLocaleString("ja-JP")}
                  通目を表示
                </p>
              </div>

              {letters.length > 0 ? (
                <section className="mt-5 space-y-3">
                  {letters.map((letter) => (
                    <Link
                      key={letter.id}
                      href={`/admin/letters/${letter.id}`}
                      className="block rounded-lg border border-[#e8d8db] bg-white px-5 py-5 shadow-sm transition hover:border-[#d4b7bf] hover:bg-[#fffcfa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ac7c8c]"
                    >
                      <p className="text-xs text-[#b18b97]">
                        {letter.category}
                      </p>

                      <div className="mt-2 flex items-start justify-between gap-4">
                        <h2 className="min-w-0 break-words text-base font-medium">
                          {letter.title}
                        </h2>

                        <span
                          aria-hidden="true"
                          className="shrink-0 text-[#ac7c8c]"
                        >
                          →
                        </span>
                      </div>

                      <p className="mt-3 text-xs text-[#a98b94]">
                        {formatDate(letter.created_at)}
                      </p>
                    </Link>
                  ))}
                </section>
              ) : (
                <section className="mt-5 rounded-lg border border-[#e8d8db] bg-white px-5 py-12 text-center">
                  <p className="text-sm text-[#997783]">
                    {totalCount === 0
                      ? "現在、やり取り中のお手紙はありません。"
                      : "このページに表示できるお手紙はありません。"}
                  </p>
                </section>
              )}

              {totalPages > 1 && (
                <nav
                  aria-label="お手紙一覧のページ切り替え"
                  className="mt-8 flex items-center justify-center gap-4"
                >
                  {page > 1 ? (
                    <Link
                      href={`/admin/letters/open?page=${page - 1}`}
                      className="rounded-md border border-[#e4d3d8] bg-white px-4 py-2 text-sm transition hover:bg-[#f8f1f0]"
                    >
                      前へ
                    </Link>
                  ) : (
                    <span className="rounded-md border border-[#e4d3d8] px-4 py-2 text-sm text-[#b9a6ac]">
                      前へ
                    </span>
                  )}

                  <span className="text-sm text-[#997783]">
                    {page} / {totalPages}
                  </span>

                  {page < totalPages ? (
                    <Link
                      href={`/admin/letters/open?page=${page + 1}`}
                      className="rounded-md bg-[#ac7c8c] px-4 py-2 text-sm text-white transition hover:bg-[#956a79]"
                    >
                      次へ
                    </Link>
                  ) : (
                    <span className="rounded-md border border-[#e4d3d8] px-4 py-2 text-sm text-[#b9a6ac]">
                      次へ
                    </span>
                  )}
                </nav>
              )}
            </>
          )}
        </div>

        <footer className="border-t border-[#eedfe2] px-6 py-6 text-center text-xs text-[#a98b94]">
          © maidear
        </footer>
      </div>
    </main>
  );
}

export default function AdminOpenLettersPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
          お手紙を準備しています...
        </main>
      }
    >
      <AdminOpenLettersContent />
    </Suspense>
  );
}
