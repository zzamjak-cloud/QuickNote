// 노션 스타일 블록 수학 수식 노드(KaTeX displayMode).
// 편집 모드에서 클릭하면 MathEditPopover 가 열리며 입력 즉시 실시간 렌더링된다.

import { useCallback, useEffect, useRef, useState } from "react";
import { Node as TiptapNode, mergeAttributes } from "@tiptap/core";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import { Sigma } from "lucide-react";
import {
  MathEditPopover,
  type MathPopoverCloseReason,
} from "../../components/editor/MathEditPopover";
import { useKatexHtml } from "../math/useKatexHtml";
import {
  OPEN_MATH_EDITOR_EVENT,
  consumePendingMathEditorAt,
  requestOpenMathEditorAt,
} from "../math/mathEditorEvents";

function MathBlockView({
  node,
  editor,
  getPos,
  selected,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const latex = typeof node.attrs.latex === "string" ? node.attrs.latex : "";
  const isEditable = editor.isEditable;
  const anchorRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const { html } = useKatexHtml(latex, true);

  // 방금 삽입된 수식이면 마운트 시점에 자동으로 편집 팝오버를 연다.
  useEffect(() => {
    if (!isEditable) return;
    const pos = typeof getPos === "function" ? getPos() : undefined;
    if (consumePendingMathEditorAt(editor, pos)) {
      setEditing(true);
    }
  }, [editor, getPos, isEditable]);

  // 이미 마운트된 노드에 대한 외부 오픈 이벤트 수신(단축키 등)
  useEffect(() => {
    if (!isEditable || editor.isDestroyed) return;
    const dom = editor.view.dom;
    const handler = (event: Event) => {
      const targetPos = (event as CustomEvent<{ pos?: number }>).detail?.pos;
      const myPos = typeof getPos === "function" ? getPos() : undefined;
      if (typeof targetPos === "number" && myPos === targetPos) {
        consumePendingMathEditorAt(editor, myPos);
        setEditing(true);
      }
    };
    dom.addEventListener(OPEN_MATH_EDITOR_EVENT, handler);
    return () => dom.removeEventListener(OPEN_MATH_EDITOR_EVENT, handler);
  }, [editor, getPos, isEditable]);

  // 읽기 전용으로 전환되면 열려 있던 팝오버 닫기
  useEffect(() => {
    if (!isEditable && editing) setEditing(false);
  }, [isEditable, editing]);

  const handleChange = useCallback(
    (next: string) => {
      updateAttributes({ latex: next });
    },
    [updateAttributes],
  );

  const handleDone = useCallback(
    (reason: MathPopoverCloseReason) => {
      setEditing(false);
      if (reason === "outside" || editor.isDestroyed) return;
      const pos = typeof getPos === "function" ? getPos() : undefined;
      window.setTimeout(() => {
        if (editor.isDestroyed) return;
        if (typeof pos !== "number") {
          editor.commands.focus();
          return;
        }
        const afterPos = pos + node.nodeSize;
        if (reason === "confirm" && afterPos >= editor.state.doc.content.size) {
          // 문서 맨 끝 블록 수식에서 Enter 완료 시 다음 줄 문단을 만들어 바로 이어 쓸 수 있게 한다.
          editor
            .chain()
            .focus()
            .insertContentAt(afterPos, { type: "paragraph" })
            .setTextSelection(afterPos + 1)
            .run();
          return;
        }
        const clamped = Math.max(
          0,
          Math.min(afterPos, editor.state.doc.content.size),
        );
        editor.chain().focus().setTextSelection(clamped).run();
      }, 0);
    },
    [editor, getPos, node.nodeSize],
  );

  const handleDelete = useCallback(() => {
    setEditing(false);
    deleteNode();
    if (!editor.isDestroyed) {
      window.setTimeout(() => {
        if (!editor.isDestroyed) editor.commands.focus();
      }, 0);
    }
  }, [deleteNode, editor]);

  const isEmpty = latex.trim().length === 0;

  return (
    <NodeViewWrapper
      as="div"
      className="qn-math-block-wrapper my-2"
      contentEditable={false}
      data-math-block=""
    >
      <div
        ref={anchorRef}
        role={isEditable ? "button" : undefined}
        tabIndex={isEditable ? 0 : undefined}
        aria-label={isEmpty ? "수학 수식 추가" : "수학 수식 편집"}
        onClick={(e) => {
          if (!isEditable) return;
          e.stopPropagation();
          setEditing(true);
        }}
        onKeyDown={(e) => {
          if (!isEditable) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setEditing(true);
          }
        }}
        className={[
          "qn-math-block group relative flex min-h-[48px] w-full items-center justify-center overflow-x-auto rounded-lg px-4 py-3 transition-colors",
          isEmpty
            ? "border border-dashed border-zinc-300 bg-zinc-50/70 text-zinc-400 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-500"
            : "border border-transparent bg-transparent text-zinc-900 dark:text-zinc-100",
          isEditable
            ? "cursor-pointer hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60"
            : "",
          selected || editing
            ? "bg-blue-50/50 ring-2 ring-blue-400/70 dark:bg-blue-950/25 dark:ring-blue-500/60"
            : "",
        ].join(" ")}
      >
        {isEmpty ? (
          <span className="inline-flex select-none items-center gap-1.5 text-sm">
            <Sigma size={15} className="shrink-0 opacity-75" />
            <span>{isEditable ? "TeX 수식 추가" : "빈 수식"}</span>
          </span>
        ) : html ? (
          <div
            className="qn-math-rendered max-w-full"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <code className="font-mono text-sm text-zinc-700 dark:text-zinc-300">
            {latex}
          </code>
        )}
      </div>

      {isEditable ? (
        <MathEditPopover
          open={editing}
          anchorEl={anchorRef.current}
          value={latex}
          mode="block"
          onChange={handleChange}
          onDone={handleDone}
          onDelete={handleDelete}
        />
      ) : null}
    </NodeViewWrapper>
  );
}

