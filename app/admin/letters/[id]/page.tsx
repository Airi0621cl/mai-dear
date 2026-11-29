"use client";


import {
  FormEvent,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { getUnreadEvents, markEventsRead, type UnreadEvent } from "@/lib/mai-dear-notifications";
import { useMaiDearUnreadLetters } from "@/lib/use-mai-dear-unread-letters";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import LetterAttachmentEditor, { type AttachmentEditorState } from "@/components/LetterAttachmentEditor";
import LetterAttachmentViewer from "@/components/LetterAttachmentViewer";
import { fetchLetterAttachments, type LetterAttachment } from "@/lib/letter-attachments";


type Letter = {
  id: string;
  user_id: string;
  title: string;
  category: string;
  body: string;
  status: "open" | "resolved";
  created_at: string;
  resolved_at: string | null;
};

type LetterMessage = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function AdminLetterDetailContent() {
  const params = useParams();
  const router = useRouter();

  const letterId =
    typeof params.id === "string" ? params.id : "";

  const [userId, setUserId] = useState<string | null>(null);
  const [readSnapshot, setReadSnapshot] = useState<{userId: string; ids: string[]} | null>(null);
  const [readError, setReadError] = useState("");
  const [navigating, setNavigating] = useState(false);
  const [navigationError, setNavigationError] = useState("");
  const navigationGuard = useRef({ locked: false, operations: 0 });
  const unreadLetters = useMaiDearUnreadLetters(userId);
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const deletingRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [letter, setLetter] = useState<Letter | null>(null);
  const [messages, setMessages] = useState<LetterMessage[]>([]);

  const [senderName, setSenderName] = useState("利用者さん");

  const [replyBody, setReplyBody] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sendNotice, setSendNotice] = useState("");

  const sendingRef = useRef(false);
  const [attachments, setAttachments] = useState<LetterAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [replyDraftId, setReplyDraftId] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftStatus, setDraftStatus] = useState("");
  const [draftBlocked, setDraftBlocked] = useState(false);
  const [imageState, setImageState] = useState<AttachmentEditorState>({count: 0, busy: false, ready: false, hasPendingJobs: false, attachmentIds: []});
  const draftRef = useRef<{id: string; updated: string; body: string} | null>(null);
  const latestBody = useRef("");
  const saveChain = useRef<Promise<unknown>>(Promise.resolve());
  const blockedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);


  const loadPage = useCallback(async () => {
    setLoading(true);
    setAuthorized(false);
    setErrorMessage("");
    setReadSnapshot(null);
    setReadError("");

    try {
      if (!letterId) {
        throw new Error("お手紙IDがありません。");
      }

      const { data: userData, error: userError } =
        await supabase.auth.getUser();

      if (userError || !userData.user) {
        router.replace("/login");
        return;
      }

      const { data: isAdmin, error: adminError } =
        await supabase.rpc("is_mai_dear_admin");

      if (adminError) throw adminError;

      if (isAdmin !== true) {
        router.replace("/mypage");
        return;
      }

      setAuthorized(true);
      setUserId(userData.user.id);
      let events: UnreadEvent[] = [];
      try {
        events = await getUnreadEvents(letterId);
      } catch (error) {
        console.error("未読情報の取得に失敗しました:", error);
        setReadError("未読情報を確認できませんでした。再読み込みしてください。");
      }

      const { data: letterData, error: letterError } =
        await supabase
          .from("letters")
          .select(
            "id, user_id, title, category, body, status, created_at, resolved_at"
          )
          .eq("id", letterId)
          .in("status", ["open", "resolved"])
          .maybeSingle();

      if (letterError) throw letterError;

      if (!letterData) {
        setLetter(null);
        setErrorMessage("お手紙が見つかりませんでした。");
        return;
      }

      const [messageResult, nameResult] = await Promise.all([
        supabase
          .from("letter_messages")
          .select("id, sender_id, body, created_at")
          .eq("letter_id", letterId)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true }),

        supabase.rpc("get_mai_dear_letter_sender_name", {
          p_letter_id: letterId,
        }),
      ]);

      if (messageResult.error) {
        throw messageResult.error;
      }

      if (nameResult.error) {
        throw nameResult.error;
      }

      setLetter(letterData as Letter);
      setMessages(
        (messageResult.data ?? []) as LetterMessage[]
      );

      let attachmentsLoaded = false;
      try {
        setAttachments(await fetchLetterAttachments({type: "sent", letterId}));
        setAttachmentError("");
        attachmentsLoaded = true;
      } catch (error) {
        console.error(error);
        setAttachmentError("添付画像を読み込めませんでした。再読み込みしてください。");
      }
      if (letterData.status === "open") {
        const {data: draft, error: draftError} = await supabase.from("letter_reply_drafts")
          .select("id, body, updated_at").eq("letter_id", letterId).eq("user_id", userData.user.id).maybeSingle();
        if (draftError) {
          setSendError("下書きを読み込めませんでした。再読み込みしてください。");
        } else {
          draftRef.current = draft ? {id: draft.id, updated: draft.updated_at, body: draft.body} : null;
          latestBody.current = draft?.body ?? "";
          setReplyBody(latestBody.current);
          setReplyDraftId(draft?.id ?? null);
          setDraftReady(true);
        }
      }
      setSenderName(
        typeof nameResult.data === "string" &&
          nameResult.data.trim()
          ? nameResult.data.trim()
          : "利用者さん"
      );
      if (attachmentsLoaded) {
        const messageIds = new Set((messageResult.data ?? []).map(message => message.id));
        setReadSnapshot({userId: userData.user.id, ids: events.filter(event =>
          event.event_type === "letter_published" ||
          (event.event_type === "letter_resolved" && letterData.status === "resolved") ||
          (event.event_type === "user_reply" && event.message_id !== null && messageIds.has(event.message_id))
        ).map(event => event.event_id)});
      }
    } catch (error) {
      console.error(
        "お手紙詳細の読み込みに失敗しました:",
        error
      );

      setErrorMessage(
        "お手紙を読み込めませんでした。ページを再読み込みしてください。"
      );
    } finally {
      setLoading(false);
    }
  }, [letterId, router]);

  useEffect(() => {
    void loadPage();
    try {
      const key = `mai-dear-admin-sent:${letterId}`;
      if (sessionStorage.getItem(key)) {
        sessionStorage.removeItem(key);
        setSendNotice("お返事を送信しました。");
      }
    } catch {}
  }, [loadPage, letterId]);

  useEffect(() => {
    if (loading || !authorized || errorMessage || !readSnapshot || !letter || letter.id !== letterId) return;
    let active = true;
    let running = false;
    async function markVisible() {
      if (!active || running || document.visibilityState !== "visible" || !readSnapshot) return;
      running = true;
      try {
        const {data, error} = await supabase.auth.getUser();
        if (error) throw error;
        if (!active || data.user?.id !== readSnapshot.userId || document.visibilityState !== "visible") return;
        await markEventsRead(letterId, readSnapshot.ids);
        if (active) { setReadError(""); }
      } catch (error) {
        console.error("既読処理に失敗しました:", error);
        if (active) setReadError("既読状態を更新できませんでした。再読み込みしてください。");
      } finally { running = false; }
    }
    void markVisible();
    document.addEventListener("visibilitychange", markVisible);
    return () => { active = false; document.removeEventListener("visibilitychange", markVisible); };
  }, [loading, authorized, errorMessage, readSnapshot, letter, letterId]);

  function saveDraft(body: string) {
    const task = saveChain.current.then(async () => {
      if (!draftReady || blockedRef.current) throw new Error("DRAFT_BLOCKED");
      const previous = draftRef.current;
      if (previous && previous.body === body) return previous.id;
      setDraftStatus("下書きを保存中…");
      const {data, error} = await supabase.rpc("save_mai_dear_reply_draft_checked", {
        p_letter_id: letterId,
        p_body: body,
        p_expected_draft_id: previous?.id ?? null,
        p_expected_updated_at: previous?.updated ?? null,
        p_expected_last_message_id: messages[messages.length - 1]?.id ?? null,
      });
      if (error) throw error;
      const row = data?.[0];
      if (!row?.draft_id || !row?.draft_updated_at) throw new Error("SAVE_UNCONFIRMED");
      draftRef.current = {id: row.draft_id, updated: row.draft_updated_at, body};
      setReplyDraftId(row.draft_id);
      setDraftStatus("文章をクラウドに保存しました");
      return row.draft_id as string;
    }).catch((error) => {
      console.error(error);
      blockedRef.current = true;
      setDraftBlocked(true);
      setDraftStatus("保存を確認できません。文章をコピーしてから再読み込みしてください。");
      throw error;
    });
    saveChain.current = task.catch(() => undefined);
    return task;
  }

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, [letterId]);

  function changeReply(body: string) {
    if (navigationGuard.current.locked) return;
    latestBody.current = body;
    setReplyBody(body);
    setSendNotice("");
    setSendError("");
    if (timerRef.current) clearTimeout(timerRef.current);
    setDraftStatus("未保存の変更があります");
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (!navigationGuard.current.locked && !sendingRef.current) void saveDraft(body).catch(() => undefined);
    }, 800);
  }

  async function ensureReplyDraft() {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    const id = await saveDraft(latestBody.current);
    return {letterId, replyDraftId: id};
  }

  async function handleSendReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (navigationGuard.current.locked || !letter || letter.status !== "open" || deletingRef.current || !draftReady || blockedRef.current || sendingRef.current || !imageState.ready || imageState.busy || imageState.hasPendingJobs) return;
    const body = latestBody.current;
    if (!body.trim() || body.length > 10000) return;
    sendingRef.current = true;
    setSending(true);
    setSendError("");
    setSendNotice("");
    try {
      const target = await ensureReplyDraft();
      const {error} = await supabase.rpc("publish_mai_dear_reply_checked", {
        p_reply_draft_id: target.replyDraftId,
        p_expected_body: body,
        p_expected_attachment_ids: imageState.attachmentIds,
      });
      if (error) throw error;
      try { sessionStorage.setItem(`mai-dear-admin-sent:${letterId}`, "1"); } catch {}
      window.location.reload();
    } catch (error) {
      console.error(error);
      blockedRef.current = true;
      setDraftBlocked(true);
      setSendError("送信を確認できませんでした。文章をコピーしてから再読み込みし、送信履歴を確認してください。");
      sendingRef.current = false;
      setSending(false);
    }
  }

  async function handleDelete() {
    if (navigationGuard.current.locked || !letter || !showDeleteConfirm || deletingRef.current || sendingRef.current || imageState.busy) return;

    deletingRef.current = true;
    setDeleting(true);
    setDeleteError("");

    try {
      const { data, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError || !data.session?.access_token) {
        throw new Error("ログイン情報を取得できませんでした。");
      }

      const response = await fetch(
        `/api/admin/letters/${encodeURIComponent(letter.id)}/delete`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${data.session.access_token}`,
          },
        }
      );

      const result: { deleted?: boolean; error?: string } =
        await response.json();

      if (!response.ok || result.deleted !== true) {
        throw new Error(result.error || "削除に失敗しました。");
      }

      router.replace(backHref);
      router.refresh();
    } catch (error) {
      console.error("お手紙の削除に失敗しました:", error);
      setDeleteError(
        error instanceof Error
          ? error.message
          : "削除できませんでした。もう一度お試しください。"
      );
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  }

  const backHref =
    letter?.status === "resolved"
      ? "/admin/letters/resolved"
      : "/admin/letters/open";

  const hasOtherUnread = (unreadLetters ?? []).some(item =>
    item.letter_id !== letterId && item.letter_status === (letter?.status ?? "open")
  );

  async function navigateSafely(destination: "reload" | "list") {
    const guard = navigationGuard.current;
    if (guard.locked || sendingRef.current || deletingRef.current || guard.operations || imageState.busy || (letter?.status === "open" && draftReady && (!imageState.ready || imageState.hasPendingJobs))) {
      setNavigationError("処理が終わるまでお待ちください。");
      return;
    }
    guard.locked = true;
    setNavigating(true);
    setNavigationError("");
    try {
      if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
      await saveChain.current;
      if (blockedRef.current) throw new Error("SAVE_BLOCKED");
      if (letter?.status === "open" && (latestBody.current || draftRef.current) && latestBody.current !== draftRef.current?.body) {
        await saveDraft(latestBody.current);
      }
      if (destination === "reload") window.location.reload();
      else window.location.assign(backHref);
    } catch (error) {
      console.error(error);
      setNavigationError("下書きの保存を確認できませんでした。文章をコピーして保管してください。");
      guard.locked = false;
      setNavigating(false);
    }
  }

  if (loading || (!authorized && !errorMessage)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
        お手紙を準備しています...
      </main>
    );
  }

  if (!authorized) {
    return <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] px-4 text-sm text-[#956d7b]"><div className="text-center"><p role="alert">{errorMessage}</p><button type="button" onClick={() => window.location.reload()} className="mt-5 rounded-md border border-[#d4b7bf] px-5 py-2">再読み込み</button></div></main>;
  }

  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-8 text-[#755761] sm:py-14">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">
        <header className="flex items-center justify-between border-b border-[#eedfe2] px-6 py-5 sm:px-10">
          <button type="button" disabled={navigating || sending || deleting} onClick={() => void navigateSafely("reload")} className="text-lg font-medium tracking-wider transition hover:opacity-70 disabled:opacity-50">
            maidear
          </button>
          <button type="button" disabled={navigating || sending || deleting} onClick={() => void navigateSafely("list")} className="relative inline-flex items-center gap-1 text-sm text-[#956d7b] transition hover:opacity-70 disabled:opacity-50">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
            お手紙一覧へ
            {hasOtherUnread && <span role="img" aria-label="他に未読のお手紙あり" className="ml-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#d94c50]" />}
          </button>
        </header>
        <div className="px-6 pb-12 pt-10 sm:px-10">
          {navigationError && <p role="alert" className="mb-4 text-sm text-red-600">{navigationError}</p>}
          {readError && <p role="alert" className="mb-4 text-xs text-[#956d7b]">{readError}</p>}
          <div className="text-center">
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">
              My Dear, My Idea.
            </p>

            <h1 className="mt-6 text-2xl font-medium tracking-wide sm:text-3xl">
              お返事係の作業部屋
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
          ) : letter ? (
            <div className="mt-10 space-y-5">
              {letter.status === "resolved" && (
                <div className="rounded-lg border border-[#e8d8db] bg-[#f8f1f0] px-5 py-4 text-center">
                  <p className="text-sm text-[#956d7b]">
                    このお手紙はアルバムにしまわれています。
                  </p>
                  <p className="mt-2 text-xs text-[#a98b94]">
                    やり取りは終了しています。
                  </p>
                </div>
              )}

              <article className="rounded-xl border border-[#e8d8db] bg-[#f8f1f0] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#956d7b]">
                    {senderName}さんからのお手紙
                  </p>

                  <time className="text-xs text-[#a98b94]">
                    {formatDate(letter.created_at)}
                  </time>
                </div>

                <h2 className="mt-5 break-words text-lg font-medium leading-8">
                  {letter.title}
                </h2>

                <p className="mt-2 text-xs text-[#997783]">
                  カテゴリー：{letter.category}
                </p>

                <div className="my-5 h-px bg-[#e8d8db]" />

                <p className="whitespace-pre-wrap break-words text-sm leading-8">
                  {letter.body}
                </p>
                <LetterAttachmentViewer attachments={attachments.filter(a => a.message_id === null)} />
                {attachmentError && <p role="alert" className="mt-3 text-xs text-red-600">{attachmentError}</p>}
              </article>

              {messages.map((message) => {
                const isUser =
                  message.sender_id === letter.user_id;

                return (
                  <article
                    key={message.id}
                    className={
                      isUser
                        ? "rounded-xl border border-[#e8d8db] bg-[#f8f1f0] p-5 sm:p-6"
                        : "rounded-xl border border-[#e8d8db] bg-white p-5 sm:p-6"
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium text-[#956d7b]">
                        {isUser
                          ? `${senderName}さんからのお返事`
                          : "お返事係からのお返事"}
                      </p>

                      <time className="text-xs text-[#a98b94]">
                        {formatDate(message.created_at)}
                      </time>
                    </div>

                    <p className="mt-5 whitespace-pre-wrap break-words text-sm leading-8">
                      {message.body}
                    </p>
                    <LetterAttachmentViewer attachments={attachments.filter(a => a.message_id === message.id)} />
                  </article>
                );
              })}

              {letter.status === "open" && (
                <section className="rounded-xl border border-[#e8d8db] bg-white p-5 sm:p-6">
                  <h2 className="text-sm font-medium">
                    お返事を書く
                  </h2>

                  <form
                    onSubmit={handleSendReply}
                    className="mt-5 space-y-4"
                  >
                    <label
                      htmlFor="admin-reply-body"
                      className="block text-xs text-[#997783]"
                    >
                      お返事の内容
                    </label>

                    <textarea
                      id="admin-reply-body"
                      value={replyBody}
                      onChange={(event) => changeReply(event.target.value)}
                      maxLength={10000}
                      rows={6}
                      disabled={navigating || sending || !draftReady || draftBlocked || deleting}
                      placeholder="お返事をこちらに入力してください。"
                      className="w-full resize-y rounded-lg border border-[#e8d8db] bg-[#fffcfa] px-4 py-3 text-sm leading-7 text-[#755761] outline-none transition placeholder:text-[#b9a6ac] focus:border-[#cba7b2] disabled:opacity-60"
                    />

                    <LetterAttachmentEditor
                      letterId={letterId}
                      replyDraftId={replyDraftId}
                      mode="reply"
                      navigationGuard={navigationGuard}
                      disabled={navigating || !draftReady || draftBlocked || sending || deleting}
                      ensureDraft={ensureReplyDraft}
                      onStateChange={setImageState}
                    />
                    {draftStatus && <p role="status" className="text-xs text-[#997783]">{draftStatus}</p>}
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs text-[#a98b94]">
                        {replyBody.length.toLocaleString("ja-JP")}
                        /10,000文字
                      </p>

                      <button
                        type="submit"
                        disabled={navigating || sending || deleting || !replyBody.trim() || !draftReady || draftBlocked || !imageState.ready || imageState.busy || imageState.hasPendingJobs}
                        className="rounded-lg bg-[#ac7c8c] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#956a79] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {sending ? "送信中..." : "お返事を送信する"}
                      </button>
                    </div>

                    {sendError && (
                      <p
                        role="alert"
                        className="text-sm leading-7 text-red-600"
                      >
                        {sendError}
                      </p>
                    )}

                    {sendNotice && (
                      <p
                        role="status"
                        className="text-sm leading-7 text-[#956d7b]"
                      >
                        {sendNotice}
                      </p>
                    )}
                  </form>
                </section>
              )}

              <div className="flex justify-end border-t border-[#eedfe2] pt-5">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError("");
                    setShowDeleteConfirm(true);
                  }}
                  disabled={navigating || sending || imageState.busy || deleting}
                  className="rounded-md px-3 py-2 text-xs text-[#a98b94] transition hover:bg-[#f8f1f0] hover:text-[#956d7b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ac7c8c]"
                >
                  削除
                </button>
              </div>
            </div>
          ) : null}

          {showDeleteConfirm && letter && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#3d2d33]/45 px-4 py-8"
              role="presentation"
            >
              <section
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="delete-letter-title"
                aria-describedby="delete-letter-description"
                className="w-full max-w-sm rounded-2xl border border-[#e8d8db] bg-[#fffcfa] p-7 shadow-xl sm:p-8"
              >
                <h2 id="delete-letter-title" className="text-center text-lg font-medium">
                  このお手紙を削除しますか？
                </h2>
                <p
                  id="delete-letter-description"
                  className="mt-5 break-words text-center text-sm leading-7 text-[#997783]"
                >
                  「{letter.title}」と、お返事・添付画像などの関連データが削除されます。
                  <span className="mt-2 block font-medium text-[#956d7b]">
                    この操作は取り消せません。
                  </span>
                </p>

                {deleteError && (
                  <p role="alert" className="mt-4 text-sm leading-6 text-red-600">
                    {deleteError}
                  </p>
                )}

                <div className="mt-7 flex gap-3">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setShowDeleteConfirm(false)}
                    className="flex-1 rounded-lg border border-[#d4b7bf] bg-white px-3 py-3 text-sm transition hover:bg-[#f8f1f0] disabled:opacity-50"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleDelete()}
                    className="flex-1 rounded-lg bg-[#ac7c8c] px-3 py-3 text-sm font-medium text-white transition hover:bg-[#956a79] disabled:opacity-50"
                  >
                    {deleting ? "削除中..." : "削除する"}
                  </button>
                </div>
              </section>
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

export default function AdminLetterDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
          お手紙を準備しています...
        </main>
      }
    >
      <AdminLetterDetailRoute />
    </Suspense>
  );
}

function AdminLetterDetailRoute() {
  const params = useParams();
  return <AdminLetterDetailContent key={String(params.id)} />;
}
