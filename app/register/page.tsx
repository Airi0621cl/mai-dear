
"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [success, setSuccess] = useState(false);

  async function handleRegister(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    setErrorMessage("");

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setErrorMessage("お名前を入力してください。");
      return;
    }

    if (password.length < 8) {
      setErrorMessage(
        "パスワードは8文字以上で入力してください。"
      );
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage(
        "確認用パスワードが一致していません。"
      );
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            full_name: trimmedName,
          },
          emailRedirectTo:
            `${window.location.origin}/login`,
        },
      });

      if (error) {
        if (error.message.includes("already registered")) {
          setErrorMessage(
            "このメールアドレスはすでに登録されている可能性があります。ログインをお試しください。"
          );
        } else if (
          error.message.includes("rate limit") ||
          error.status === 429
        ) {
          setErrorMessage(
            "短時間に操作が集中しています。少し時間をおいてからお試しください。"
          );
        } else {
          setErrorMessage(
            "会員登録が完了しませんでした。入力内容をご確認のうえ、もう一度お試しください。"
          );
          console.error("会員登録エラー:", error);
        }
        return;
      }

      setSuccess(true);
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      console.error("会員登録エラー:", error);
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
            マイディア
          </Link>
        </header>

        <div className="px-6 pb-12 pt-12 sm:px-10">
          <div className="text-center">
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">
              My Dear, My Idea.
            </p>

            <h1 className="mt-7 text-3xl font-medium tracking-wide">
              Dear you,
            </h1>

            <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />

            <p className="mt-6 text-base tracking-wider text-[#755761]">
              親愛なる、あなたへ。
            </p>

           
          </div>

          {success ? (
            <div
              role="status"
              className="mt-12 rounded-lg border border-[#e8d8db] bg-[#f8f1f0] px-5 py-8 text-center"
            >
              <h2 className="text-lg font-medium">
                あなたへ、お手紙を送りました。
              </h2>

              <p className="mt-5 text-sm leading-8 text-[#997783]">
                ご登録のメールアドレスに、
                <br />
                確認メールをお送りしました。
                <br />
                メールに記載されたリンクを開いて、
                <br />
                登録を完了してください。
              </p>

              <p className="mt-5 text-xs leading-6 text-[#997783]">
                メールが見つからない場合は、
                迷惑メールフォルダもご確認ください。
              </p>

              <Link
                href="/login"
                className="mt-8 inline-block rounded-md bg-[#ac7c8c] px-7 py-3 text-sm font-medium text-white transition hover:bg-[#956a79]"
              >
                ログインページへ
              </Link>
            </div>
          ) : (
            <form
              onSubmit={handleRegister}
              className="mt-12 space-y-6"
            >
              <div>
                <label
                  htmlFor="name"
                  className="mb-2 block text-sm font-medium"
                >
                  お名前
                </label>
                <input
                  id="name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder="あなたのお名前"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(event) =>
                    setName(event.target.value)
                  }
                  disabled={loading}
                  className={inputClass}
                />
              </div>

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
                  autoComplete="new-password"
                  placeholder="パスワード"
                  required
                  minLength={8}
                  value={password}
                  onChange={(event) =>
                    setPassword(event.target.value)
                  }
                  disabled={loading}
                  className={inputClass}
                />
                <p className="mt-2 text-xs text-[#997783]">
                  8文字以上で入力してください。
                </p>
              </div>

              <div>
                <label
                  htmlFor="confirmPassword"
                  className="mb-2 block text-sm font-medium"
                >
                  パスワード（確認用）
                </label>
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  placeholder="もう一度入力してください"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(event) =>
                    setConfirmPassword(event.target.value)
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
                {loading
                  ? "お手紙を準備しています..."
                  : "お手紙を受け取る"}
              </button>
            </form>
          )}

          {!success && (
            <div className="mt-9 border-t border-[#eedfe2] pt-7 text-center">
              <p className="text-sm text-[#997783]">
                すでに会員登録がお済みの方
              </p>

              <Link
                href="/login"
                className="mt-3 inline-block text-sm font-medium text-[#956d7b] underline underline-offset-4 hover:opacity-70"
              >
                ログインはこちら
              </Link>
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
