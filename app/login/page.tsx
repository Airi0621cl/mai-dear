
"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleLogin(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    setErrorMessage("");
    setLoading(true);

    try {
      const { error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (error) {
        if (
          error.message.includes("Email not confirmed")
        ) {
          setErrorMessage(
            "メール認証が完了していません。確認メールをご確認ください。"
          );
        } else if (
          error.message.includes("Invalid login credentials")
        ) {
          setErrorMessage(
            "メールアドレスまたはパスワードが正しくありません。"
          );
        } else if (
          error.status === 429
        ) {
          setErrorMessage(
            "短時間に操作が集中しています。少し時間をおいてからお試しください。"
          );
        } else {
          console.error("ログインエラー:", error);
          setErrorMessage(
            "ログインできませんでした。時間をおいて再度お試しください。"
          );
        }
        return;
      }

      const { data: isAdmin, error: adminError } =
  await supabase.rpc("is_mai_dear_admin");

if (adminError) {
  console.error("管理者権限の確認に失敗:", adminError);
  setErrorMessage(
    "ログインできましたが、移動先を確認できませんでした。もう一度お試しください。"
  );
  return;
}

if (isAdmin === true) {
  router.replace("/admin");
} else {
  router.replace("/mypage");
}
    } catch (error) {
      console.error("ログインエラー:", error);
      setErrorMessage(
        "通信に失敗しました。インターネット接続をご確認ください。"
      );
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "w-full rounded-md border border-[#e4d3d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#ac7c8c]";

  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-8 text-[#755761] sm:py-14">
      <div className="mx-auto max-w-md overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">
        <header className="border-b border-[#eedfe2] px-6 py-5 text-center">
          <Link
            href="/"
            className="text-lg font-medium tracking-wider hover:opacity-70"
          >
            maidear
          </Link>
        </header>

        <div className="px-6 pb-12 pt-12 sm:px-10">
          <div className="text-center">
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">
              My Dear, With love,
            </p>

            <h1 className="mt-7 text-2xl font-medium tracking-wider">
              あいを込めて。
            </h1>

            <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />

            <p className="mt-6 text-sm leading-8 text-[#997783]">
              お返事係より。
            </p>
          </div>

          <form
            onSubmit={handleLogin}
            className="mt-12 space-y-6"
          >
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium"
              >
                メールアドレス
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="example@email.com"
                required
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
                disabled={loading}
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-medium"
              >
                パスワード
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="パスワード"
                required
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                disabled={loading}
                className={inputClass}
              />
            </div>

            {errorMessage && (
              <p
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700"
              >
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-[#ac7c8c] px-6 py-4 text-sm font-medium text-white transition hover:bg-[#956a79] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "考え中..." : "お手紙を書く"}
            </button>
          </form>

          <div className="mt-9 border-t border-[#eedfe2] pt-7 text-center">
            <p className="text-sm text-[#997783]">
              はじめての方はこちら
            </p>

            <Link
              href="/register"
              className="mt-3 inline-block text-sm font-medium text-[#956d7b] underline underline-offset-4 hover:opacity-70"
            >
              新規会員登録
            </Link>
          </div>
        </div>

        <footer className="border-t border-[#eedfe2] px-6 py-6 text-center text-xs text-[#a98b94]">
          © maidear
        </footer>
      </div>
    </main>
  );
}
