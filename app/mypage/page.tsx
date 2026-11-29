"use client";
import {
  useEffect,
  useRef,
  useState,
} from "react";
import LetterAttachmentEditor, { type AttachmentEditorState } from "@/components/LetterAttachmentEditor";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useMaiDearUnreadSummary } from "@/lib/use-mai-dear-unread-summary";
type LetterCategory = {
  id: string;
  name: string;
  sort_order: number;
  description: string | null;
};
const DRAFT_PREFIX = "mai-dear-letter-text-draft-v1:";
type TextDraft = { title: string; category: string; message: string };
type CloudDraft = { id: string; title: string; category: string; body: string };
const emptyDraft = (): TextDraft => ({ title: "", category: "", message: "" });
const hasContent = (d: TextDraft) => !!(d.title || d.category || d.message);
const sameDraft = (a: TextDraft, b: TextDraft) =>
  a.title === b.title && a.category === b.category && a.message === b.message;
export default function MyPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [, setName] = useState("");
  const [categories, setCategories] =
    useState<LetterCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] =
    useState(true);
  const [categoriesError, setCategoriesError] =
    useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [message, setMessage] = useState("");
  const [letterId, setLetterId] = useState<string | null>(null);
  const [imageState, setImageState] = useState<AttachmentEditorState>({ count: 0, busy: false, ready: false, hasPendingJobs: false, attachmentIds: [] });
  const sendingRef = useRef(false);
  const navigationGuard = useRef({ locked: false, operations: 0 });
  const [navigating, setNavigating] = useState(false);
  const savedText = useRef<TextDraft | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftOwner, setDraftOwner] = useState("");
  const unreadSummary = useMaiDearUnreadSummary(
  draftOwner || null
);

