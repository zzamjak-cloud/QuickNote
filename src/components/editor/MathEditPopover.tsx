// 노션 스타일 수학 수식(블록·인라인) 편집 팝오버.
// document.body Portal + 뷰포트 클램프/플립 규약(wiki/ui/popup-clipping.md)을 따른다.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, CornerDownLeft, Trash2 } from "lucide-react";

const VIEWPORT_PADDING = 8;
const POPOVER_GAP = 6;
const POPOVER_WIDTH = 380;

export type MathPopoverCloseReason = "confirm" | "escape" | "outside";

type Props = {
  open: boolean;
  anchorEl: HTMLElement | null;
  value: string;
  mode: "block" | "inline";
  onChange: (next: string) => void;
  onDone: (reason: MathPopoverCloseReason) => void;
  onDelete?: () => void;
};

type Coords = { top: number; left: number; width: number };

function computePopoverCoords(
  anchor: HTMLElement,
  popoverHeight: number | null,
  mode: "block" | "inline",
): Coords {
  const rect = anchor.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(
    mode === "block" ? Math.max(POPOVER_WIDTH, Math.min(rect.width, 520)) : POPOVER_WIDTH,
    vw - VIEWPORT_PADDING * 2,
  );

  // 블록 수식은 가운데 정렬, 인라인 수식은 트리거 좌측 정렬 후 화면 안쪽으로 클램프
  const preferredLeft =
    mode === "block" ? rect.left + (rect.width - width) / 2 : rect.left;
  const maxLeft = Math.max(VIEWPORT_PADDING, vw - width - VIEWPORT_PADDING);
  const left = Math.max(VIEWPORT_PADDING, Math.min(preferredLeft, maxLeft));

  let top = rect.bottom + POPOVER_GAP;
  if (popoverHeight != null) {
    const overflowBottom = top + popoverHeight > vh - VIEWPORT_PADDING;
    const flippedTop = rect.top - POPOVER_GAP - popoverHeight;
    if (overflowBottom && flippedTop >= VIEWPORT_PADDING) {
      top = flippedTop;
    } else if (overflowBottom) {
      top = Math.max(VIEWPORT_PADDING, vh - popoverHeight - VIEWPORT_PADDING);
    }
  }

  return { top, left, width };
}

export function MathEditPopover({
  open,
  anchorEl,
  value,
  mode,
  onChange,
  onDone,
  onDelete,
}: Props) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [coords, setCoords] = useState<Coords | null>(null);

  const reposition = useCallback(() => {
    if (!anchorEl) return;
    const h = popoverRef.current?.offsetHeight ?? null;
    setCoords(computePopoverCoords(anchorEl, h, mode));
  }, [anchorEl, mode]);

  useLayoutEffect(() => {
    if (!open || !anchorEl) return;
    reposition();
    const el = popoverRef.current;
    const ro = el ? new ResizeObserver(reposition) : null;
    if (el && ro) ro.observe(el);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open, anchorEl, reposition]);

  // 열릴 때 입력창 자동 포커스 및 커서 끝 배치
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      const len = ta.value.length;
      ta.setSelectionRange(len, len);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  // 텍스트 길이에 맞춰 textarea 높이 자동 조절
  useLayoutEffect(() => {
    if (!open) return;
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    const nextHeight = Math.min(Math.max(ta.scrollHeight, mode === "block" ? 64 : 40), 220);
    ta.style.height = `${nextHeight}px`;
  }, [open, value, mode]);

  // 팝오버 바깥 클릭 시 완료 처리
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as globalThis.Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      onDone("outside");
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, anchorEl, onDone]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onDone("escape");
      return;
    }
    // 노션 규약: Enter = 완료, Shift+Enter = 줄바꿈, Cmd/Ctrl+Enter = 완료
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      onDone("confirm");
      return;
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      e.stopPropagation();
      onDone("confirm");
    }
  };

  if (!open || !anchorEl || !coords) return null;

  return createPortal(
    <div
      ref={popoverRef}
      data-qn-editor-chrome="math-popover"
      role="dialog"
      aria-label={mode === "block" ? "블록 수식 편집" : "인라인 수식 편집"}
      className="fixed z-[750] rounded-xl border border-zinc-200 bg-white p-2.5 shadow-2xl ring-1 ring-black/5 dark:border-zinc-700 dark:bg-zinc-900 dark:ring-white/10"
      style={{ top: coords.top, left: coords.left, width: coords.width }}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-start gap-2">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={mode === "block" ? 2 : 1}
          spellCheck={false}
          placeholder={
            mode === "block"
              ? "E = mc^2  또는  \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}"
              : "x^2 + y^2 = r^2"
          }
          className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-1.5 font-mono text-xs leading-relaxed text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-blue-400 dark:focus:bg-zinc-950"
        />
        <button
          type="button"
          onClick={() => onDone("confirm")}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-xs font-medium text-white shadow-sm hover:bg-blue-700 active:bg-blue-800"
          title="완료 (Enter)"
        >
          <span>완료</span>
          <CornerDownLeft size={12} />
        </button>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
        <span>
          LaTeX (KaTeX) · Shift+Enter 줄바꿈 · Enter 완료
        </span>
        <div className="flex items-center gap-1">
          {onDelete ? (
            <button
              type="button"
              onClick={onDelete}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-zinc-500 hover:bg-red-50 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              title="수식 삭제"
            >
              <Trash2 size={11} />
              <span>삭제</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onDone("confirm")}
            className="sr-only"
            aria-label="완료"
          >
            <Check size={12} />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
