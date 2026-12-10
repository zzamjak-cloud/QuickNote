import { describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  handleAtKeyForMentionModal,
  shouldTriggerMentionModal,
  type MentionModalRange,
} from "../mentionTrigger";

function createTestEditor(content: unknown) {
  return new Editor({
    extensions: [StarterKit],
    content: content as never,
  });
}

function atKeyEvent(): KeyboardEvent {
  return new KeyboardEvent("keydown", { key: "@", cancelable: true });
}

describe("mentionTrigger (@ 입력 및 멘션 모달 판정)", () => {
  it("빈 문단 시작에서는 '@' 입력 시 본문에 '@'를 넣고 모달을 연다", () => {
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "paragraph" }],
    });
    const onOpen = vi.fn<(range: MentionModalRange) => void>();

    const handled = handleAtKeyForMentionModal(editor.view, atKeyEvent(), onOpen);

    expect(handled).toBe(true);
    expect(editor.getText()).toBe("@");
    expect(onOpen).toHaveBeenCalledWith({ from: 1, to: 2, insertedAt: true });
    editor.destroy();
  });

  it("공백 뒤나 여는 괄호 뒤에서도 멘션 모달을 연다", () => {
    // HTML 파서는 trailing space 를 정규화하므로 JSONContent 로 공백을 보존한다.
    const editor = createTestEditor({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "안녕 " }] }],
    });
    editor.commands.focus("end");
    expect(shouldTriggerMentionModal(editor.view, atKeyEvent())).toBe(true);

    editor.commands.setContent({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "(" }] }],
    });
    editor.commands.focus("end");
    expect(shouldTriggerMentionModal(editor.view, atKeyEvent())).toBe(true);
    editor.destroy();
  });

  it("이메일 로컬파트나 단어 바로 뒤에서는 모달을 열지 않고 '@'를 통과시킨다", () => {
    const cases = ["user", "first.last+1", "dev_01", "홍길동", "@"];
    for (const prefix of cases) {
      const editor = createTestEditor(`<p>${prefix}</p>`);
      editor.commands.focus("end");
      const onOpen = vi.fn();

      const handled = handleAtKeyForMentionModal(editor.view, atKeyEvent(), onOpen);

      expect(handled, `prefix="${prefix}"`).toBe(false);
      expect(onOpen).not.toHaveBeenCalled();
      editor.destroy();
    }
  });

  it("코드 블록 및 인라인 code 마크 내부에서는 모달을 열지 않는다", () => {
    const codeBlockEditor = createTestEditor("<pre><code>const a = </code></pre>");
    codeBlockEditor.commands.focus("end");
    expect(shouldTriggerMentionModal(codeBlockEditor.view, atKeyEvent())).toBe(false);
    codeBlockEditor.destroy();

    const inlineCodeEditor = createTestEditor("<p><code>hello </code></p>");
    inlineCodeEditor.commands.focus("end");
    expect(shouldTriggerMentionModal(inlineCodeEditor.view, atKeyEvent())).toBe(false);
    inlineCodeEditor.destroy();
  });
});