const hasUnreadLetters =
  (unreadSummary?.total_unread_letters ?? 0) > 0;
  const [draftStatus, setDraftStatus] = useState("");
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudConflict, setCloudConflict] = useState<{ local: TextDraft; cloud: TextDraft } | null>(null);
  const cloudId = useRef<string | null>(null);
  const cloudChain = useRef<Promise<void>>(Promise.resolve());
  const cloudGeneration = useRef(0);
  const latestText = useRef<TextDraft>(emptyDraft());
  const cloudBlocked = useRef(false);
  const [, setCloudLoadInfo] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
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
      const owner = userData.user.id;
      setDraftOwner(owner);
      let local = emptyDraft();
      let localExists = false;
      try {
        const raw = localStorage.getItem(DRAFT_PREFIX + owner);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<TextDraft>;
          local = {
            title: typeof parsed.title === "string" ? parsed.title.slice(0, 100) : "",
            category: typeof parsed.category === "string" ? parsed.category : "",
            message: typeof parsed.message === "string" ? parsed.message.slice(0, 10000) : "",
          };
          localExists = hasContent(local);
        }
      } catch (error) {
        console.error("端末の下書きを読み込めませんでした:", error);
        setDraftStatus("端末の下書きを読み込めませんでした。保存内容を確認してください。");
        cloudBlocked.current = true;
      }
      // サーバー側は本人の draft のみ取得。取得失敗時は絶対に新規作成しない。
      const { data: cloudRows, error: cloudError } = await supabase
        .from("letters")
        .select("id, title, category, body")
        .eq("user_id", owner)
        .eq("status", "draft")
        .order("created_at", { ascending: false })
        .limit(2);
      if (!active) return;
      if (cloudError) {
        setCloudLoadInfo(`クラウド取得：エラー (${cloudError.code || "unknown"})`);
        console.error("クラウド下書き取得エラー:", cloudError);
        cloudBlocked.current = true;
        setDraftStatus("クラウドを確認できません。端末の文章は保持しています。");
      } else if ((cloudRows?.length ?? 0) > 1) {
        setCloudLoadInfo(`クラウド取得：${cloudRows?.length}件（複数）`);
        cloudBlocked.current = true;
        setDraftStatus("下書きが複数あります。安全のためクラウドへの自動保存を停止しました。");
      } else if (cloudRows?.length === 1) {
        setCloudLoadInfo("クラウド取得：1件");
        const found = cloudRows[0] as CloudDraft;
        cloudId.current = found.id;
        setLetterId(found.id);
        const remote: TextDraft = { title: found.title, category: found.category, message: found.body };
        savedText.current = remote;
        if (localExists && !sameDraft(local, remote)) {
          cloudBlocked.current = true;
          setCloudConflict({ local, cloud: remote });
          setDraftStatus("端末とクラウドに異なる下書きがあります。保存する内容を選んでください。");
        } else {
          local = remote;
          setDraftStatus("クラウドの下書きを復元しました");
        }
      } else if (!cloudBlocked.current) {
        setCloudLoadInfo("クラウド取得：0件");
        setDraftStatus(localExists ? "端末の下書きを復元しました。クラウドにも保存します。" : "入力すると自動保存します");
      }
      latestText.current = local;
      setTitle(local.title);
      setCategory(local.category);
      setMessage(local.message);
      setDraftReady(true);
      setCloudReady(true);
      const fullName =
        userData.user.user_metadata?.full_name;
      setName(
        typeof fullName === "string" ? fullName : ""
      );
      const { data, error } = await supabase
        .from("letter_categories")
        .select("id, name, sort_order, description")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
      if (!active) return;
      if (error) {
        console.error("カテゴリー取得エラー:", error);
        setCategoriesError(
          "カテゴリーを読み込めませんでした。ページを再読み込みしてください。"
        );
      } else {
        setCategories(data ?? []);
      }
      setCategoriesLoading(false);
      setLoading(false);
    }
    loadPage();
    return () => {
      active = false;
    };
  }, [router]);
  // 端末保存はクラウド通信と独立。保存失敗時は成功と表示しない。
  useEffect(() => {
    if (!draftReady || !draftOwner || sendingRef.current) return;
    latestText.current = { title, category, message };
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_PREFIX + draftOwner, JSON.stringify(latestText.current));
        if (cloudBlocked.current) return;
        // 保存中という表示は、実際にクラウド通信を開始したときだけ出す。
        // 復元直後の端末保存によって、復元成功の表示を消さない。
      } catch (error) {
        console.error("端末への保存に失敗しました:", error);
        setDraftStatus("端末への保存に失敗しました。内容をコピーして保管してください。");
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [draftReady, draftOwner, title, category, message]);
  async function persistDraft(current: TextDraft): Promise<string> {
    if (cloudBlocked.current || !draftOwner) throw new Error("下書きの状態を確認してください。");
    const payload = { title: current.title, category: current.category, body: current.message };
    if (cloudId.current) {
      const previous = savedText.current;
      if (!previous) throw new Error("保存済みの文章を確認できません。");
      const { data, error } = await supabase.from("letters").update(payload)
        .eq("id", cloudId.current).eq("user_id", draftOwner).eq("status", "draft")
        .eq("title", previous.title).eq("category", previous.category).eq("body", previous.message).select("id");
      if (error || !data?.length) throw error ?? new Error("別の端末で下書きが変更された可能性があります。");
    } else {
      const { data, error } = await supabase.from("letters").insert({ user_id: draftOwner, status: "draft", ...payload }).select("id").single();
      if (error || !data) throw error ?? new Error("下書きを作成できませんでした。");
      cloudId.current = data.id;
      setLetterId(data.id);
    }
    savedText.current = current;
    return cloudId.current!;
  }
  function queueSave(current: TextDraft): Promise<string> {
    const task = cloudChain.current.then(() => persistDraft(current));
    cloudChain.current = task.then(() => {}, (error) => {
      cloudBlocked.current = true;
      console.error("下書き保存エラー", error);
      setDraftStatus("クラウドへの保存に失敗しました。端末の文章を確認して再読み込みしてください。");
    });
    return task;
  }
  useEffect(() => {
    if (!draftReady || !cloudReady || !draftOwner || cloudBlocked.current || sendingRef.current) return;
    const current = { title, category, message };
    if (!hasContent(current) && !cloudId.current) return;
    const generation = ++cloudGeneration.current;
    const timer = window.setTimeout(() => {
      if (navigationGuard.current.locked || sendingRef.current || generation !== cloudGeneration.current || cloudBlocked.current) return;
      setDraftStatus("クラウドに保存中…");
      void queueSave(current).then(() => {
        if (generation === cloudGeneration.current && !sendingRef.current) setDraftStatus("文章をクラウドに保存しました");
      }).catch(() => {});
    }, 1000);
    return () => window.clearTimeout(timer);
  // queueSave uses the current owner; the text and owner are dependencies.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftReady, cloudReady, draftOwner, title, category, message]);
  async function ensureDraft() {
    if (sendingRef.current || cloudBlocked.current) throw new Error("下書きの状態を確認してください。");
    ++cloudGeneration.current;
    const current = { title, category, message };
    const id = await queueSave(current);
    return { letterId: id };
  }
  function chooseDraft(source: "local" | "cloud") {
    if (!cloudConflict || !draftOwner) return;
    const chosen = source === "local" ? cloudConflict.local : cloudConflict.cloud;
    // 選択した内容をまず端末に同期保存してからクラウド同期を再開する。
    try {
      localStorage.setItem(DRAFT_PREFIX + draftOwner, JSON.stringify(chosen));
    } catch (error) {
      console.error("下書きの端末保存に失敗しました:", error);
      setDraftStatus("端末への保存に失敗しました。内容をコピーして保管してください。");
      return;
    }
    cloudBlocked.current = false;
    setCloudConflict(null);
    setTitle(chosen.title);
    setCategory(chosen.category);
    setMessage(chosen.message);
    // 同じ内容を選んだ場合でもクラウド同期が動くようにする。
    setCloudReady(false);
    window.setTimeout(() => setCloudReady(true), 0);
    setDraftStatus("選んだ下書きを保存しています…");
  }
  async function navigateSafely(destination?: string) {
    const guard = navigationGuard.current;
    if (guard.locked || sendingRef.current || guard.operations || imageState.busy || !imageState.ready || imageState.hasPendingJobs) {
      setDraftStatus("画像やお手紙の処理が終わるまでお待ちください。");
      return;
    }
    if (!draftReady || !cloudReady || cloudBlocked.current || cloudConflict) {
      setDraftStatus("下書きの保存状態を確認してください。必要に応じて文章をコピーしてください。");
      return;
    }
    guard.locked = true;
    setNavigating(true);
    ++cloudGeneration.current;
    try {
      const current = { title, category, message };
      localStorage.setItem(DRAFT_PREFIX + draftOwner, JSON.stringify(current));
      await cloudChain.current;
      if (cloudBlocked.current) throw new Error("SAVE_BLOCKED");
      if ((hasContent(current) || cloudId.current) && (!savedText.current || !sameDraft(current, savedText.current))) {
        await queueSave(current);
      }
      if (destination) window.location.assign(destination);
      else window.location.reload();
    } catch (error) {
      console.error(error);
      setDraftStatus("保存を確認できませんでした。画面は移動していません。");
      guard.locked = false;
      setNavigating(false);
    }
  }
  async function handleSendLetter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (navigationGuard.current.locked || sendingRef.current || cloudBlocked.current || cloudConflict || !imageState.ready || imageState.busy || imageState.hasPendingJobs || !title.trim() || !message.trim() || !categories.some(item => item.name === category)) return;
    sendingRef.current = true;
    setSending(true);
    setSendError("");
    ++cloudGeneration.current;
    const current = { title, category, message };
    const ids = [...imageState.attachmentIds];
    let id: string | null = null;
    try {
      localStorage.setItem(DRAFT_PREFIX + draftOwner, JSON.stringify(current));
      id = await queueSave(current);
      const { error } = await supabase.rpc("publish_mai_dear_letter_checked", {
        p_letter_id: id, p_expected_title: current.title, p_expected_category: current.category,
        p_expected_body: current.message, p_expected_attachment_ids: ids,
      });
      if (error) throw error;

// 送信済みの下書き情報を初期化する。
++cloudGeneration.current;

cloudId.current = null;
savedText.current = null;
latestText.current = emptyDraft();

setLetterId(null);
setTitle("");
setCategory("");
setMessage("");

setImageState({
  count: 0,
  busy: false,
  ready: false,
  hasPendingJobs: false,
  attachmentIds: [],
});

setDraftStatus("入力すると自動保存します");

// 端末に保存された下書きを削除する。
try {
  localStorage.removeItem(DRAFT_PREFIX + draftOwner);
} catch (error) {
  console.error(error);
}

// 送信後はページを完全に切り替える。
window.location.replace("/mypage/letters");
    } catch (error) {
      console.error("送信エラー", error);
      // A failed response may follow a successful commit. Do not retry blindly.
      cloudBlocked.current = true;
      setSendError("送信結果を確認できませんでした。「これまでのお手紙」を確認し、未送信の場合は再読み込みしてください。");
      sendingRef.current = false;
      setSending(false);
    }
  }
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
        お手紙を準備しています...
      </main>
    );
  }
  const inputClass =
    "w-full rounded-md border border-[#e4d3d8] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#ac7c8c]";
  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-8 text-[#755761] sm:py-14">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">
        <header className="flex items-center justify-between border-b border-[#eedfe2] px-6 py-5 sm:px-10">
          <button type="button" disabled={navigating} onClick={() => void navigateSafely()} className="text-lg font-medium tracking-wider hover:opacity-70">maidear</button>
          <Link
            href="/mypage/letters"
            onClick={(event) => { event.preventDefault(); void navigateSafely("/mypage/letters"); }}
           aria-label={
  hasUnreadLetters
    ? "これまでのお手紙（未読あり）"
    : "これまでのお手紙"
}
title="これまでのお手紙"
className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#e4d3d8] text-[#956d7b] transition hover:bg-[#f8f1f0]"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="21"
              height="21"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
            </svg>
            {hasUnreadLetters && (
  <span
    aria-hidden="true"
    className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-[#d94c50] ring-2 ring-[#fffcfa]"
  />
)}
          </Link>
        </header>
        <div className="px-6 pb-12 pt-10 sm:px-10">
          <div className="text-center">
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">
              Dear Idea,
            </p>
            <h1 className="mt-6 text-3xl font-medium tracking-wide">
              まっさらな便箋に。
            </h1>
            <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />
            <p className="mt-6 text-sm leading-8 text-[#997783]">
小さな「好き」も、大きな理想も。
<br />
あなたの言葉で、聞かせてください。
            </p>
          </div>
          {cloudConflict && (
            <div className="mt-5 rounded-lg border border-[#d8bec6] bg-white p-4 text-sm leading-7">
              <p className="font-medium">下書きが2種類あります</p>
              <p>端末の下書きとクラウドの下書きが異なります。残したい方を選んでください。選ばなかった内容は上書きされるため、必要なら先に文章をコピーしてください。</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => chooseDraft("local")} className="rounded-md border border-[#d8bec6] px-4 py-2">端末の下書きを使う</button>
                <button type="button" onClick={() => chooseDraft("cloud")} className="rounded-md border border-[#d8bec6] px-4 py-2">クラウドの下書きを使う</button>
              </div>
            </div>
          )}
          <form
            className="mt-6 space-y-7"
            onSubmit={handleSendLetter}
          >
            <div>
              <label
                htmlFor="title"
                className="mb-2 block text-sm font-medium"
              >
                タイトル
              </label>
              <input
                id="title"
                name="title"
                type="text"
                placeholder="お手紙のタイトル"
                maxLength={100}
                required
                value={title}
                disabled={navigating || sending || !!cloudConflict}
                onChange={(event) =>
                  setTitle(event.target.value)
                }
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="category"
                className="mb-2 block text-sm font-medium"
              >
                カテゴリー
              </label>
              <select
                id="category"
                name="category"
                required
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                disabled={navigating || sending || categoriesLoading || !!categoriesError || !!cloudConflict || categories.length === 0}
                className={inputClass}
              >
                <option value="">
                  {categoriesLoading
                    ? "カテゴリーを読み込み中..."
                    : "カテゴリーを選択してください"}
                </option>
                {categories.map((item) => (
                  <option key={item.id} value={item.name}>
                    {item.name}
                  </option>
                ))}
                {!!category && !categories.some((item) => item.name === category) && (
                  <option value={category} disabled>
                    {category}（現在選択できません）
                  </option>
                )}
              </select>
              {!categoriesLoading && !categoriesError && categories.length === 0 && (
                <p className="mt-2 text-xs text-[#997783]">
                  現在選べるカテゴリーはありません。
                </p>
              )}
              {!categoriesLoading && !categoriesError && (() => {
                const selected = categories.find((item) => item.name === category);
                return selected?.description?.trim() ? (
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-[#997783]">
                    {selected.description}
                  </p>
                ) : null;
              })()}
              {!categoriesLoading && !categoriesError && !!category &&
                !categories.some((item) => item.name === category) && (
                  <p role="alert" className="mt-2 text-xs leading-6 text-[#956d7b]">
                    下書きに保存されたカテゴリー「{category}」は、現在の選択肢にありません。
                    名前が変更されたか、非表示になった可能性があります。
                    お手紙の内容はそのままです。カテゴリーを選び直してください。
                  </p>
                )}
              {categoriesError && (
                <p className="mt-2 text-xs text-red-600">
                  {categoriesError}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor="message"
                className="mb-2 block text-sm font-medium"
              >
                １通目。
              </label>
              <textarea
                id="message"
                name="message"
                rows={9}
                maxLength={10000}
                required
                placeholder="あなたの理想を聞かせてください。"
                value={message}
                disabled={navigating || sending || !!cloudConflict}
                onChange={(event) =>
                  setMessage(event.target.value)
                }
                className={`${inputClass} resize-y leading-7`}
              />
            </div>
            <LetterAttachmentEditor
              mode="initial"
              navigationGuard={navigationGuard}
              letterId={letterId}
              disabled={navigating || sending || !!cloudConflict || cloudBlocked.current || !cloudReady}
              ensureDraft={ensureDraft}
              onStateChange={setImageState}
            />
            <p aria-live="polite" className="text-xs text-[#997783]">{draftStatus}</p>
            <div className="flex justify-end">
              <button type="submit" disabled={navigating || sending || !!cloudConflict || cloudBlocked.current || !cloudReady || !imageState.ready || imageState.busy || imageState.hasPendingJobs || categoriesLoading || !!categoriesError || !categories.some(item => item.name === category) || !title.trim() || !message.trim()} className="rounded-md bg-[#ac7c8c] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#956a7a] disabled:cursor-not-allowed disabled:opacity-50">
                {sending ? "お届けしています..." : "お手紙を送る"}
              </button>
            </div>
          </form>
          {sendError && (
            <p role="alert" className="mt-5 text-center text-sm text-red-600">
              {sendError}
            </p>
          )}
          <p className="mt-5 text-center text-xs leading-6 text-[#a98b94]">
            あなたの想いを、お手紙にしてお届けします。
            <br />
            送信後は「これまでのお手紙」から確認できます。
          </p>
        </div>
        <footer className="border-t border-[#eedfe2] px-6 py-6 text-center text-xs text-[#a98b94]">
          © maidear
        </footer>
      </div>
    </main>
  );
}
