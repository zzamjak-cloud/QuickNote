// 방금 삽입된 수식 노드(mathBlock / mathInline)의 편집 팝오버를 자동으로 열기 위한 브리지.
// React NodeView 마운트 타이밍과 무관하게 동작하도록 pending 맵 + DOM 이벤트를 병용한다.

import type { Editor } from "@tiptap/react";
import type { EditorView } from "@tiptap/pm/view";

export const OPEN_MATH_EDITOR_EVENT = "qn:open-math-editor";

const pendingPosByView = new WeakMap<EditorView, number>();

/** 지정 위치의 수식 노드 편집 팝오버 오픈을 예약하고 이벤트를 발행한다. */
export function requestOpenMathEditorAt(editor: Editor, pos: number): void {
  if (editor.isDestroyed) return;
  const view = editor.view;
  pendingPosByView.set(view, pos);
  view.dom.dispatchEvent(
    new CustomEvent<{ pos: number }>(OPEN_MATH_EDITOR_EVENT, {
      detail: { pos },
    }),
  );
}

/** NodeView 마운트 시 자기 위치(pos)에 예약된 오픈 요청이 있으면 소비하고 true 를 반환한다. */
export function consumePendingMathEditorAt(editor: Editor, pos: number | undefined): boolean {
  if (typeof pos !== "number" || editor.isDestroyed) return false;
  const pending = pendingPosByView.get(editor.view);
  if (pending === pos) {
    pendingPosByView.delete(editor.view);
    return true;
  }
  return false;
}
