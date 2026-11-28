
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const BUCKET = "letter-attachments";
const LIST_PAGE_SIZE = 100;
const DELETE_BATCH_SIZE = 100;

function jsonError(message: string, status: number) {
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

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  try {
    // ① お手紙IDを取得
    const { id } = await context.params;

    if (!isUuid(id)) {
      return jsonError(
        "お手紙IDが正しくありません。",
        400
      );
    }

    // ② ログイン情報を取得
    const authorization =
      request.headers.get("authorization");

    const token = authorization?.startsWith("Bearer ")
      ? authorization.slice(7).trim()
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

    // ③ ログイン中の本人として接続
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

    // ④ 本人確認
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

    // ⑤ 後片付けを開始
    // SQL関数内で本人確認・状態確認・
    // アップロード中ジョブの確認を行う
    const { error: cleanupError } =
      await userSupabase.rpc(
        "begin_mai_dear_draft_cleanup",
        {
          p_letter_id: id,
        }
      );

    if (cleanupError) {
      console.error(
        "後片付け開始エラー:",
        cleanupError
      );

      return jsonError(
        "後片付けを開始できませんでした。画像のアップロード状況を確認してください。",
        409
      );
    }

    // ⑥ 削除対象のStorageフォルダ
    const folderPath = `${user.id}/${id}`;

    // ⑦ Storage内の画像をすべて取得
    // 削除前に全ページを取得することで、
    // offsetのずれによる取りこぼしを防ぐ
    const storagePaths: string[] = [];

    let offset = 0;

    while (true) {
      const {
        data: files,
        error: listError,
      } = await supabaseAdmin.storage
        .from(BUCKET)
        .list(folderPath, {
          limit: LIST_PAGE_SIZE,
          offset,
          sortBy: {
            column: "name",
            order: "asc",
          },
        });

      if (listError) {
        console.error(
          "添付画像一覧の取得に失敗:",
          listError
        );

        return jsonError(
          "添付画像を確認できませんでした。お手紙は削除されていません。",
          500
        );
      }

      const currentFiles = files ?? [];

      for (const file of currentFiles) {
        // フォルダではなく実ファイルだけを対象にする
        if (
          typeof file.id === "string" &&
          typeof file.name === "string" &&
          file.name.length > 0
        ) {
          storagePaths.push(
            `${folderPath}/${file.name}`
          );
        }
      }

      if (currentFiles.length < LIST_PAGE_SIZE) {
        break;
      }

      offset += LIST_PAGE_SIZE;
    }

    // ⑧ Storageから画像を削除
    if (storagePaths.length > 0) {
      for (
        let index = 0;
        index < storagePaths.length;
        index += DELETE_BATCH_SIZE
      ) {
        const batch = storagePaths.slice(
          index,
          index + DELETE_BATCH_SIZE
        );

        const {
          error: removeError,
        } = await supabaseAdmin.storage
          .from(BUCKET)
          .remove(batch);

        if (removeError) {
          console.error(
            "添付画像の削除に失敗:",
            removeError
          );

          return jsonError(
            "添付画像を削除できませんでした。お手紙のデータは残しています。再度お試しください。",
            500
          );
        }
      }
    }

    // ⑨ 画像が削除できた後にお手紙を削除
    // 関連する画像情報・アップロードジョブ・
    // 返信・その他のCASCADE対象データも削除される
    const {
      data: deletedLetters,
      error: deleteError,
    } = await supabaseAdmin
      .from("letters")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("status", "cleaning")
      .select("id");

    if (deleteError) {
      console.error(
        "お手紙の削除に失敗:",
        deleteError
      );

      return jsonError(
        "画像は整理できましたが、お手紙の削除に失敗しました。もう一度お試しください。",
        500
      );
    }

    if (!deletedLetters?.length) {
      return jsonError(
        "削除対象のお手紙が見つからないか、状態が変更されています。",
        404
      );
    }

    // ⑩ 完了
    return NextResponse.json({
      cleaned: true,
      letterId: id,
      deletedAttachmentFiles: storagePaths.length,
    });

  } catch (error) {
    console.error(
      "お手紙の後片付けAPIエラー:",
      error
    );

    return jsonError(
      "後片付け中にエラーが発生しました。もう一度お試しください。",
      500
    );
  }
}