/** 노션 HTML export (<figure class="equation">)에서 LaTeX 원문 추출 */
function parseLatexFromHtmlElement(el: HTMLElement): string {
  const attrLatex = el.getAttribute("data-latex");
  if (attrLatex != null) return attrLatex;
  const annotation = el.querySelector('annotation[encoding="application/x-tex"]');
  if (annotation?.textContent) return annotation.textContent.trim();
  return el.textContent?.trim() ?? "";
}

export const MathBlock = TiptapNode.create({
  name: "mathBlock",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: "",
        parseHTML: (el) => parseLatexFromHtmlElement(el as HTMLElement),
        renderHTML: (attrs) => ({
          "data-latex": typeof attrs.latex === "string" ? attrs.latex : "",
        }),
      },
    };
  },

  parseHTML() {
    return [
      { tag: "div[data-math-block]" },
      { tag: "figure.equation" },
    ];
  },

  renderHTML({ HTMLAttributes, node }) {
    const latex = typeof node.attrs.latex === "string" ? node.attrs.latex : "";
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-math-block": "",
        "data-latex": latex,
        class: "qn-math-block",
      }),
      latex,
    ];
  },

  renderText({ node }) {
    const latex = typeof node.attrs.latex === "string" ? node.attrs.latex : "";
    return latex ? `$$\n${latex}\n$$` : "";
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView);
  },

  addCommands() {
    return {
      insertMathBlock:
        (latex = "", options?: { openEditor?: boolean }) =>
        ({ editor, tr, dispatch }) => {
          const nodeType = editor.schema.nodes[this.name];
          if (!nodeType) return false;
          const node = nodeType.create({ latex });
          const { $from } = tr.selection;
          let insertedPos: number;

          // 빈 문단 위에서는 문단 자체를 블록 수식으로 교체해 빈 줄이 남지 않게 한다.
          if (
            $from.parent.type.name === "paragraph" &&
            $from.parent.content.size === 0 &&
            $from.depth >= 1
          ) {
            const before = $from.before($from.depth);
            const after = $from.after($from.depth);
            tr.replaceWith(before, after, node);
            insertedPos = before;
          } else {
            const insertAt = tr.selection.from;
            tr.replaceSelectionWith(node);
            // 실제 삽입된 mathBlock 의 정확한 시작 좌표를 스캔해 찾는다.
            insertedPos = insertAt;
            tr.doc.nodesBetween(
              Math.max(0, insertAt - 2),
              Math.min(tr.doc.content.size, insertAt + node.nodeSize + 2),
              (n, p) => {
                if (n === node) {
                  insertedPos = p;
                  return false;
                }
                return true;
              },
            );
          }

          if (dispatch) {
            dispatch(tr.scrollIntoView());
            if (options?.openEditor !== false) {
              requestOpenMathEditorAt(editor, insertedPos);
            }
          }
          return true;
        },
    };
  },
});

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mathBlock: {
      insertMathBlock: (
        latex?: string,
        options?: { openEditor?: boolean },
      ) => ReturnType;
    };
  }
}
