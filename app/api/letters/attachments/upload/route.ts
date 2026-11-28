
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/lib/supabase-admin";

export const maxDuration = 60;

const BUCKET = "letter-attachments";
const MAX_IMAGE_SIZE = 4 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

function jsonError(
  message: string,
  status: number
) {
  return NextResponse.json(
    { error: message },
    { status }
  );
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

function hasValidImageSignature(
  bytes: Uint8Array,
  contentType: string
): boolean {
  if (contentType === "image/jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }

  if (contentType === "image/png") {
    const signature = [
      0x89, 0x50, 0x4e, 0x47,
      0x0d, 0x0a, 0x1a, 0x0a,
    ];

    return (
      bytes.length >= signature.length &&
      signature.every(
        (value, index) => bytes[index] === value
      )
    );
  }

  if (contentType === "image/webp") {
    return (
      bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) ===
        "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) ===
        "WEBP"
    );
  }

  return false;
}

export async function POST(request: NextRequest) {
  let uploadJobId: string | null = null;

  try {
    // ① ログイン情報を取得

    const authorization =
      request.headers.get("authorization");

    const token = authorization?.startsWith("Bearer ")
      ? authorization.slice(7)
      : null;

    if (!token) {
      return jsonError(
        "ログインが必要です。",
        401
      );
    }

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const supabaseKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      throw new Error(
        "Supabaseの接続情報がありません。"
      );
    }

    // ② ログイン中の利用者として接続

    const userSupabase = createClient(
      supabaseUrl,
      supabaseKey,
      {
        global: {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // ③ 本人確認

    const {
      data: { user },
      error: authError,
    } = await userSupabase.auth.getUser(token);

    if (authError || !user) {
      return jsonError(
        "ログインを確認できませんでした。",
        401
      );
    }

    // ④ 画像とお手紙ID・返信下書きIDを取得

    let formData: FormData;

    try {
      formData = await request.formData();
    } catch {
      return jsonError(
        "画像の送信内容を読み取れませんでした。",
        400
      );
    }

    const letterIdValue =
      formData.get("letterId");

    const replyDraftIdValue =
      formData.get("replyDraftId");

    const fileValue =
      formData.get("file");

    if (
      typeof letterIdValue !== "string" ||
      !isUuid(letterIdValue)
    ) {
      return jsonError(
        "お手紙IDが正しくありません。",
        400
      );
    }

    let replyDraftId: string | null = null;

    if (
      replyDraftIdValue !== null &&
      replyDraftIdValue !== ""
    ) {
      if (
        typeof replyDraftIdValue !== "string" ||
        !isUuid(replyDraftIdValue)
      ) {
        return jsonError(
          "返信の下書きIDが正しくありません。",
          400
        );
      }

      replyDraftId = replyDraftIdValue;
    }

    if (
      !(fileValue instanceof File) ||
      formData.getAll("file").length !== 1
    ) {
      return jsonError(
        "画像を1枚選択してください。",
        400
      );
    }

    // ⑤ 画像の形式と容量を確認

    if (
      !ALLOWED_IMAGE_TYPES.includes(
        fileValue.type
      )
    ) {
      return jsonError(
        "JPEG・PNG・WebP形式の画像を選択してください。",
        400
      );
    }

    if (
      fileValue.size <= 0 ||
      fileValue.size > MAX_IMAGE_SIZE
    ) {
      return jsonError(
        "画像は1枚4MB以下にしてください。",
        400
      );
    }

    // ⑥ ファイル形式を簡易検証

    const arrayBuffer =
      await fileValue.arrayBuffer();

    const bytes =
      new Uint8Array(arrayBuffer);

    if (
      !hasValidImageSignature(
        bytes,
        fileValue.type
      )
    ) {
      return jsonError(
        "画像ファイルの形式を確認できませんでした。",
        400
      );
    }

    // ⑦ 保存先を作成
    // 管理者の場合もアップロードした本人のIDを使用

    const extension =
      fileValue.type === "image/jpeg"
        ? "jpg"
        : fileValue.type === "image/png"
          ? "png"
          : "webp";

    const storagePath =
      `${user.id}/${letterIdValue}/` +
      `${crypto.randomUUID()}.${extension}`;

    // ⑧ アップロード開始を記録
    //
    // Supabase側のRPCで以下を確認する。
    // ・本人または管理者であること
    // ・お手紙のステータス
    // ・返信用下書きの所有者
    // ・返信可能な状態であること
    // ・画像が最大3枚以内であること

    const {
      data: newJobId,
      error: beginError,
    } = await userSupabase.rpc(
      "begin_mai_dear_attachment_upload",
      {
        p_letter_id: letterIdValue,
        p_storage_path: storagePath,
        p_reply_draft_id: replyDraftId,
      }
    );

    if (beginError) {
      console.error(
        "アップロード開始エラー:",
        beginError
      );

      if (beginError.code === "P0001") {
        return jsonError(
          "画像を追加できません。添付枚数やお手紙の状態をご確認ください。",
          409
        );
      }

      throw beginError;
    }

    if (
      typeof newJobId !== "string" ||
      !isUuid(newJobId)
    ) {
      throw new Error(
        "アップロード開始記録を取得できませんでした。"
      );
    }

    uploadJobId = newJobId;

    // ⑨ アップロード開始直前の状態確認

    const {
      data: jobStatus,
      error: statusError,
    } = await userSupabase.rpc(
      "get_mai_dear_attachment_upload_job_status",
      {
        p_job_id: uploadJobId,
      }
    );

    if (statusError) {
      throw statusError;
    }

    if (jobStatus !== "uploading") {
      throw new Error(
        "アップロードを開始できない状態です。"
      );
    }

    // ⑩ アップロード期限を確認

    const {
      data: expiresAt,
      error: expiryError,
    } = await userSupabase.rpc(
      "get_mai_dear_upload_job_expiry",
      {
        p_job_id: uploadJobId,
      }
    );

    if (expiryError) {
      throw expiryError;
    }

    if (
      typeof expiresAt !== "string" ||
      !Number.isFinite(Date.parse(expiresAt))
    ) {
      throw new Error(
        "アップロードの有効期限を確認できませんでした。"
      );
    }

    const expiryTime = Date.parse(expiresAt);

    // 処理時間に余裕がない場合は
    // 新たなStorageへの書き込みを開始しない

    if (expiryTime - Date.now() <= 60_000) {
      return NextResponse.json(
        {
          error:
            "アップロードの有効期限が近づいています。",
          uploadJobId,
          requiresRecovery: true,
        },
        { status: 409 }
      );
    }

    // ⑪ Storageに画像を保存

    const { error: uploadError } =
      await supabaseAdmin.storage
        .from(BUCKET)
        .upload(storagePath, arrayBuffer, {
          contentType: fileValue.type,
          upsert: false,
        });

    if (uploadError) {
      throw uploadError;
    }

    // ⑫ Storage保存後にも期限を確認
    // 期限切れの場合は正式登録しない

    if (Date.now() >= expiryTime) {
      return NextResponse.json(
        {
          error:
            "アップロードの有効期限が切れました。",
          uploadJobId,
          requiresRecovery: true,
        },
        { status: 409 }
      );
    }

    // ⑬ 画像情報の登録と完了記録
    // Supabase側でも期限・権限・容量等を再確認

    const {
      data: attachmentId,
      error: completeError,
    } = await userSupabase.rpc(
      "complete_mai_dear_attachment_upload",
      {
        p_job_id: uploadJobId,
        p_file_name:
          fileValue.name.trim().slice(0, 255) ||
          `image.${extension}`,
        p_content_type: fileValue.type,
        p_file_size: fileValue.size,
      }
    );

    if (completeError) {
      throw completeError;
    }

    if (
      typeof attachmentId !== "string" ||
      !isUuid(attachmentId)
    ) {
      throw new Error(
        "画像の登録結果を確認できませんでした。"
      );
    }

    // ⑭ 成功を返す

    return NextResponse.json({
      uploaded: true,
      attachmentId,
      uploadJobId,
    });

  } catch (error) {
    console.error(
      "画像アップロードエラー:",
      error
    );

    // 通信エラーの場合、DBへの登録が
    // 既に完了している可能性がある。
    //
    // ここではStorageの画像を自動削除しない。
    // 後続の復旧処理で安全に確認・整理する。

    return NextResponse.json(
      {
        error:
          "画像の保存結果を確認できませんでした。再試行する前に状態を確認してください。",
        uploadJobId,
        requiresRecovery: true,
      },
      { status: 500 }
    );
  }
}
