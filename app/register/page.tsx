
import Link from "next/link";

export default function RegisterPage() {
  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-8 text-[#755761] sm:py-14">
      <div className="mx-auto max-w-md overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">
        <header className="border-b border-[#eedfe2] px-6 py-5 text-center">
          <Link
            href="/"
            className="text-lg font-medium tracking-wider hover:opacity-70"
          >
            まいディア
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

            <p className="mt-4 text-sm leading-8 text-[#997783]">
              ここから、あなたとのお手紙がはじまります。
            </p>
          </div>

          <form className="mt-12 space-y-6">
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
                className="w-full rounded-md border border-[#e4d3d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#ac7c8c]"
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
                className="w-full rounded-md border border-[#e4d3d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#ac7c8c]"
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
                className="w-full rounded-md border border-[#e4d3d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#ac7c8c]"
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
                className="w-full rounded-md border border-[#e4d3d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#ac7c8c]"
              />
            </div>

            <button
              type="button"
              className="w-full rounded-md bg-[#ac7c8c] px-6 py-4 text-sm font-medium text-white transition hover:bg-[#956a79]"
            >
              まいディアをはじめる
            </button>
          </form>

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
        </div>

        <footer className="border-t border-[#eedfe2] px-6 py-6 text-center text-xs text-[#a98b94]">
          © maiDear
        </footer>
      </div>
    </main>
  );
}
