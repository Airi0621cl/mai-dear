
type Props = {
  isAdmin?: boolean;
};

export default function NotificationSettings({
  isAdmin = false,
}: Props) {
  return (
    <section className="rounded-xl border border-[#ead9dd] bg-white px-5 py-6 sm:px-7">
      <p className="text-xs tracking-widest text-[#b18b97]">
        NOTIFICATION
      </p>

      <div className="mt-3 flex items-center justify-between gap-4">
        <h2 className="text-lg font-medium">
          通知を受け取る
        </h2>

        <button
          type="button"
          role="switch"
          aria-label="通知を受け取る"
          aria-checked={false}
          disabled
          className="relative h-7 w-12 shrink-0 cursor-not-allowed rounded-full bg-[#e4dadd]"
        >
          <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-sm" />
        </button>
      </div>

      <p className="mt-4 text-sm leading-7 text-[#997783]">
        {isAdmin
          ? "お手紙が届いたときなどに、郵便車があなたにお知らせします。"
          : "お返事が届いたときに、郵便車があなたにお知らせします。"}
      </p>

      <div className="mt-5 border-t border-[#f0e5e7] pt-4">
        <p className="text-xs leading-6 text-[#b18b97]">
          お届けの準備中です。
        </p>
      </div>
    </section>
  );
}
