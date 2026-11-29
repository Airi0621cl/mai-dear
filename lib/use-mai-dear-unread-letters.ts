"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  getUnreadLetters,
  type UnreadLetter,
} from "@/lib/mai-dear-notifications";

export function useMaiDearUnreadLetters(
  userId: string | null
) {
  const [result, setResult] = useState<{
    userId: string;
    letters: UnreadLetter[];
  } | null>(null);

  useEffect(() => {
    if (!userId) return;

    let active = true;
    let requesting = false;
    let sessionChanged = false;

    async function refresh() {
      if (
        !active ||
        sessionChanged ||
        requesting ||
        document.visibilityState !== "visible"
      ) {
        return;
      }

      requesting = true;

      try {
        const { data, error } =
          await supabase.auth.getUser();

        if (!active || sessionChanged) return;

        if (error) throw error;

        if (data.user?.id !== userId) {
          setResult(null);
          return;
        }

        const letters = await getUnreadLetters();

        if (active && !sessionChanged) {
          setResult({ userId, letters });
        }
      } catch (error) {
        if (active && !sessionChanged) {
          console.error(
            "未読のお手紙の取得に失敗しました:",
            error
          );
        }
      } finally {
        requesting = false;
      }
    }

    const { data: authListener } =
      supabase.auth.onAuthStateChange(
        (_event, session) => {
          if (session?.user.id !== userId) {
            sessionChanged = true;
            setResult(null);
          }
        }
      );

    function handleRefresh() {
      void refresh();
    }

    void refresh();

    const timer = window.setInterval(
      handleRefresh,
      30000
    );

    document.addEventListener(
      "visibilitychange",
      handleRefresh
    );

    window.addEventListener("focus", handleRefresh);
    window.addEventListener("online", handleRefresh);
    window.addEventListener("pageshow", handleRefresh);

    return () => {
      active = false;

      window.clearInterval(timer);

      authListener.subscription.unsubscribe();

      document.removeEventListener(
        "visibilitychange",
        handleRefresh
      );

      window.removeEventListener("focus", handleRefresh);
      window.removeEventListener("online", handleRefresh);
      window.removeEventListener("pageshow", handleRefresh);
    };
  }, [userId]);

  return userId && result?.userId === userId
    ? result.letters
    : null;
}