// 본문·댓글 에디터에서 '@' 키 입력 시 멘션 검색 모달 오픈 여부를 판정하는 공용 유틸.
// 이메일(user@example.com)이나 단어 중간 '@'는 일반 문자로 그대로 입력하고,
// 경계에서 모달을 열 때는 본문에 '@'를 먼저 넣어 취소/Esc 시에도 '@'가 남도록 한다.

import type { EditorView } from "@tiptap/pm/view";

export type MentionModalRange = {
  from: number;
  to: number;
  /** '@' 키 입력으로 본문에 '@' 문자를 미리 삽입해 둔 경우 true */
  insertedAt?: boolean;
};

/** 이메일 로컬파트·일반 단어 직후('@' 연속 포함) — 이 문자들 바로 뒤에서는 멘션 모달을 열지 않는다. */
const WORD_OR_EMAIL_BEFORE_AT_RE = /[\p{L}\p{N}._%+-@]$/u;

/**
 * 현재 커서 위치에서 '@' 키 입력 시 멘션 검색 모달을 열어야 하는지 판정한다.
 */
export function shouldTriggerMentionModal(
  view: EditorView,
  event: KeyboardEvent,
): boolean {
  if (
    event.key !== "@" ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.isComposing ||
    view.composing
  ) {
    return false;
  }

  const { state } = view;
  const { $from, empty, from } = state.selection;

  // 코드 블록 내부에서는 일반 문자로 입력
  for (let d = $from.depth; d > 0; d -= 1) {
    if ($from.node(d).type.name === "codeBlock") return false;
  }

  // 인라인 code 마크 내부에서는 일반 문자로 입력
  const codeMarkType = state.schema.marks.code;
  if (codeMarkType) {
    const activeMarks = state.storedMarks ?? $from.marks();
    if (activeMarks.some((m) => m.type === codeMarkType)) return false;
  }

  // 커서 바로 앞이 이메일 로컬파트·단어 문자면 멘션 모달을 열지 않고 '@'를 그대로 입력
  if (empty) {
    const blockStart = $from.start();
    if (from > blockStart) {
      const beforeText = state.doc.textBetween(blockStart, from, "\0", "\0");
      if (beforeText.length > 0 && WORD_OR_EMAIL_BEFORE_AT_RE.test(beforeText)) {
        return false;
      }
    }
  }

  return true;
}

/**
 * '@' 키 입력 처리:
 * - 트리거 조건이 맞으면 본문에 '@'를 삽입한 뒤 해당 범위를 콜백에 전달한다.
 * - 항목을 선택하면 '@' 범위가 멘션 노드로 대체되고, Esc/닫기 시에는 '@'가 본문에 남는다.
 */
export function handleAtKeyForMentionModal(
  view: EditorView,
  event: KeyboardEvent,
  onOpen: (range: MentionModalRange) => void,
): boolean {
  if (!shouldTriggerMentionModal(view, event)) return false;
  event.preventDefault();
  const { from, to } = view.state.selection;
  view.dispatch(view.state.tr.insertText("@", from, to));
  onOpen({ from, to: from + 1, insertedAt: true });
  return true;
}
