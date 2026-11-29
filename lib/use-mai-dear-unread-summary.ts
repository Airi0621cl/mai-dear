"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  getUnreadSummary,
  type UnreadSummary,
} from "@/lib/mai-dear-notifications";

export function useMaiDearUnreadSummary(
  userId: string | null
) {
  const [result, setResult] = useState<{
    userId: string;
    summary: UnreadSummary;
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

        const summary = await getUnreadSummary();

        if (active && !sessionChanged) {
          setResult({ userId, summary });
        }
      } catch (error) {
        if (active && !sessionChanged) {
          console.error(
            "未読情報の取得に失敗しました:",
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

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }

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
      handleVisibilityChange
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
        handleVisibilityChange
      );

      window.removeEventListener("focus", handleRefresh);
      window.removeEventListener("online", handleRefresh);
      window.removeEventListener("pageshow", handleRefresh);
    };
  }, [userId]);

  return userId && result?.userId === userId
    ? result.summary
    : null;
}