"use client";
import { useEffect, useRef, useState } from "react";
import { recommendedCover, START_PHOTO_LIMIT } from "@/lib/photo-plan";
import {
  type PhotoPreview,
  type StartSession,
  preparePreview,
  readPhotos,
  releaseSources,
  sweepExpired,
  withSource,
} from "@/lib/start-photo";

export function useStartPhotos(initial: PhotoPreview[] = [], initialCover?: string) {
  const [photos, setPhotos] = useState<PhotoPreview[]>(initial);
  const [reading, setReading] = useState("");
  const [photoError, fail] = useState("");
  const [selected, select] = useState(initialCover ?? initial[0]?.id ?? "");
  const cover = photos.find((p) => p.id === selected) ?? recommendedCover(photos);
  const all = useRef(new Set<string>());
  const active = useRef(false);
  const processing = useRef(false);
  const beforeEdit = useRef<{ photos: PhotoPreview[]; selected: string } | null>(null);
  useEffect(() => {
    const urls = all.current;
    active.current = true;
    void sweepExpired();
    return () => {
      active.current = false;
      urls.forEach((src) => URL.revokeObjectURL(src));
      urls.clear();
    };
  }, []);
  async function add(files: File[]) {
    if (!files.length || processing.current) return;
    processing.current = true;
    const picked = files.slice(0, Math.max(0, START_PHOTO_LIMIT - photos.length));
    const errors: string[] = [];
    if (picked.length < files.length)
      errors.push("처음에는 " + START_PHOTO_LIMIT + "장까지 골라주세요. 편집기에서 더 넣을 수 있어요.");
    fail("");
    try {
      setReading("사진 준비 중");
      const together = picked.length > 1 && picked.length <= 3 &&
        await import("@/lib/image-client").then(m => m.canPrepareTogether(picked)).catch(() => false);
      const count = together ? picked.length : 1;
      for (let i = 0; i < picked.length; i += count) {
        if (!active.current) return;
        setReading("사진 준비 중 " + (i + count) + " / " + picked.length);
        const results = await Promise.allSettled(picked.slice(i, i + count).map(preparePreview));
        const ready: PhotoPreview[] = [];
        // Keep input order even when the last picture finishes first.
        for (const result of results) {
          if (result.status === "rejected") {
            errors.push(result.reason instanceof Error ? result.reason.message : "사진을 읽지 못했어요.");
          } else if (active.current) {
            all.current.add(result.value.src);
            ready.push(result.value);
          } else {
            URL.revokeObjectURL(result.value.src);
          }
        }
        if (ready.length) setPhotos(old => [...old, ...ready]);
      }
    } finally {
      processing.current = false;
      if (active.current) {
        setReading("");
        fail(Array.from(new Set(errors)).join(" "));
      }
    }
  }
  function release(item: PhotoPreview) {
    // Borrowed previews are released by the component that created them.
    if (all.current.delete(item.src)) URL.revokeObjectURL(item.src);
  }
  function remove(item: PhotoPreview) {
    setPhotos((old) => old.filter((i) => i.id !== item.id));
    if (item.id === selected) select("");
    if (!beforeEdit.current?.photos.includes(item)) release(item);
    fail("");
  }
  function beginPhotoEdit() {
    beforeEdit.current = { photos, selected };
  }
  function endPhotoEdit(keep: boolean) {
    const previous = beforeEdit.current;
    if (!previous) return;
    beforeEdit.current = null;
    const removed = keep ? previous.photos.filter(p => !photos.includes(p)) : photos.filter(p => !previous.photos.includes(p));
    removed.forEach(release);
    if (!keep) {
      setPhotos(previous.photos);
      select(previous.selected);
    }
    fail("");
  }
  return {
    photos,
    reading,
    photoError,
    beginPhotoEdit,
    endPhotoEdit,
    add,
    remove,
    cover,
    select,
    ordered: cover ? [cover, ...photos.filter((p) => p.id !== cover.id)] : [],
  };
}
export function useRestoredPhotos(session: StartSession | null) {
  const [state, update] = useState<{ id: string; photos: PhotoPreview[]; error?: string }>();
  useEffect(() => {
    if (!session?.photoCount) return;
    let cancelled = false;
    let urls: PhotoPreview[] = [];
    readPhotos(session)
      .then((data) => {
        if (cancelled) return;
        urls = data.map(withSource);
        update({ id: session.id, photos: urls });
      })
      .catch(() => {
        if (!cancelled)
          update({
            id: session.id,
            photos: [],
            error:
              "임시 사진을 불러오지 못했어요. ‘사진과 소개 다시 고르기’에서 사진을 다시 선택하거나 글만으로 시작해 주세요.",
          });
      });
    return () => {
      cancelled = true;
      releaseSources(urls);
    };
  }, [session]);
  return session?.photoCount && session.id === state?.id
    ? { ...state, loading: false }
    : { photos: [], loading: !!session?.photoCount, error: undefined };
}
