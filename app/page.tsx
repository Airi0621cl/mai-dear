import Link from "next/link";

const categories = [
  { number: "01", title: "便利なしくみ", description: "日々をちょっと便利にするあいディア" },
  { number: "02", title: "イラスト", description: "あなたのイメージをかたちに" },
  { number: "03", title: "ご相談", description: "小さな困りごとも、お気軽に" },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-6 text-[#755761] sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">
        <header className="flex items-center justify-between border-b border-[#eedfe2] px-6 py-5 sm:px-10">
          <a href="/" className="text-lg font-medium tracking-wider">maidear</a>
          <nav className="flex items-center gap-5 text-sm">
            <a href="#about" className="hidden hover:opacity-60 sm:inline">maidearについて</a>
            <Link href="/login" className="hover:opacity-60">ログイン</Link>
          </nav>
        </header>

        <section className="flex flex-col items-center px-6 pb-20 pt-20 text-center sm:pt-28">
          <p className="text-xs tracking-[0.22em] text-[#ae8994]">My Dear, My Idea.</p>
          <h1 className="mt-5 text-5xl font-medium tracking-[0.12em] sm:text-6xl">
  <span className="whitespace-nowrap">マイディア</span>
  <br className="sm:hidden" />
  の
  <br className="hidden sm:block" />
  <span className="whitespace-nowrap">ちいさな</span>
  <br className="sm:hidden" />
  <span className="whitespace-nowrap">郵便局</span>
</h1>
          <div className="mt-7 h-px w-24 bg-[#d4b7bf]" />
          <p className="mt-7 text-sm leading-8 text-[#997783] sm:text-base">
            あなたの「できたらいいな」を、いっしょに。
          </p>

          <div className="mt-14 flex h-24 w-24 items-center justify-center rounded-2xl bg-[#f9eff0]">
            <svg width="45" height="45" viewBox="0 0 24 24" fill="none" stroke="#b58a97" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="m3 7 9 6 9-6" />
            </svg>
          </div>

          <h2 className="mt-7 text-2xl font-medium tracking-widest">あいディア</h2>
          <p className="mt-5 text-sm leading-9 text-[#806771]">
            小さな「好き」も、大きな理想も。<br />
            あなたの想いを聞かせてください。
          </p>

          <div className="mt-10 flex w-full max-w-xs flex-col gap-3">
            <Link href="/register" className="rounded-md bg-[#ac7c8c] px-6 py-4 text-center text-sm font-medium text-white transition hover:bg-[#956a79]">
              新規会員登録
            </Link>
            <Link href="/login" className="rounded-md border border-[#b68e9b] px-6 py-4 text-center text-sm font-medium text-[#956d7b] transition hover:bg-[#faf2f3]">
              ログイン
            </Link>
          </div>
        </section>

        <section id="about" className="border-t border-[#eedfe2] px-6 py-14 sm:px-12">
          <div className="text-center">
            <p className="text-xs tracking-widest text-[#b18b97]">What can I ask?</p>
            <h2 className="mt-4 text-lg font-medium">こんな「あいディア」をお届けします</h2>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {categories.map((category) => (
              <div key={category.number} className="rounded-lg bg-[#faf2f3] px-5 py-8 text-center">
                <p className="text-xs text-[#b58a97]">{category.number}</p>
                <h3 className="mt-4 font-medium">{category.title}</h3>
                <p className="mt-3 text-xs leading-6 text-[#997783]">{category.description}</p>
              </div>
            ))}
          </div>
        </section>

        <footer className="border-t border-[#eedfe2] px-6 py-7 text-center text-xs text-[#a98b94]">
          © maidear
        </footer>
      </div>
    </main>
  );
}