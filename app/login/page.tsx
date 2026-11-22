
import Link from "next/link";

export default function LoginPage() {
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

            <h1 className="mt-7 text-2xl font-medium tracking-wider">
              お手紙の、つづきを。
            </h1>

            <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />

            <p className="mt-6 text-sm leading-8 text-[#997783]">
              また、あなたにお会いできて嬉しいです。
            </p>
          </div>

          <form className="mt-12 space-y-6">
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
                autoComplete="current-password"
                placeholder="パスワード"
                required
                className="w-full rounded-md border border-[#e4d3d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#ac7c8c]"
              />
            </div>

            <button
              type="button"
              className="w-full rounded-md bg-[#ac7c8c] px-6 py-4 text-sm font-medium text-white transition hover:bg-[#956a79]"
            >
              ログイン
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
          © maiDear
        </footer>
      </div>
    </main>
  );
}
