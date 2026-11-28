
import { supabase } from "@/lib/supabase";

// ========================================
// 画像添付の共通仕様
// ========================================

export const MAX_ATTACHMENT_COUNT = 3;

export const MAX_ATTACHMENT_SIZE =
  4 * 1024 * 1024;

export const ATTACHMENT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const ATTACHMENT_ACCEPT =
  ATTACHMENT_MIME_TYPES.join(",");

const BUCKET = "letter-attachments";

const SIGNED_URL_EXPIRES_IN = 300;

// ========================================
// 型定義
// ========================================

export type LetterAttachment = {
  id: string;
  letter_id: string;
  message_id: string | null;
  reply_draft_id: string | null;
  uploaded_by: string;
  storage_path: string;
  file_name: string;
  content_type: string;
  file_size: number;
  created_at: string;
};

export type LetterAttachmentWithUrl =
  LetterAttachment & {
    signedUrl: string | null;
  };

export type AttachmentScope =
  | {
      type: "initial-draft";
      letterId: string;
    }
  | {
      type: "reply-draft";
      letterId: string;
      replyDraftId: string;
    }
  | {
      type: "sent";
      letterId: string;
    };

export type AttachmentUploadTarget = {
  letterId: string;
  replyDraftId?: string | null;
};

export type AttachmentRecoveryResult = {
  recovered: boolean;
  cleanedCount: number;
  failedCount: number;
  pendingJobs: {
    job_id: string;
    job_status: string;
    expires_at: string | null;
  }[];
  message: string;
};

// ========================================
// ファイルの事前確認
// ========================================

export function validateAttachmentFile(
  file: File
): string | null {
  if (
    !ATTACHMENT_MIME_TYPES.some(
      (type) => type === file.type
    )
  ) {
    return (
      "JPEG・PNG・WebP形式の画像を" +
      "選択してください。"
    );
  }

  if (file.size <= 0) {
    return "空の画像は添付できません。";
  }

  if (file.size > MAX_ATTACHMENT_SIZE) {
    return "画像は1枚4MBまで添付できます。";
  }

  return null;
}

// ========================================
// ログイン情報の取得
// ========================================

async function getAccessToken(): Promise<string> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session?.access_token) {
    throw new Error(
      "ログイン情報を確認できませんでした。"
    );
  }

  return session.access_token;
}

// ========================================
// APIの応答確認
// ========================================

async function readApiResponse(
  response: Response
) {
  const data = await response
    .json()
    .catch(() => null);

  if (!response.ok || !data) {
    throw new Error(
      typeof data?.error === "string"
        ? data.error
        : "画像の処理結果を確認できませんでした。"
    );
  }

  return data;
}

// ========================================
// 保存済み画像の取得
// ========================================

export async function fetchLetterAttachments(
  scope: AttachmentScope
): Promise<LetterAttachment[]> {
  let query = supabase
    .from("letter_attachments")
    .select(
  "id,letter_id,message_id,reply_draft_id,uploaded_by,storage_path,file_name,content_type,file_size,created_at"
)
    .eq("letter_id", scope.letterId);

  if (scope.type === "initial-draft") {
    query = query
      .is("message_id", null)
      .is("reply_draft_id", null);
  }

  if (scope.type === "reply-draft") {
    query = query
      .eq(
        "reply_draft_id",
        scope.replyDraftId
      )
      .is("message_id", null);
  }

  if (scope.type === "sent") {
    query = query.is(
      "reply_draft_id",
      null
    );
  }

  const result: LetterAttachment[] = [];
  const pageSize = 100;

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query
      .order("created_at", {
        ascending: true,
      })
      .order("id", {
        ascending: true,
      })
      .range(
        offset,
        offset + pageSize - 1
      );

    if (error) throw error;

    const rows =
      (data ?? []) as LetterAttachment[];

    result.push(...rows);

    if (rows.length < pageSize) {
      break;
    }
  }

  return result;
}

// ========================================
// 非公開画像の閲覧URL
// ========================================

export async function createAttachmentSignedUrl(
  storagePath: string
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(
      storagePath,
      SIGNED_URL_EXPIRES_IN
    );

  if (error || !data?.signedUrl) {
    throw new Error(
      "画像の閲覧URLを取得できませんでした。"
    );
  }

  return data.signedUrl;
}

export async function addAttachmentSignedUrls(
  attachments: LetterAttachment[]
): Promise<LetterAttachmentWithUrl[]> {
  return Promise.all(
    attachments.map(async (attachment) => {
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
}

// ========================================
// 画像のアップロード
// ========================================

export async function uploadLetterAttachment(
  target: AttachmentUploadTarget,
  file: File
): Promise<string> {
  const validationError =
    validateAttachmentFile(file);

  if (validationError) {
    throw new Error(validationError);
  }

  const token = await getAccessToken();

  const formData = new FormData();

  formData.append(
    "letterId",
    target.letterId
  );

  if (target.replyDraftId) {
    formData.append(
      "replyDraftId",
      target.replyDraftId
    );
  }

  formData.append("file", file);

  const response = await fetch(
    "/api/letters/attachments/upload",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    }
  );

  const data = await readApiResponse(
    response
  );

  if (
    data.uploaded !== true ||
    typeof data.attachmentId !== "string"
  ) {
    throw new Error(
      "画像の保存結果を確認できませんでした。"
    );
  }

  return data.attachmentId;
}

// ========================================
// 下書き画像の削除
// ========================================

export async function deleteLetterAttachment(
  attachmentId: string
): Promise<void> {
  const token = await getAccessToken();

  const response = await fetch(
    "/api/letters/attachments/delete",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        attachmentId,
      }),
    }
  );

  const data = await readApiResponse(
    response
  );

  if (data.deleted !== true) {
    throw new Error(
      "画像の削除結果を確認できませんでした。"
    );
  }
}

// ========================================
// 期限切れアップロードの後片付け
// ========================================

export async function recoverLetterAttachments(
  letterId: string
): Promise<AttachmentRecoveryResult> {
  const token = await getAccessToken();

  const response = await fetch(
    "/api/letters/attachments/recover",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        letterId,
      }),
    }
  );

  const data = await readApiResponse(
    response
  );

  if (
    !Array.isArray(data.pendingJobs) ||
    typeof data.cleanedCount !== "number" ||
    typeof data.failedCount !== "number"
  ) {
    throw new Error(
      "画像の整理結果を確認できませんでした。"
    );
  }

  return data as AttachmentRecoveryResult;
}
