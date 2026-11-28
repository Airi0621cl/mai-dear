
"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  createAttachmentSignedUrl,
  type LetterAttachment,
} from "@/lib/letter-attachments";

type Props = {
  attachments: LetterAttachment[];
  previewOnly?: boolean;
  selectedAttachmentId?: string | null;
  onPreviewClose?: () => void;
};

type ImageState = {
  path: string;
  url: string | null;
  loading: boolean;
  failed: boolean;
};

function AttachmentImage({
  attachment,
  expanded = false,
}: {
  attachment: LetterAttachment;
  expanded?: boolean;
}) {
  const path = attachment.storage_path;

  const [image, setImage] = useState<ImageState>({
    path,
    url: null,
    loading: true,
    failed: false,
  });

  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let requestVersion = 0;

    async function loadImage() {
      const version = ++requestVersion;

      try {
        const url =
          await createAttachmentSignedUrl(path);

        if (
          cancelled ||
          version !== requestVersion
        ) {
          return;
        }

        setImage({
          path,
          url,
          loading: false,
          failed: false,
        });
      } catch {
        if (
          cancelled ||
          version !== requestVersion
        ) {
          return;
        }

        setImage({
          path,
          url: null,
          loading: false,
          failed: true,
        });
      }
    }

    void loadImage();

    // URLの有効期限は5分。
    // 4分ごとに新しいURLを取得する。
    const timer = window.setInterval(
      () => void loadImage(),
      240_000
    );

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [path, retryCount]);

  const current =
    image.path === path
      ? image
      : null;

  if (!current || current.loading) {
    return (
      <div className="flex min-h-24 items-center justify-center p-3 text-xs text-stone-500">
        読み込み中…
      </div>
    );
  }

  if (current.failed || !current.url) {
    return (
      <div className="flex min-h-24 flex-col items-center justify-center gap-2 p-3">
        <p className="text-xs text-stone-500">
          画像を表示できませんでした。
        </p>

        <button
          type="button"
          className="rounded-md border border-stone-300 bg-white px-3 py-1 text-xs text-stone-600"
          onClick={(event) => {
            event.stopPropagation();

            setImage({
              path,
              url: null,
              loading: true,
              failed: false,
            });

            setRetryCount(
              (count) => count + 1
            );
          }}
        >
          再読み込み
        </button>
      </div>
    );
  }

  return (
    // 署名付きURLを直接使用するため、
    // Next.jsの画像最適化は利用しない。
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={current.url}
      alt={attachment.file_name}
      draggable={false}
      referrerPolicy="no-referrer"
      className={
        expanded
          ? "max-h-[75dvh] max-w-full object-contain"
          : "h-full w-full object-cover"
      }
      onError={() => {
        setImage((previous) => {
          if (
            previous.path !== path ||
            previous.url !== current.url
          ) {
            return previous;
          }

          return {
            ...previous,
            url: null,
            failed: true,
          };
        });
      }}
    />
  );
}

export default function LetterAttachmentViewer({
  attachments,
  previewOnly = false,
  selectedAttachmentId = null,
  onPreviewClose,
}: Props) {
  const [
    selectedId,
    setSelectedId,
  ] = useState<string | null>(null);

  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const selectedAttachment =
    attachments.find(
      (attachment) =>
        attachment.id === (
  previewOnly ? selectedAttachmentId : selectedId
)
    ) ?? null;

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (selectedAttachment) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [selectedAttachment]);

  function closeViewer() {
  setSelectedId(null);
  onPreviewClose?.();

  if (dialogRef.current?.open) {
    dialogRef.current.close();
  }
}

  if (attachments.length === 0) {
    return null;
  }

  return (
    <div className="mt-4">
        {!previewOnly && (
      <div className="grid max-w-md grid-cols-3 gap-2 sm:gap-3">
        {attachments.map((attachment) => (
          <div
            key={attachment.id}
            className="overflow-hidden rounded-lg border border-stone-200 bg-stone-50"
          >

            <button
  type="button"
  onClick={() => setSelectedId(attachment.id)}
  aria-label={`${attachment.file_name}を拡大する`}
  className="block aspect-square w-full cursor-zoom-in overflow-hidden"
>
  <AttachmentImage
    attachment={attachment}
  />
</button>
          </div>
        ))}
      </div>
)}
      <dialog
        ref={dialogRef}
        aria-label="添付画像の拡大表示"
        className="fixed inset-0 m-auto max-h-[95dvh] w-[95vw] max-w-5xl overflow-auto rounded-xl border-0 bg-transparent p-0 backdrop:bg-black/80"
        onCancel={(event) => {
          event.preventDefault();
          closeViewer();
        }}
        onClose={() => {
  setSelectedId(null);
  onPreviewClose?.();
}}
        onClick={(event) => {
          if (
            event.target ===
            event.currentTarget
          ) {
            closeViewer();
          }
        }}
      >
        {selectedAttachment && (
          <div className="flex flex-col items-center gap-3 rounded-xl bg-stone-900 p-3 sm:p-5">
            <div className="flex w-full justify-end">
              <button
                type="button"
                onClick={closeViewer}
                autoFocus
                aria-label="画像を閉じる"
                className="rounded-full bg-white/15 px-4 py-2 text-sm text-white hover:bg-white/25"
              >
                閉じる ×
              </button>
            </div>

            <div className="flex w-full items-center justify-center">
              <AttachmentImage
                key={selectedAttachment.id}
                attachment={selectedAttachment}
                expanded
              />
            </div>

            <p className="max-w-full break-all text-center text-xs text-white/70">
              {selectedAttachment.file_name}
            </p>
          </div>
        )}
      </dialog>
    </div>
  );
}
