import { supabase } from "@/lib/supabase";
import { syncBadge } from "@/lib/mai-dear-badge";

export type NotificationEventType =
  | "letter_published"
  | "user_reply"
  | "admin_reply"
  | "letter_resolved";

export type UnreadLetter = {
  letter_id: string;
  letter_status: "open" | "resolved";
  unread_event_count: number;
};

export type UnreadSummary = {
  total_unread_letters: number;
  open_unread_letters: number;
  resolved_unread_letters: number;
};

export type UnreadEvent = {
  event_id: string;
  event_type: NotificationEventType;
  message_id: string | null;
  created_at: string;
};

// 未読のお手紙一覧を取得
export async function getUnreadLetters(): Promise<
  UnreadLetter[]
> {
  const { data, error } = await supabase.rpc(
    "get_mai_dear_unread_letters"
  );

  if (error) throw error;

  return (data ?? []) as UnreadLetter[];
}

// 未読のお手紙数を取得
export async function getUnreadSummary(): Promise<
  UnreadSummary
> {
  const { data, error } = await supabase
    .rpc("get_mai_dear_unread_summary")
    .single();

  if (error) throw error;

  if (!data) {
    throw new Error(
      "未読のお手紙数を取得できませんでした。"
    );
  }

  return data as UnreadSummary;
}

// 指定したお手紙の未読イベントを取得
export async function getUnreadEvents(
  letterId: string
): Promise<UnreadEvent[]> {
  const { data, error } = await supabase.rpc(
    "get_mai_dear_unread_events",
    {
      p_letter_id: letterId,
    }
  );

  if (error) throw error;

  return (data ?? []) as UnreadEvent[];
}

// 指定したイベントのみ既読にする
export async function markEventsRead(
  letterId: string,
  eventIds: string[]
): Promise<number> {
  const uniqueIds = [...new Set(eventIds)];

  if (uniqueIds.length === 0) {
    return 0;
  }

  const { data, error } = await supabase.rpc(
    "mark_mai_dear_events_read",
    {
      p_letter_id: letterId,
      p_event_ids: uniqueIds,
    }
  );

  if (error) throw error;

  void syncBadge();
  return Number(data);
}
