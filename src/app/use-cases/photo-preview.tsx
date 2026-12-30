"use client";

import { useRef, useState, type ReactNode } from "react";
import { Expand } from "lucide-react";
import { ExamplePreviewDialog } from "@/components/example-preview-dialog";
import type { BusinessExample } from "@/lib/examples";
import { photoExample, workshop } from "./photo-example";
import styles from "./ideas.module.css";

export function PhotoPreview({ example, children }: { example: BusinessExample; children: ReactNode }) {
  const [preview, setPreview] = useState<BusinessExample | null>(null);
  const opener = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        type="button"
        className={styles.scene}
        ref={opener}
        aria-haspopup="dialog"
        aria-expanded={!!preview}
        onClick={() => setPreview(photoExample(example))}
      >
        {children}
        <span className={styles.expand} aria-hidden="true">
          <Expand size={18} />
        </span>
        <span className="sr-only">{example.content.name} 홈페이지 예시 열기</span>
      </button>
      <ExamplePreviewDialog
        example={preview}
        previewSeats={preview?.slug === "workshop" ? workshop.seats : undefined}
        opener={opener}
        onClose={() => setPreview(null)}
        footer={<p className={styles.notice}>예시에서는 문의와 예약이 접수되지 않아요.</p>}
      />
    </>
  );
}
