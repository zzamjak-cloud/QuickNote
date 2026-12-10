// 노션 스타일 인라인 수학 수식 노드(KaTeX inline mode).
// 문장 안에 자연스럽게 배치되며, 편집 모드에서 클릭하면 MathEditPopover 가 열린다.

import { useCallback, useEffect, useRef, useState } from "react";
import { Node as TiptapNode, mergeAttributes } from "@tiptap/core";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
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

function MathInlineView({
  node,
  editor,
  getPos,
  selected,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const latex = typeof node.attrs.latex === "string" ? node.attrs.latex : "";
  const isEditable = editor.isEditable;
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [editing, setEditing] = useState(false);
  const { html } = useKatexHtml(latex, false);

  useEffect(() => {
    if (!isEditable) return;
    const pos = typeof getPos === "function" ? getPos() : undefined;
    if (consumePendingMathEditorAt(editor, pos)) {
      setEditing(true);
    }
  }, [editor, getPos, isEditable]);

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
        if (typeof pos === "number") {
          const afterPos = Math.max(
            0,
            Math.min(pos + node.nodeSize, editor.state.doc.content.size),
          );
          editor.chain().focus().setTextSelection(afterPos).run();
        } else {
          editor.commands.focus();
        }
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
      as="span"
      className="qn-math-inline-wrapper inline align-baseline"
      contentEditable={false}
    >
      <span
        ref={anchorRef}
        data-math-inline=""
        role={isEditable ? "button" : undefined}
        tabIndex={isEditable ? 0 : undefined}
        aria-label={isEmpty ? "인라인 수식 추가" : "인라인 수식 편집"}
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
          "qn-math-inline inline-flex max-w-full items-baseline rounded px-1 py-0.5 align-baseline transition-colors",
          isEmpty
            ? "bg-zinc-100 text-xs font-medium text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500"
            : "text-zinc-900 dark:text-zinc-100",
          isEditable
            ? "cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
            : "",
          selected || editing
            ? "bg-blue-50 ring-1 ring-blue-400 dark:bg-blue-950/40 dark:ring-blue-500"
            : "",
        ].join(" ")}
      >
        {isEmpty ? (
          <span className="select-none">수식</span>
        ) : html ? (
          <span
            className="qn-math-rendered"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <code className="font-mono text-[0.9em]">{latex}</code>
        )}
      </span>

      {isEditable ? (
        <MathEditPopover
          open={editing}
          anchorEl={anchorRef.current}
          value={latex}
          mode="inline"
          onChange={handleChange}
          onDone={handleDone}
          onDelete={handleDelete}
        />
      ) : null}
    </NodeViewWrapper>
  );
}

function parseInlineLatexFromElement(el: HTMLElement): string {
  const attrLatex = el.getAttribute("data-latex");
  if (attrLatex != null) return attrLatex;
  const annotation = el.querySelector('annotation[encoding="application/x-tex"]');
  if (annotation?.textContent) return annotation.textContent.trim();
  return el.textContent?.trim() ?? "";
}

export const MathInline = TiptapNode.create({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: "",
        parseHTML: (el) => parseInlineLatexFromElement(el as HTMLElement),
        renderHTML: (attrs) => ({
          "data-latex": typeof attrs.latex === "string" ? attrs.latex : "",
        }),
      },
    };
  },

  parseHTML() {
    return [
      { tag: "span[data-math-inline]" },
      { tag: "span.equation" },
    ];
  },

  renderHTML({ HTMLAttributes, node }) {
    const latex = typeof node.attrs.latex === "string" ? node.attrs.latex : "";
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-math-inline": "",
        "data-latex": latex,
        class: "qn-math-inline",
      }),
      latex,
    ];
  },

  renderText({ node }) {
    const latex = typeof node.attrs.latex === "string" ? node.attrs.latex : "";
    return latex ? `$${latex}$` : "";
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathInlineView);
  },

  addCommands() {
    return {
      insertMathInline:
        (latex = "", options?: { openEditor?: boolean }) =>
        ({ editor, tr, dispatch }) => {
          const nodeType = editor.schema.nodes[this.name];
          if (!nodeType) return false;
          const node = nodeType.create({ latex });
          const insertPos = tr.selection.from;
          tr.replaceSelectionWith(node);
          if (dispatch) {
            dispatch(tr.scrollIntoView());
            if (options?.openEditor !== false) {
              requestOpenMathEditorAt(editor, insertPos);
            }
          }
          return true;
        },
    };
  },
});

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mathInline: {
      insertMathInline: (
        latex?: string,
        options?: { openEditor?: boolean },
      ) => ReturnType;
    };
  }
}
