
"use client";


import { Suspense, useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getUnreadEvents, markEventsRead, type UnreadEvent } from "@/lib/mai-dear-notifications";
import { useMaiDearUnreadLetters } from "@/lib/use-mai-dear-unread-letters";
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



// お手紙ごとの小さな物語（4〜9通目の添え文は仮案です）
const letterStories: Record<number, { heading: string; subtitle: string }> = {
  1: { heading: "１通目。", subtitle: "あなたの理想を聞かせてください。" },
  2: { heading: "お返事。", subtitle: "自由に綴ってください。" },
  3: { heading: "大切にしたいこと。", subtitle: "本音を聞かせて。" },
  4: { heading: "ちいさな発見。", subtitle: "あなたの気づきを、聞かせてください。" },
  5: { heading: "あなたらしさ。", subtitle: "あなたらしい答えを、一緒に探しましょう。" },
  6: { heading: "もしも、の話。", subtitle: "どんな可能性も、ここでは自由に。" },
  7: { heading: "新しい一歩。", subtitle: "その一歩を、一緒に考えられたら。" },
  8: { heading: "変わらない想い。", subtitle: "大切な気持ちを、これからも。" },
  9: { heading: "これからのこと。", subtitle: "あなたが思い描く未来を、聞かせて。" },
  10: { heading: "あなたの理想の、そばに。", subtitle: "これまでのお返事が、あなたの幸せにつながっていたら嬉しいです。" },
};

export default function LetterDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
          お手紙を開いています...
        </main>
      }
    >
      <LetterDetailRoute />
    </Suspense>
  );
}

function LetterDetailRoute() {
  const params = useParams<{id: string}>();
  return <LetterDetailContent key={params.id} />;
}

