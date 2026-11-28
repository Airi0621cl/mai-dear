
"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";

import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENT_COUNT,
  validateAttachmentFile,
  fetchLetterAttachments,
  uploadLetterAttachment,
  deleteLetterAttachment,
  recoverLetterAttachments,
  createAttachmentSignedUrl,
  type LetterAttachment,
  type AttachmentScope,
} from "@/lib/letter-attachments";
import LetterAttachmentViewer from "@/components/LetterAttachmentViewer";

export type AttachmentEditorState = {
  count: number;
  busy: boolean;
  ready: boolean;
  hasPendingJobs: boolean;
  attachmentIds: string[];
};

type Props = {
  letterId: string | null;
  replyDraftId?: string | null;
  mode: "initial" | "reply";
  disabled?: boolean;
  navigationGuard?: { current: { locked: boolean; operations: number } };

  // 下書きがまだ存在しない場合は、
  // 親画面で作成・保存してからIDを返す。
  ensureDraft: () => Promise<{
    letterId: string;
    replyDraftId?: string | null;
  }>;

  onStateChange: (
    state: AttachmentEditorState
  ) => void;
};

type Preview = LetterAttachment & {
  signedUrl: string | null;
};

function getScope(
  letterId: string,
  mode: "initial" | "reply",
  replyDraftId?: string | null
): AttachmentScope {
  if (mode === "reply") {
    if (!replyDraftId) {
      throw new Error(
        "返信用の下書きがありません。"
      );
    }

    return {
      type: "reply-draft",
      letterId,
      replyDraftId,
    };
  }

  return {
    type: "initial-draft",
    letterId,
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "画像の処理中にエラーが発生しました。";
}

export default function LetterAttachmentEditor({
  letterId,
  replyDraftId,
  mode,
  disabled = false,
  navigationGuard,
  ensureDraft,
  onStateChange,
}: Props) {
  const inputRef =
    useRef<HTMLInputElement>(null);

  const operationRef = useRef(false);
  const mountedRef = useRef(false);
  const versionRef = useRef(0);

  const [attachments, setAttachments] =
    useState<Preview[]>([]);

  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const [hasPendingJobs, setHasPendingJobs] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [notice, setNotice] =
    useState<string | null>(null);

  const [progress, setProgress] =
    useState<string | null>(null);

  const [reloadCount, setReloadCount] =
    useState(0);

  const [removingId, setRemovingId] =
    useState<string | null>(null);

    const [previewId, setPreviewId] =
  useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      versionRef.current += 1;
    };
  }, []);

  // 親画面に現在の画像保存状態を通知する。

  useEffect(() => {
    onStateChange({
      count: attachments.length,
      busy,
      ready,
      hasPendingJobs,
      attachmentIds: attachments.map(
        (attachment) => attachment.id
      ),
    });
  }, [
    attachments,
    busy,
    ready,
    hasPendingJobs,
    onStateChange,
  ]);

  // 保存済み画像と未完了ジョブを取得する。

  const refreshAttachments = useCallback(
    async (
      targetLetterId: string,
      targetReplyDraftId?: string | null
    ) => {
      if (navigationGuard?.current.locked) return null;
      if (navigationGuard) navigationGuard.current.operations += 1;
      try {
      const version = ++versionRef.current;

      const recovery =
        await recoverLetterAttachments(
          targetLetterId
        );

      const scope = getScope(
        targetLetterId,
        mode,
        targetReplyDraftId
      );

      const rows =
        await fetchLetterAttachments(scope);

      const previews = await Promise.all(
        rows.map(async (attachment) => {
          try {
            const signedUrl =
              await createAttachmentSignedUrl(
                attachment.storage_path
              );

            return {
              ...attachment,
              signedUrl,
            };
          } catch {
            return {
              ...attachment,
              signedUrl: null,
            };
          }
        })
      );

      if (
        !mountedRef.current ||
        version !== versionRef.current
      ) {
        return null;
      }

      setAttachments(previews);

      setHasPendingJobs(
        recovery.pendingJobs.length > 0
      );

      setReady(true);

      return {
        rows,
        pending:
          recovery.pendingJobs.length > 0,
      };
      } finally {
        if (navigationGuard) navigationGuard.current.operations -= 1;
      }
    },
    [mode, navigationGuard]
  );

  // 初回表示・下書きの切り替え時に復元する。

  useEffect(() => {
    if (operationRef.current) return;

    let cancelled = false;

    async function initialize() {
      setReady(false);
      setError(null);

      if (
        !letterId ||
        (mode === "reply" && !replyDraftId)
      ) {
        setAttachments([]);
        setHasPendingJobs(false);
        setReady(true);
        return;
      }

      try {
        await refreshAttachments(
          letterId,
          replyDraftId
        );
      } catch (error) {
        if (!cancelled) {
          setError(errorMessage(error));
          setReady(false);
        }
      }
    }

    void initialize();

    return () => {
      cancelled = true;
      versionRef.current += 1;
    };
  }, [
    letterId,
    replyDraftId,
    mode,
    reloadCount,
    refreshAttachments,
  ]);

  // 未完了ジョブがある場合は、
  // 30秒ごとに最新状態を確認する。

  useEffect(() => {
    if (
      !letterId ||
      !hasPendingJobs ||
      busy
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      if (!operationRef.current) {
        setReloadCount(
          (count) => count + 1
        );
      }
    }, 30_000);

    return () => {
      window.clearInterval(timer);
    };
  }, [
    letterId,
    hasPendingJobs,
    busy,
  ]);

  // 署名付きURLを4分ごとに更新する。

  useEffect(() => {
    if (!letterId || busy) return;

    const timer = window.setInterval(() => {
      if (!operationRef.current) {
        setReloadCount(
          (count) => count + 1
        );
      }
    }, 240_000);

    return () => {
      window.clearInterval(timer);
    };
  }, [letterId, busy]);

  // 画像の追加

  async function handleFiles(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const files = Array.from(
      event.target.files ?? []
    );

    event.target.value = "";

    if (
      files.length === 0 ||
      disabled ||
      navigationGuard?.current.locked ||
      operationRef.current ||
      !ready ||
      hasPendingJobs
    ) {
      return;
    }

    setError(null);
    setNotice(null);

    if (
      attachments.length + files.length >
      MAX_ATTACHMENT_COUNT
    ) {
      setError(
        "画像は最大3枚まで添付できます。"
      );
      return;
    }

    for (const file of files) {
      const validationError =
        validateAttachmentFile(file);

      if (validationError) {
        setError(validationError);
        return;
      }
    }

    operationRef.current = true;
    if (navigationGuard) navigationGuard.current.operations += 1;
    setBusy(true);
    setReady(false);

    let target: {
      letterId: string;
      replyDraftId?: string | null;
    } | null = null;

    try {
      // 下書きを先に保存する。

      target = await ensureDraft();

      if (
        !target.letterId ||
        (
          mode === "reply" &&
          !target.replyDraftId
        )
      ) {
        throw new Error(
          "下書きを保存できませんでした。"
        );
      }

      const current =
        await refreshAttachments(
          target.letterId,
          target.replyDraftId
        );

      if (!current) {
        throw new Error(
          "画像の最新状態を確認できませんでした。"
        );
      }

      if (current.pending) {
        throw new Error(
          "処理中の画像があります。" +
          "少し待ってからお試しください。"
        );
      }

      if (
        current.rows.length + files.length >
        MAX_ATTACHMENT_COUNT
      ) {
        throw new Error(
          "画像は最大3枚まで添付できます。"
        );
      }

      // 1枚ずつアップロードする。

      for (
        let index = 0;
        index < files.length;
        index += 1
      ) {
        if (!mountedRef.current) break;

        setProgress(
          `${index + 1} / ${files.length}枚を保存中…`
        );

        await uploadLetterAttachment(
          target,
          files[index]
        );
      }

      if (!mountedRef.current) return;

      const latest =
        await refreshAttachments(
          target.letterId,
          target.replyDraftId
        );

      if (!latest || latest.pending) {
        throw new Error(
          "画像の保存状況を確認してください。"
        );
      }

      setNotice(
        "画像を下書きに保存しました。"
      );

    } catch (error) {
      if (!mountedRef.current) return;

      setError(errorMessage(error));

      // 通信失敗時は再アップロードせず、
      // DBに保存された最新状態を確認する。

      if (target) {
        try {
          await refreshAttachments(
            target.letterId,
            target.replyDraftId
          );
        } catch {
          setReady(false);
        }
      } else {
        setReady(false);
      }

    } finally {
      operationRef.current = false;
      if (navigationGuard) navigationGuard.current.operations -= 1;

      if (mountedRef.current) {
        setBusy(false);
        setProgress(null);
      }
    }
  }

  // 下書き画像の削除

  async function handleRemove(
    attachmentId: string
  ) {
    if (
      disabled ||
      navigationGuard?.current.locked ||
      operationRef.current ||
      !letterId ||
      !ready
    ) {
      return;
    }

    operationRef.current = true;
    if (navigationGuard) navigationGuard.current.operations += 1;

    setBusy(true);
    setReady(false);
    setRemovingId(attachmentId);
    setError(null);
    setNotice(null);

    try {
      await deleteLetterAttachment(
        attachmentId
      );

      const latest =
        await refreshAttachments(
          letterId,
          replyDraftId
        );

      if (
        !latest ||
        latest.rows.some(
          (row) => row.id === attachmentId
        )
      ) {
        throw new Error(
          "画像の削除結果を確認できませんでした。"
        );
      }

      setNotice("画像を削除しました。");

    } catch (error) {
      if (!mountedRef.current) return;

      setError(errorMessage(error));

      try {
        await refreshAttachments(
          letterId,
          replyDraftId
        );
      } catch {
        setReady(false);
      }

    } finally {
      operationRef.current = false;
      if (navigationGuard) navigationGuard.current.operations -= 1;

      if (mountedRef.current) {
        setBusy(false);
        setRemovingId(null);
      }
    }
  }

  const canAdd =
    !disabled &&
    !busy &&
    ready &&
    !hasPendingJobs &&
    attachments.length <
      MAX_ATTACHMENT_COUNT;

  return (
    <section className="mt-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-stone-700">
          画像の添付
        </p>

        <span className="text-xs text-stone-500">
          {attachments.length} / 3枚
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={ATTACHMENT_ACCEPT}
        multiple
        hidden
        disabled={!canAdd}
        onChange={handleFiles}
      />

      <div className="grid max-w-md grid-cols-3 gap-2 sm:gap-3">
        {attachments.map((attachment) => (
          <div
            key={attachment.id}
            className="relative aspect-square overflow-hidden rounded-lg border border-stone-200 bg-stone-50"
          >
            {attachment.signedUrl ? (
             
<button
  type="button"
  onClick={() => setPreviewId(attachment.id)}
  aria-label={`${attachment.file_name}を拡大する`}
  className="block h-full w-full cursor-zoom-in"
>
  {/* eslint-disable-next-line @next/next/no-img-element */}
  <img
    src={attachment.signedUrl}
    alt={attachment.file_name}
    draggable={false}
    referrerPolicy="no-referrer"
    className="h-full w-full object-cover"
    onError={() => {
      setAttachments((previous) =>
        previous.map((item) =>
          item.id === attachment.id
            ? {
                ...item,
                signedUrl: null,
              }
            : item
        )
      );
    }}
  />
</button>

            ) : (
              <div className="flex h-full items-center justify-center p-2 text-center text-xs text-stone-500">
                画像を表示できません
              </div>
            )}

            <button
              type="button"
              disabled={
                disabled || busy || !ready
              }
              onClick={() =>
                void handleRemove(
                  attachment.id
                )
              }
              aria-label={`${attachment.file_name}を削除`}
              className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-lg text-white disabled:opacity-40"
            >
              {removingId === attachment.id
                ? "…"
                : "×"}
            </button>
          </div>
        ))}

        {attachments.length <
          MAX_ATTACHMENT_COUNT && (
          <button
            type="button"
            disabled={!canAdd}
            onClick={() =>
              inputRef.current?.click()
            }
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-stone-300 bg-stone-50 text-stone-500 transition hover:bg-stone-100 disabled:opacity-40"
          >
            <span className="text-2xl">
              ＋
            </span>

            <span className="text-xs">
              画像を追加
            </span>
          </button>
        )}
      </div>

      <p className="text-xs leading-relaxed text-stone-500">
        最大3枚・1枚4MBまで
        <br />
        JPEG / PNG / WebP
      </p>

      <div aria-live="polite">
        {progress && (
          <p className="text-xs text-stone-600">
            {progress}
          </p>
        )}

        {!ready && !busy && !error && (
          <p className="text-xs text-stone-500">
            画像の状態を確認中…
          </p>
        )}

        {hasPendingJobs && (
          <p className="text-xs leading-relaxed text-amber-700">
            処理中の画像があります。
            自動で状態を確認しています。
          </p>
        )}

        {notice && !error && (
          <p className="text-xs text-stone-600">
            {notice}
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="text-xs leading-relaxed text-red-700"
          >
            {error}
          </p>
        )}
      </div>

      {(
        error ||
        hasPendingJobs ||
        attachments.some(
          (item) => !item.signedUrl
        )
      ) && (
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() =>
            setReloadCount(
              (count) => count + 1
            )
          }
          className="rounded-md border border-stone-300 px-3 py-1.5 text-xs text-stone-600 disabled:opacity-40"
        >
          画像の状態を再確認
        </button>
      )}
      {previewId && (
  <LetterAttachmentViewer
    attachments={attachments}
    previewOnly
    selectedAttachmentId={previewId}
    onPreviewClose={() => setPreviewId(null)}
  />
)}
    </section>
  );
}
