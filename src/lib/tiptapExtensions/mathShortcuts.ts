// 노션 호환 수학 수식 입력 단축키:
// - 줄 시작 '$$' + Space 또는 Enter → 블록 수식(mathBlock) 생성 + 편집 팝오버 오픈
// - 문장 중 '$$수식$$' (노션 표준) 또는 '$수식$' (마크다운 표준) → 인라인 수식(mathInline) 변환
// - Cmd/Ctrl+Shift+E → 선택 텍스트를 인라인 수식으로 변환(미선택 시 빈 인라인 수식 삽입) + 편집 팝오버 오픈

import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { requestOpenMathEditorAt } from "../math/mathEditorEvents";

/** 코드 블록 또는 인라인 code 마크 내부에서는 수식 단축키를 비활성화한다. */
function isInsideCode(view: EditorView, pos: number): boolean {
  const { state } = view;
  const $pos = state.doc.resolve(pos);
  for (let d = $pos.depth; d > 0; d -= 1) {
    if ($pos.node(d).type.name === "codeBlock") return true;
  }
  const codeMark = state.schema.marks.code;
  if (codeMark) {
    const marks = state.storedMarks ?? $pos.marks();
    if (marks.some((m) => m.type === codeMark)) return true;
  }
  return false;
}

/**
 * 닫는 '$' 직전 텍스트에서 인라인 수식 매치를 찾는다.
 * - 우선순위 1: 노션 표준 `$$<latex>$` (마지막 `$` 입력 시 `$$<latex>$$` 완성)
 * - 우선순위 2: 마크다운 표준 `$<latex>` (단일 `$` 쌍, 통화 기호/공백 오발동 방어)
 */
export function matchInlineMathBeforeDollar(
  beforeText: string,
): { rawLength: number; latex: string } | null {
  // 1) 노션 스타일 $$...$$ — 닫는 두 번째 '$' 입력 직전이 `$$<내용>$`
  const doubleMatch = /(?:^|[^\\$])(\$\$([^\n$]+)\$)$/.exec(beforeText);
  if (doubleMatch && doubleMatch[1] && doubleMatch[2]) {
    const inner = doubleMatch[2].trim();
    if (inner.length > 0) {
      return { rawLength: doubleMatch[1].length, latex: inner };
    }
  }

  // 2) 마크다운 스타일 $...$ — 여는 '$' 앞이 '$'·'\'·영숫자가 아니고, 내부 양끝 공백 금지
  const singleMatch = /(?:^|[^\\$\p{L}\p{N}])(\$([^\n$]+))$/u.exec(beforeText);
  if (singleMatch && singleMatch[1] && singleMatch[2]) {
    const inner = singleMatch[2];
    if (
      inner.length > 0 &&
      !/^\s/.test(inner) &&
      !/\s$/.test(inner) &&
      // 가격 범위 표현("$10~$20", "$10-$20", "$10/$20") 오발동 차단
      !/^\d[\d,.\s]*[~–—/-]$/.test(inner)
    ) {
      return { rawLength: singleMatch[1].length, latex: inner };
    }
  }

  return null;
}

export const MathShortcuts = Extension.create({
  name: "mathShortcuts",

  addKeyboardShortcuts() {
    return {
      // 노션 표준 인라인 수식 단축키: Cmd/Ctrl + Shift + E
      "Mod-Shift-e": () => {
        const { state } = this.editor;
        const { from, to } = state.selection;
        if (isInsideCode(this.editor.view, from)) return false;
        const selectedLatex =
          from !== to ? state.doc.textBetween(from, to, " ").trim() : "";
        return this.editor
          .chain()
          .focus()
          .insertMathInline(selectedLatex, { openEditor: true })
          .run();
      },
    };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;

    /** 빈 문단(또는 '$$'만 있는 문단)을 mathBlock 으로 교체하고 편집 팝오버를 연다. */
    const convertParagraphToMathBlock = (view: EditorView): boolean => {
      const { state } = view;
      const { selection } = state;
      if (!selection.empty) return false;
      const { $from } = selection;
      if ($from.parent.type.name !== "paragraph") return false;
      if ($from.parent.textContent !== "$$") return false;
      if (isInsideCode(view, selection.from)) return false;

      const mathBlockType = state.schema.nodes.mathBlock;
      if (!mathBlockType) return false;
      const before = $from.before($from.depth);
      const after = $from.after($from.depth);
      const node = mathBlockType.create({ latex: "" });
      const tr = state.tr.replaceWith(before, after, node);
      view.dispatch(tr.scrollIntoView());
      requestOpenMathEditorAt(editor, before);
      return true;
    };

    return [
      new Plugin({
        key: new PluginKey("quicknote-math-shortcuts"),
        props: {
          handleKeyDown(view, event) {
            if (event.isComposing || view.composing) return false;
            if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
              return false;
            }
            // '$$'만 입력된 문단에서 Enter → 블록 수식 생성
            if (event.key === "Enter") {
              if (convertParagraphToMathBlock(view)) {
                event.preventDefault();
                return true;
              }
            }
            return false;
          },
          handleTextInput(view, from, to, text) {
            if (view.composing) return false;
            if (from !== to) return false;
            if (isInsideCode(view, from)) return false;

            // '$$' 뒤 Space 입력 → 블록 수식 생성
            if (text === " ") {
              return convertParagraphToMathBlock(view);
            }

            // 닫는 '$' 입력 → $$수식$$ 또는 $수식$ 을 인라인 수식으로 변환
            if (text !== "$") return false;
            const mathInlineType = view.state.schema.nodes.mathInline;
            if (!mathInlineType) return false;

            const $from = view.state.doc.resolve(from);
            if (!$from.parent.isTextblock) return false;
            const blockStart = $from.start();
            const beforeText = view.state.doc.textBetween(
              blockStart,
              from,
              "\0",
              "\0",
            );
            const hit = matchInlineMathBeforeDollar(beforeText);
            if (!hit) return false;

            const start = from - hit.rawLength;
            const node = mathInlineType.create({ latex: hit.latex });
            const tr = view.state.tr.replaceWith(start, from, node);
            const afterNodePos = start + node.nodeSize;
            tr.setSelection(TextSelection.create(tr.doc, afterNodePos));
            view.dispatch(tr.scrollIntoView());
            return true;
          },
        },
      }),
    ];
  },
});
