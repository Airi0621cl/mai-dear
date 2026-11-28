"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import NotificationSettings from "@/components/NotificationSettings";

type LetterCategory = {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  description: string | null;
};

type Operation = "add" | "rename" | "reorder" | "toggle" | "description";

export default function AdminSettingsPage() {
  const router = useRouter();
  const operationLock = useRef(false);

  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [categories, setCategories] = useState<LetterCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [categoryNotice, setCategoryNotice] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [editingDescriptionId, setEditingDescriptionId] = useState<string | null>(null);
  const [editingDescription, setEditingDescription] = useState("");
  const [categorySectionOpen, setCategorySectionOpen] = useState(false);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [operatingCategoryId, setOperatingCategoryId] = useState<string | null>(null);

  const busy = operation !== null;
  const controlsDisabled = busy || categoriesLoading || Boolean(categoriesError);

  useEffect(() => {
    let active = true;

    async function checkAdmin() {
      try {
        const { data: userData, error: userError } =
          await supabase.auth.getUser();
        if (!active) return;

        if (userError || !userData.user) {
          router.replace("/login");
          return;
        }

        const { data: isAdmin, error: adminError } =
          await supabase.rpc("is_mai_dear_admin");
        if (!active) return;
        if (adminError) throw adminError;

        if (isAdmin !== true) {
          router.replace("/mypage");
          return;
        }

        setAuthorized(true);

        const { data, error } = await supabase
          .from("letter_categories")
          .select("id, name, sort_order, is_active, description")
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true });

        if (!active) return;
        if (error) {
          console.error("カテゴリーの取得に失敗しました:", error);
          setCategoriesError("カテゴリーを読み込めませんでした。再読み込みしてください。");
        } else {
          setCategories(data ?? []);
          setCategoriesError("");
        }
      } catch (error) {
        console.error("管理者認証・初期読み込みに失敗しました:", error);
        if (active) {
          setErrorMessage("ページを読み込めませんでした。再読み込みしてください。");
        }
      } finally {
        if (active) {
          setCategoriesLoading(false);
          setLoading(false);
        }
      }
    }

    void checkAdmin();
    return () => {
      active = false;
    };
  }, [router]);

  async function reloadCategories() {
    const { data, error } = await supabase
      .from("letter_categories")
      .select("id, name, sort_order, is_active, description")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (error) throw error;
    setCategories(data ?? []);
    setCategoriesError("");
  }

  // useRefで連打・同時操作を同期的に防ぐ
  function beginOperation(nextOperation: Operation, categoryId: string | null = null) {
    if (operationLock.current || categoriesLoading || categoriesError) return false;
    operationLock.current = true;
    setOperation(nextOperation);
    setOperatingCategoryId(categoryId);
    setCategoryNotice("お仕立て中…");
    return true;
  }

  function endOperation() {
    operationLock.current = false;
    setOperation(null);
    setOperatingCategoryId(null);
  }

  async function finishSuccessfulOperation() {
    try {
      await reloadCategories();
      setCategoryNotice("お仕立てできました！");
    } catch (error) {
      console.error("保存後のカテゴリー再取得に失敗しました:", error);
      setCategoriesError("保存後の一覧を読み込めませんでした。再読み込みしてください。");
      setCategoryNotice("保存は完了しましたが、一覧の更新に失敗しました。ページを再読み込みしてください。");
    }
  }

  async function handleAddCategory() {
    if (operationLock.current || controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null) return;
    const name = newCategoryName.trim();

    if (name.length < 1 || name.length > 50) {
      setCategoryNotice("カテゴリー名は1〜50文字で入力してください。");
      return;
    }
    if (categories.some((item) => item.name === name)) {
      setCategoryNotice("同じ名前のカテゴリーがすでにあります。");
      return;
    }
    if (!beginOperation("add")) return;

    try {
      const nextSortOrder = Math.max(0, ...categories.map((item) => item.sort_order)) + 1;
      const { error } = await supabase.from("letter_categories").insert({
        name,
        sort_order: nextSortOrder,
        is_active: true,
      });
      if (error) throw error;
      setNewCategoryName("");
      await finishSuccessfulOperation();
    } catch (error) {
      console.error("カテゴリーの追加に失敗しました:", error);
      setCategoryNotice("カテゴリーを追加できませんでした。もう一度お試しください。");
    } finally {
      endOperation();
    }
  }

  function startEditingCategory(category: LetterCategory) {
    if (operationLock.current || controlsDisabled || editingDescriptionId !== null || editingCategoryId !== null) return;
    setEditingCategoryId(category.id);
    setEditingCategoryName(category.name);
    setCategoryNotice("");
  }

  function cancelEditingCategory() {
    if (operationLock.current) return;
    setEditingCategoryId(null);
    setEditingCategoryName("");
  }

  async function handleRenameCategory() {
    if (!editingCategoryId || operationLock.current || controlsDisabled || editingDescriptionId !== null) return;
    const categoryId = editingCategoryId;
    const name = editingCategoryName.trim();

    if (name.length < 1 || name.length > 50) {
      setCategoryNotice("カテゴリー名は1〜50文字で入力してください。");
      return;
    }
    if (categories.some((item) => item.id !== categoryId && item.name === name)) {
      setCategoryNotice("同じ名前のカテゴリーがすでにあります。");
      return;
    }
    const currentCategory = categories.find((item) => item.id === categoryId);
    if (!currentCategory) return;
    if (currentCategory.name === name) {
      cancelEditingCategory();
      return;
    }
    if (!beginOperation("rename", categoryId)) return;

    try {
      const { error } = await supabase.rpc("rename_mai_dear_category", {
        p_category_id: categoryId,
        p_new_name: name,
      });
      if (error) throw error;
      setEditingCategoryId(null);
      setEditingCategoryName("");
      await finishSuccessfulOperation();
    } catch (error) {
      console.error("カテゴリー名の変更に失敗しました:", error);
      setCategoryNotice("カテゴリー名を変更できませんでした。もう一度お試しください。");
    } finally {
      endOperation();
    }
  }

  async function handleMoveCategory(categoryId: string, direction: "up" | "down") {
    if (operationLock.current || controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null) return;
    const currentIndex = categories.findIndex((item) => item.id === categoryId);
    const targetIndex = currentIndex + (direction === "up" ? -1 : 1);
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= categories.length) return;

    const reordered = [...categories];
    [reordered[currentIndex], reordered[targetIndex]] = [
      reordered[targetIndex],
      reordered[currentIndex],
    ];
    if (!beginOperation("reorder", categoryId)) return;

    try {
      const { error } = await supabase.rpc("reorder_mai_dear_categories", {
        p_category_ids: reordered.map((item) => item.id),
      });
      if (error) throw error;
      await finishSuccessfulOperation();
    } catch (error) {
      console.error("カテゴリーの並び替えに失敗しました:", error);
      setCategoryNotice("並び順を保存できませんでした。もう一度お試しください。");
    } finally {
      endOperation();
    }
  }

  async function handleToggleCategory(category: LetterCategory) {
    if (operationLock.current || controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null) return;
    if (!beginOperation("toggle", category.id)) return;

    try {
      const { data, error } = await supabase
        .from("letter_categories")
        .update({
          is_active: !category.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq("id", category.id)
        .eq("is_active", category.is_active)
        .select("id, is_active")
        .single();
      if (error) throw error;
      if (!data) throw new Error("更新対象のカテゴリーが見つかりません。");
      await finishSuccessfulOperation();
    } catch (error) {
      console.error("カテゴリーの表示切り替えに失敗しました:", error);
      setCategoryNotice("表示設定を変更できませんでした。再読み込みしてお試しください。");
    } finally {
      endOperation();
    }
  }

  function startEditingDescription(category: LetterCategory) {
    if (operationLock.current || controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null) return;
    setEditingDescriptionId(category.id);
    setEditingDescription(category.description ?? "");
    setCategoryNotice("");
  }

  function cancelEditingDescription() {
    if (operationLock.current) return;
    setEditingDescriptionId(null);
    setEditingDescription("");
  }

  async function handleSaveDescription() {
    if (!editingDescriptionId || operationLock.current || controlsDisabled) return;
    const categoryId = editingDescriptionId;
    const description = editingDescription.trim();
    if (description.length > 200) {
      setCategoryNotice("紹介文は200文字以内で入力してください。");
      return;
    }
    const original = categories.find((item) => item.id === categoryId);
    if (!original) return;
    if ((original.description ?? "") === description) {
      cancelEditingDescription();
      return;
    }
    if (!beginOperation("description", categoryId)) return;
    try {
      const { data, error } = await supabase
        .from("letter_categories")
        .update({ description: description || null, updated_at: new Date().toISOString() })
        .eq("id", categoryId)
        .select("id")
        .single();
      if (error) throw error;
      if (!data) throw new Error("更新対象のカテゴリーが見つかりません。");
      setEditingDescriptionId(null);
      setEditingDescription("");
      await finishSuccessfulOperation();
    } catch (error) {
      console.error("紹介文の保存に失敗しました:", error);
      setCategoryNotice("紹介文を保存できませんでした。もう一度お試しください。");
    } finally {
      endOperation();
    }
  }

  if (loading || (!authorized && !errorMessage)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] text-sm text-[#997783]">
        お仕立ての準備をしています...
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f8f1f0] px-4">
        <div className="text-center text-sm text-[#997783]">
          <p>{errorMessage}</p>
          <Link href="/admin" className="mt-5 inline-block underline underline-offset-4">
            郵便局にもどる
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f8f1f0] px-4 py-8 text-[#755761] sm:py-14">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#e8d8db] bg-[#fffcfa] shadow-sm">
        <header className="flex items-center justify-between gap-3 border-b border-[#eedfe2] px-6 py-5 sm:px-10">
          <button
            type="button"
            disabled={busy || editingCategoryId !== null || editingDescriptionId !== null || !!newCategoryName.trim()}
            onClick={() => { if (!operationLock.current) window.location.reload(); }}
            className="text-lg font-medium tracking-wider transition hover:opacity-70 disabled:opacity-50"
          >
            maidear
          </button>
          <Link
            href="/admin"
            onClick={(event) => {
              if (operationLock.current || busy || editingCategoryId !== null || editingDescriptionId !== null || !!newCategoryName.trim()) event.preventDefault();
            }}
            aria-disabled={busy || editingCategoryId !== null || editingDescriptionId !== null || !!newCategoryName.trim()}
            className="flex items-center gap-2 whitespace-nowrap text-sm text-[#956d7b] transition hover:opacity-70 aria-disabled:opacity-50"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
            郵便局にもどる
          </Link>
        </header>

        <div className="px-6 pb-14 pt-12 sm:px-10">
          <div className="text-center">
            <p className="mb-3 text-xs tracking-widest text-[#b18b97]">ADMIN</p>
            <p className="text-xs tracking-[0.2em] text-[#b18b97]">My Dear, My Idea.</p>
            <h1 className="mt-6 text-2xl font-medium tracking-wide sm:text-3xl">
              お仕立ての時間
            </h1>
            <div className="mx-auto mt-6 h-px w-20 bg-[#d4b7bf]" />
            <p className="mt-6 text-sm leading-7 text-[#997783]">
              小さなこだわりを、ひとつずつ。
            </p>
          </div>

          <div className="mt-12">
            <NotificationSettings isAdmin />
          </div>

          <section className="mt-6">
            <div className="rounded-xl border border-[#ead9dd] bg-white px-5 py-6 sm:px-7">
              <button
                type="button"
                aria-expanded={categorySectionOpen}
                aria-controls="category-settings-content"
                onClick={() => {
                  if (busy || editingCategoryId !== null || editingDescriptionId !== null) return;
                  setCategorySectionOpen((current) => !current);
                }}
                disabled={busy || editingCategoryId !== null || editingDescriptionId !== null}
                className="flex w-full items-start justify-between gap-4 text-left disabled:cursor-not-allowed"
              >
                <span className="block">
                  <span className="block text-xs tracking-widest text-[#b18b97]">LETTER CATEGORY</span>
                  <span className="mt-3 block text-lg font-medium">カテゴリー</span>
                  <span className="mt-3 block text-sm leading-7 text-[#997783]">
                    お手紙の行き先に、<br />
                    ときめきを。
                  </span>
                </span>
                <span aria-hidden="true" className="mt-7 shrink-0 text-lg text-[#b18b97]">
                  {categorySectionOpen ? "⌃" : "⌄"}
                </span>
              </button>

              {categorySectionOpen && (
                <div id="category-settings-content">
              <div className="mt-6 border-t border-[#f0e5e7] pt-5">
                {categoriesLoading ? (
                  <p className="text-sm text-[#b18b97]">カテゴリーを準備しています...</p>
                ) : categoriesError ? (
                  <p role="alert" className="text-sm text-red-500">{categoriesError}</p>
                ) : categories.length === 0 ? (
                  <p className="text-sm text-[#b18b97]">まだカテゴリーがありません。</p>
                ) : (
                  <div className="space-y-3">
                    {categories.map((item, index) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[#f0e5e7] bg-[#fffcfa] px-4 py-3"
                      >
                        <div className="flex flex-wrap items-center gap-3">
                        {editingCategoryId === item.id ? (
                          <div className="min-w-0 flex-1 space-y-2">
                            <input
                              type="text"
                              aria-label={`${item.name}の新しい名前`}
                              value={editingCategoryName}
                              onChange={(event) => setEditingCategoryName(event.target.value)}
                              maxLength={50}
                              disabled={busy}
                              className="w-full rounded-lg border border-[#e8d8db] bg-white px-3 py-2 text-sm outline-none focus:border-[#c99eaa]"
                            />
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={handleRenameCategory}
                                disabled={busy || !editingCategoryName.trim()}
                                className="rounded-lg bg-[#b98d9a] px-3 py-2 text-xs text-white disabled:opacity-50"
                              >
                                {operation === "rename" ? "お仕立て中…" : "保存する"}
                              </button>
                              <button
                                type="button"
                                onClick={cancelEditingCategory}
                                disabled={busy}
                                className="rounded-lg border border-[#e8d8db] px-3 py-2 text-xs text-[#997783] disabled:opacity-50"
                              >
                                やめる
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span className="min-w-0 flex-1 break-words text-sm">{item.name}</span>
                        )}

                        {editingCategoryId !== item.id && (
                          <button
                            type="button"
                            onClick={() => startEditingCategory(item)}
                            disabled={controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null}
                            className="shrink-0 text-xs text-[#b18b97] underline underline-offset-4 transition hover:text-[#755761] disabled:opacity-50"
                          >
                            名前を変更
                          </button>
                        )}

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveCategory(item.id, "up")}
                            disabled={controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null || index === 0}
                            aria-label={`${item.name}を上に移動`}
                            title="上に移動"
                            className="rounded-md border border-[#ead9dd] px-2 py-1 text-xs text-[#997783] transition hover:bg-[#f8f1f0] disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveCategory(item.id, "down")}
                            disabled={controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null || index === categories.length - 1}
                            aria-label={`${item.name}を下に移動`}
                            title="下に移動"
                            className="rounded-md border border-[#ead9dd] px-2 py-1 text-xs text-[#997783] transition hover:bg-[#f8f1f0] disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            ↓
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleCategory(item)}
                          disabled={controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null}
                          aria-label={`${item.name}を${item.is_active ? "非表示" : "表示"}にする`}
                          title="押すと表示・非表示を切り替えます"
                          className={`shrink-0 rounded-full px-3 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            item.is_active
                              ? "bg-[#f4e6e9] text-[#997783] hover:bg-[#ead6dc]"
                              : "bg-[#f1eeee] text-[#aaa0a3] hover:bg-[#e6dfe1]"
                          }`}
                        >
                          {operation === "toggle" && operatingCategoryId === item.id
                            ? "変更中…"
                            : item.is_active ? "表示中" : "非表示"}
                        </button>
                        </div>

                        {editingDescriptionId === item.id ? (
                          <div className="mt-3 border-t border-[#f0e5e7] pt-3">
                            <label htmlFor={`description-${item.id}`} className="text-xs text-[#997783]">
                              カテゴリーの紹介文（200文字以内・任意）
                            </label>
                            <textarea
                              id={`description-${item.id}`}
                              value={editingDescription}
                              onChange={(event) => setEditingDescription(event.target.value)}
                              maxLength={200}
                              rows={3}
                              disabled={busy}
                              placeholder="どんなお願いができるか、紹介しましょう。"
                              className="mt-2 w-full resize-y rounded-lg border border-[#e8d8db] bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-[#c99eaa] disabled:opacity-50"
                            />
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs text-[#b18b97]">{editingDescription.length}/200文字</span>
                              <div className="flex gap-2">
                                <button type="button" onClick={cancelEditingDescription} disabled={busy}
                                  className="rounded-lg border border-[#e8d8db] px-3 py-2 text-xs text-[#997783] disabled:opacity-50">
                                  やめる
                                </button>
                                <button type="button" onClick={handleSaveDescription} disabled={busy}
                                  className="rounded-lg bg-[#b98d9a] px-3 py-2 text-xs text-white disabled:opacity-50">
                                  {operation === "description" ? "お仕立て中…" : "保存する"}
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2 border-t border-[#f0e5e7] pt-2">
                            {item.description && (
                              <p className="whitespace-pre-wrap break-words text-xs leading-6 text-[#997783]">
                                {item.description}
                              </p>
                            )}
                            <button type="button" onClick={() => startEditingDescription(item)}
                              disabled={controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null}
                              className="mt-1 text-xs text-[#b18b97] underline underline-offset-4 transition hover:text-[#755761] disabled:opacity-50">
                              {item.description ? "紹介文を編集" : "紹介文を追加"}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-7 border-t border-[#f0e5e7] pt-6">
                  <p className="text-sm font-medium">新しいカテゴリーを追加</p>
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                    <input
                      type="text"
                      aria-label="新しいカテゴリーの名前"
                      value={newCategoryName}
                      onChange={(event) => setNewCategoryName(event.target.value)}
                      maxLength={50}
                      placeholder="カテゴリーの名前"
                      disabled={controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null}
                      className="min-w-0 flex-1 rounded-lg border border-[#e8d8db] bg-white px-4 py-3 text-sm outline-none focus:border-[#c99eaa] disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={handleAddCategory}
                      disabled={controlsDisabled || editingCategoryId !== null || editingDescriptionId !== null || !newCategoryName.trim()}
                      className="rounded-lg bg-[#b98d9a] px-5 py-3 text-sm text-white transition hover:bg-[#a87987] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {operation === "add" ? "お仕立て中…" : "追加する"}
                    </button>
                  </div>
                  {categoryNotice && (
                    <p role="status" className="mt-3 text-xs leading-6 text-[#997783]">
                      {categoryNotice}
                    </p>
                  )}
                </div>
                </div>
                </div>
              )}
            </div>
          </section>
        </div>

        <footer className="border-t border-[#eedfe2] px-6 py-6 text-center text-xs text-[#a98b94]">
          © maidear
        </footer>
      </div>
    </main>
  );
}