function LetterDetailContent() {

  const router = useRouter();
  const params = useParams<{ id: string }>();
  const letterId = params.id;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [letter, setLetter] = useState<Letter | null>(null);
  const [messages, setMessages] = useState<LetterMessage[]>([]);
  const [userId, setUserId] = useState("");
  const unreadLetters = useMaiDearUnreadLetters(userId || null);
  const hasOtherUnreadLetters = (unreadLetters ?? []).some(
    (item) => item.letter_id !== letterId
  );
  const [readCandidateIds, setReadCandidateIds] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<LetterAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [showAlbumConfirm, setShowAlbumConfirm] =
    useState(false);

const [savingAlbum, setSavingAlbum] = useState(false);
const [albumError, setAlbumError] = useState("");
const [showAlbumDraftWarning, setShowAlbumDraftWarning] =
  useState(false);
  const [replyBody, setReplyBody] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState("");
  const sendingReplyRef = useRef(false);
  const navigationGuard = useRef({ locked: false, operations: 0 });
  const [navigating, setNavigating] = useState(false);
  const [navigationError, setNavigationError] = useState("");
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



  useEffect(() => {
    let active = true;

    async function loadLetter() {
      setLoading(true);
      setLoadError("");
      setAttachments([]);
      setAttachmentError("");

      const { data: userData, error: userError } =
        await supabase.auth.getUser();

      if (!active) return;

      if (userError || !userData.user) {
        router.replace("/login");
        return;
      }

      const currentUserId = userData.user.id;
      setUserId(currentUserId);
      setReadCandidateIds([]);

      // Capture only events that existed before loading the conversation.
      let unreadEvents: UnreadEvent[] = [];
      try {
        unreadEvents = await getUnreadEvents(letterId);
      } catch (error) {
        console.error("未読情報の取得に失敗しました:", error);
      }
      if (!active) return;

      const { data: letterData, error: letterError } =
        await supabase
          .from("letters")
          .select(
            "id, user_id, title, category, body, status, created_at, resolved_at"
          )
          .eq("id", letterId)
          .eq("user_id", currentUserId)
          .maybeSingle();

      if (!active) return;

      if (letterError) {
        console.error(
          "お手紙の取得に失敗しました:",
          letterError
        );
        setLoadError(
          "お手紙を読み込めませんでした。もう一度お試しください。"
        );
        setLoading(false);
        return;
      }

      if (!letterData) {
        setLoadError("お手紙が見つかりませんでした。");
        setLoading(false);
        return;
      }

      setLetter(letterData as Letter);

      const { data: messageData, error: messageError } =
        await supabase
          .from("letter_messages")
          .select("id, sender_id, body, created_at")
          .eq("letter_id", letterId)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true });

      if (!active) return;

      if (messageError) {
        console.error(
          "お返事の取得に失敗しました:",
          messageError
        );
        setLoadError(
          "お返事を読み込めませんでした。もう一度お試しください。"
        );
      } else {
        setMessages(
          (messageData ?? []) as LetterMessage[]
        );
      }

      let attachmentsLoaded = false;
      try {
        const rows = await fetchLetterAttachments({ type: "sent", letterId });
        if (active) setAttachments(rows);
        attachmentsLoaded = true;
      } catch (error) {
        console.error("添付画像の取得に失敗しました:", error);
        if (active) setAttachmentError("添付画像を読み込めませんでした。ページを再読み込みしてください。");
      }
      if (letterData.status === "open" && !messageError) {
        const {data: draft, error: draftError} = await supabase.from("letter_reply_drafts")
          .select("id, body, updated_at").eq("letter_id", letterId).eq("user_id", currentUserId).maybeSingle();
        if (!active) return;
        if (draftError) {
          setReplyError("下書きを読み込めませんでした。再読み込みしてください。");
        } else {
          draftRef.current = draft ? {id: draft.id, updated: draft.updated_at, body: draft.body} : null;
          latestBody.current = draft?.body ?? "";
          setReplyBody(latestBody.current);
          setReplyDraftId(draft?.id ?? null);
          setDraftReady(true);
        }
      }
      if (active) {
        if (!messageError && attachmentsLoaded) {
          const loadedReplyIds = new Set(
            (messageData ?? []).filter((message) => message.sender_id !== currentUserId).map((message) => message.id)
          );
          setReadCandidateIds(unreadEvents.filter((event) =>
            event.event_type === "admin_reply" && event.message_id !== null && loadedReplyIds.has(event.message_id)
          ).map((event) => event.event_id));
        }
        setLoading(false);
      }
    }

    if (letterId) {
      loadLetter();
    }

    return () => {
      active = false;
    };
  }, [letterId, router]);

  // Mark only loaded replies, after the detail screen has rendered and is visible.
  useEffect(() => {
    if (loading || loadError || attachmentError || !letter || !userId || readCandidateIds.length === 0) return;
    let active = true;
    let requesting = false;
    let completed = false;
    async function markLoadedReplies() {
      if (!active || requesting || completed || document.visibilityState !== "visible") return;
      requesting = true;
      try {
        const { data, error } = await supabase.auth.getUser();
        if (error) throw error;
        if (!active || data.user?.id !== userId || document.visibilityState !== "visible") return;
        await markEventsRead(letterId, readCandidateIds);
        completed = true;
      } catch (error) {
        console.error("既読情報の保存に失敗しました:", error);
      } finally {
        requesting = false;
      }
    }
    void markLoadedReplies();
    const timer = window.setInterval(markLoadedReplies, 30000);
    document.addEventListener("visibilitychange", markLoadedReplies);
    window.addEventListener("online", markLoadedReplies);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", markLoadedReplies);
      window.removeEventListener("online", markLoadedReplies);
    };
  }, [loading, loadError, attachmentError, letter, userId, letterId, readCandidateIds]);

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
    latestBody.current = body;
    setReplyBody(body);
    setReplyError("");
    if (timerRef.current) clearTimeout(timerRef.current);
    setDraftStatus("未保存の変更があります");
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (!navigationGuard.current.locked && !sendingReplyRef.current) void saveDraft(body).catch(() => undefined);
    }, 800);
  }

  async function ensureReplyDraft() {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    const id = await saveDraft(latestBody.current);
    return {letterId, replyDraftId: id};
  }

  async function handleSendReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (navigationGuard.current.locked || !canReply || !draftReady || blockedRef.current || sendingReplyRef.current || !imageState.ready || imageState.busy || imageState.hasPendingJobs) return;
    const body = latestBody.current;
    if (!body.trim() || body.length > 3000) return;
    sendingReplyRef.current = true;
    setSendingReply(true);
    setReplyError("");
    try {
      const target = await ensureReplyDraft();
      const {error} = await supabase.rpc("publish_mai_dear_reply_checked", {
        p_reply_draft_id: target.replyDraftId,
        p_expected_body: body,
        p_expected_attachment_ids: imageState.attachmentIds,
      });
      if (error) throw error;
      window.location.reload();
    } catch (error) {
      console.error(error);
      blockedRef.current = true;
      setDraftBlocked(true);
      setReplyError("送信を確認できませんでした。文章をコピーしてから再読み込みし、送信履歴を確認してください。");
      sendingReplyRef.current = false;
      setSendingReply(false);
    }
  }

  const lastMessage = messages[messages.length - 1];
  const canReply = letter?.status === "open" &&
    !!lastMessage && lastMessage.sender_id !== userId;
  const nextStoryNumber = 2 + messages.filter((m) => m.sender_id === userId).length;
  const nextStory = letterStories[nextStoryNumber] ?? {
    heading: "あなたからのお手紙",
    subtitle: "あなたの言葉で、自由に綴ってください。",
  };

  async function navigateSafely(destination: "list" | "reload" = "list") {
    const guard = navigationGuard.current;
    if (guard.locked || sendingReplyRef.current || savingAlbum || guard.operations || (canReply && (!imageState.ready || imageState.busy || imageState.hasPendingJobs))) {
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
      if (canReply && (latestBody.current || draftRef.current) && latestBody.current !== draftRef.current?.body) {
        await saveDraft(latestBody.current);
      }
      if (destination === "reload") {
        window.location.reload();
      } else {
        window.location.assign("/mypage/letters");
      }
    } catch (error) {
      console.error(error);
      setNavigationError("下書きの保存を確認できませんでした。文章をコピーして保管してください。");
      guard.locked = false;
      setNavigating(false);
    }
  }
  async function handleSaveToAlbum() {
  if (navigationGuard.current.locked || !letter || letter.status !== "open" || savingAlbum || sendingReplyRef.current || imageState.busy || latestBody.current.trim() || imageState.count > 0) {
    return;
  }

  setSavingAlbum(true);
  setAlbumError("");

  try {
    const { error } = await supabase.rpc(
      "resolve_mai_dear_letter",
      {
        p_letter_id: letter.id,
      }
    );

    if (error) {
      throw error;
    }

    // 保存後、データベースから最新の状態を取得
    const { data: updatedLetter, error: fetchError } =
      await supabase
        .from("letters")
        .select(
          "id, user_id, title, category, body, status, created_at, resolved_at"
        )
        .eq("id", letter.id)
        .eq("user_id", userId)
        .single();

    if (fetchError || !updatedLetter) {
      throw fetchError ??
        new Error("更新後のお手紙を取得できませんでした。");
    }

    setLetter(updatedLetter as Letter);
    setShowAlbumConfirm(false);
  } catch (error) {
    console.error(
      "アルバムへの保存に失敗しました:",
      error
    );

    setAlbumError(
      "お手紙をアルバムにしまえませんでした。少し時間をおいて、もう一度お試しください。"
    );
  } finally {
    setSavingAlbum(false);
  }
}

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

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
        お手紙を開いています...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-8 text-[#755761] sm:py-14">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">
        <header className="flex items-center justify-between border-b border-[#eedfe2] px-6 py-5 sm:px-10">
          <button
            type="button"
            onClick={() => void navigateSafely("reload")}
            disabled={navigating}
            className="text-lg font-medium tracking-wider hover:opacity-70 disabled:opacity-50"
          >
            maidear
          </button>

          <Link
            href="/mypage/letters"
            onClick={(event) => { event.preventDefault(); void navigateSafely(); }}
            className="flex items-center gap-2 text-sm text-[#956d7b] transition hover:opacity-70"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
            お手紙一覧へ
            {hasOtherUnreadLetters && (
              <span
                role="img"
                aria-label="他に未読のお手紙があります"
                className="ml-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#d94c50]"
              />
            )}
          </Link>
        </header>
        {navigationError && <p role="alert" className="px-6 pt-4 text-sm text-red-600">{navigationError}</p>}

        <div className="px-6 pb-12 pt-10 sm:px-10">
          {loadError || !letter ? (
            <section className="py-12 text-center">
              <h1 className="text-lg font-medium">
                お手紙を開けませんでした
              </h1>

              <p
                role="alert"
                className="mt-5 text-sm leading-7 text-[#997783]"
              >
                {loadError ||
                  "お手紙が見つかりませんでした。"}
              </p>

              <Link
                href="/mypage/letters"
            onClick={(event) => { event.preventDefault(); void navigateSafely(); }}
                className="mt-8 inline-block rounded-md bg-[#ac7c8c] px-6 py-3 text-sm text-white transition hover:bg-[#956a79]"
              >
                お手紙一覧に戻る
              </Link>
            </section>
          ) : (
            <>
              <div className="text-center">
                <p className="text-xs tracking-[0.2em] text-[#b18b97]">
                  My Dear, My Idea.
                </p>

                <h1 className="mt-6 break-words text-2xl font-medium tracking-wide sm:text-3xl">
                  {letter.title}
                </h1>

                <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />

                <p className="mt-5 text-xs text-[#997783]">
                  {letter.category}
                </p>

                <span
                  className={`mt-5 inline-block rounded-full border px-4 py-1.5 text-xs ${
                    letter.status === "open"
                      ? "border-[#dec6ce] bg-[#f8f1f0] text-[#956d7b]"
                      : "border-[#ddd8d2] bg-[#f7f5f2] text-[#81766f]"
                  }`}
                >
                  {letter.status === "open"
                    ? "やり取り中"
                    : "お手紙のアルバム"}
                </span>
              </div>

              <div className="mt-10 space-y-6">
                {attachmentError && <p role="alert" className="text-sm text-red-600">{attachmentError}</p>}
                <article className="rounded-lg border border-[#e8d8db] bg-[#fffdfb] px-5 py-7 shadow-sm sm:px-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-[#956d7b]">
                        {letterStories[1].heading}
                      </p>
                      <p className="mt-2 text-xs leading-6 text-[#997783]">
                        {letterStories[1].subtitle}
                      </p>
                    </div>

                    <time className="text-xs text-[#a98b94]">
                      {formatDate(letter.created_at)}
                    </time>
                  </div>

                  <div className="mt-5 border-t border-[#f0e5e7] pt-5">
                    <p className="whitespace-pre-wrap break-words text-sm leading-8">
                      {letter.body}
                    </p>
                    <LetterAttachmentViewer attachments={attachments.filter((item) => item.message_id === null)} />
                  </div>
                </article>

                {messages.map((message, index) => {
                  const isMine = message.sender_id === userId;
                  // 最初の本文を1通目とし、このお手紙内の利用者の追加発言だけ数える。
                  const storyNumber = isMine
                    ? 2 + messages.slice(0, index).filter(
                        (previous) => previous.sender_id === userId
                      ).length
                    : null;
                  const story = storyNumber !== null
                    ? letterStories[storyNumber]
                    : null;

                  return (
                    <article
                      key={message.id}
                      className={`rounded-lg border px-5 py-7 shadow-sm sm:px-7 ${
                        isMine
                          ? "border-[#e8d8db] bg-[#fffdfb]"
                          : "border-[#e2d4d7] bg-[#f9f3f2]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-[#956d7b]">
                            {isMine
                              ? (story?.heading ?? "あなたからのお手紙")
                              : "郵便車がお届けしました。🚐"}
                          </p>
                          {isMine && story && (
                            <p className="mt-2 text-xs leading-6 text-[#997783]">
                              {story.subtitle}
                            </p>
                          )}
                        </div>

                        <time className="text-xs text-[#a98b94]">
                          {formatDate(message.created_at)}
                        </time>
                      </div>

                      <div className="mt-5 border-t border-[#f0e5e7] pt-5">
                        <p className="whitespace-pre-wrap break-words text-sm leading-8">
                          {message.body}
                        </p>
                        <LetterAttachmentViewer attachments={attachments.filter((item) => item.message_id === message.id)} />
                      </div>
                    </article>
                  );
                })}

                {letter.status === "open" && (
                  canReply ? (
                    <section className="rounded-lg border border-[#e8d8db] bg-[#fffdfb] px-5 py-7 shadow-sm sm:px-7">
                      <h2 className="text-sm font-medium text-[#956d7b]">
                        {nextStory.heading}
                      </h2>
                      <form onSubmit={handleSendReply} className="mt-4 space-y-4">
                        <label htmlFor="letter-reply" className="sr-only">
                          お手紙の本文
                        </label>
                        <textarea
                          id="letter-reply"
                          value={replyBody}
                          onChange={(event) => {
                            changeReply(event.target.value);
                          }}
                          rows={5}
                          maxLength={3000}
                          disabled={navigating || sendingReply || !draftReady || draftBlocked || savingAlbum}
                          placeholder={nextStory.subtitle}
                          className="w-full resize-y rounded-lg border border-[#e8d8db] bg-white px-4 py-4 text-sm leading-8 text-[#755761] outline-none transition placeholder:text-[#a98b94] focus:border-[#cba7b2] disabled:opacity-60"
                        />
                        <LetterAttachmentEditor
                          letterId={letterId}
                          replyDraftId={replyDraftId}
                          mode="reply"
                          navigationGuard={navigationGuard}
                          disabled={navigating || !draftReady || draftBlocked || sendingReply || savingAlbum}
                          ensureDraft={ensureReplyDraft}
                          onStateChange={setImageState}
                        />
                        {draftStatus && <p role="status" className="text-xs text-[#997783]">{draftStatus}</p>}
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-xs text-[#a98b94]">
                            {replyBody.length.toLocaleString("ja-JP")}/3,000文字
                          </p>
                          <button
                            type="submit"
                            disabled={navigating || sendingReply || !replyBody.trim() || !draftReady || draftBlocked || !imageState.ready || imageState.busy || imageState.hasPendingJobs || savingAlbum}
                            className="rounded-md bg-[#ac7c8c] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#956a79] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {sendingReply ? "送信中..." : "お手紙を送る"}
                          </button>
                        </div>
                        {replyError && <p role="alert" className="text-sm leading-7 text-red-600">{replyError}</p>}
                      </form>
                    </section>
                  ) : (
                    <div className="rounded-lg border border-dashed border-[#decbd0] bg-[#fbf7f6] px-5 py-9 text-center">
                      <p className="text-sm font-medium text-[#956d7b]">
                        あなたへのお返事を考えています。
                      </p>
                      <p className="mt-4 text-sm leading-7 text-[#997783]">
                        お手紙が届くまで、もうしばらくお待ちください。
                      </p>
                    </div>
                  )
                )}
              </div>

              {letter.status === "open" && (
                <section className="mt-10 border-t border-[#eedfe2] pt-9 text-center">
                  <p className="text-sm leading-7 text-[#997783]">
                    ご相談が解決しましたら、
                    <br />
                    お手紙をアルバムにしまうことができます。
                  </p>

                  <button
  type="button"
  disabled={navigating || sendingReply || imageState.busy || savingAlbum}
  onClick={() => {
    if (replyBody.trim() || imageState.count > 0) {
      setShowAlbumDraftWarning(true);
      return;
    }

    setShowAlbumDraftWarning(false);
    setShowAlbumConfirm(true);
  }}
  className="mt-6 rounded-md bg-[#ac7c8c] px-7 py-3 text-sm font-medium text-white transition hover:bg-[#956a79] disabled:cursor-not-allowed disabled:opacity-50"
>
  このお手紙をアルバムにしまう
</button>

{showAlbumDraftWarning &&
  (!!replyBody.trim() || imageState.count > 0) && (
    <p
      role="status"
      className="mt-4 text-xs leading-7 text-[#997783]"
    >
      未送信のお手紙が残っているため、
      <br />
      アルバムにしまうことができません。
      <br />
      下書きを送信するか、文章・添付画像を削除してください。
    </p>
)}
                </section>
              )}

              {letter.status === "resolved" &&
                letter.resolved_at && (
                  <p className="mt-8 text-center text-xs text-[#a98b94]">
                    {formatDate(letter.resolved_at)}にアルバムにしまいました。
                  </p>
                )}

              <div className="mt-10 text-center">
                <Link
                  href="/mypage/letters"
            onClick={(event) => { event.preventDefault(); void navigateSafely(); }}
                  className="inline-block rounded-md border border-[#d8bec6] bg-white px-7 py-3 text-sm text-[#956d7b] transition hover:bg-[#f8f1f0]"
                >
                  これまでのお手紙に戻る
                </Link>
              </div>
            </>
          )}
        </div>

        <footer className="border-t border-[#eedfe2] px-6 py-6 text-center text-xs text-[#a98b94]">
          © maidear
        </footer>
      </div>

      {showAlbumConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          role="presentation"
          
onMouseDown={(event) => {
  if (
    !savingAlbum &&
    event.target === event.currentTarget
  ) {
    setShowAlbumConfirm(false);
  }
}}

        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="album-confirm-title"
            className="w-full max-w-md rounded-2xl border border-[#e8d8db] bg-[#fffcfa] px-6 py-8 text-center shadow-xl sm:px-9"
          >
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">
              My Dear, My Idea.
            </p>

            <h2
              id="album-confirm-title"
              className="mt-5 text-lg font-medium leading-8 text-[#755761]"
            >
              お手紙をアルバムにしまいますか？
            </h2>

            <div className="mx-auto mt-5 h-px w-16 bg-[#d4b7bf]" />

            <p className="mt-6 text-sm leading-8 text-[#997783]">
              アルバムにしまうと、
              <br />
              このお手紙のやり取りは終了します。
            </p>

            <p className="mt-4 text-sm leading-7 text-[#997783]">
              いつでも読み返せますが、
              <br />
              やり取りを再開することはできません。
            </p>

{albumError && (
  <p
    role="alert"
    className="mt-5 text-sm leading-7 text-red-600"
  >
    {albumError}
  </p>
)}

            <div className="mt-8 grid grid-cols-2 gap-3">
              
<button
  type="button"
  onClick={() => setShowAlbumConfirm(false)}
  disabled={navigating || savingAlbum}
  className="rounded-md border border-[#d8bec6] bg-white px-3 py-3 text-sm text-[#956d7b] transition hover:bg-[#f8f1f0] disabled:cursor-not-allowed disabled:opacity-60"
>
  まだしまわない
</button>


              
<button
  type="button"
  onClick={handleSaveToAlbum}
  disabled={navigating || savingAlbum}
  className="rounded-md bg-[#ac7c8c] px-3 py-3 text-sm font-medium text-white transition hover:bg-[#956a79] disabled:cursor-not-allowed disabled:opacity-60"
>
  {savingAlbum ? "しまっています..." : "アルバムにしまう"}
</button>

            </div>
          </div>
        </div>
      )}
    </main>
  );
}

