
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase-admin";


export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "ログイン情報がありません。" },
        { status: 401 }
      );
    }

    const accessToken = authorization.slice(7).trim();

    if (!accessToken) {
      return NextResponse.json(
        { error: "ログイン情報がありません。" },
        { status: 401 }
      );
    }

    // Supabase Authに問い合わせて本人確認する
   const { data: userData, error: userError } =
  await createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  ).auth.getUser(accessToken);
console.error("認証確認エラー:", {
  message: userError?.message,
  status: userError?.status,
  code: userError?.code,
});
    if (userError || !userData.user) {
      return NextResponse.json(
        { error: "ログイン情報を確認できませんでした。" },
        { status: 401 }
      );
    }

    // 本人の認証情報を使って管理者権限を確認する
    const userSupabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        global: {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const { data: isAdmin, error: adminError } =
      await userSupabase.rpc("is_mai_dear_admin");

    if (adminError) {
      console.error("管理者権限の確認に失敗:", adminError);

      return NextResponse.json(
        { error: "管理者権限を確認できませんでした。" },
        { status: 500 }
      );
    }

    if (isAdmin !== true) {
      return NextResponse.json(
        { error: "この操作を行う権限がありません。" },
        { status: 403 }
      );
    }

    return NextResponse.json({
      authorized: true,
    });
  } catch (error) {
    console.error("管理者認証APIエラー:", error);

    return NextResponse.json(
      { error: "認証処理に失敗しました。" },
      { status: 500 }
    );
  }
}
