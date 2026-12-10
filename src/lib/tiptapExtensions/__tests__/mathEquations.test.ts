import { describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MathBlock } from "../mathBlock";
import { MathInline } from "../mathInline";
import { MathShortcuts, matchInlineMathBeforeDollar } from "../mathShortcuts";
import { pageDocToMarkdown } from "../../export/pageToMarkdown";
import { notionMarkdownToDoc } from "../../notionImport/markdownToDoc";
import { docToQfm, qfmToDoc } from "../../docModel/markdown";

function createMathEditor(content: unknown = "<p></p>") {
  return new Editor({
    extensions: [StarterKit, MathBlock, MathInline, MathShortcuts],
    content: content as never,
  });
}

function triggerTextInput(editor: Editor, text: string): boolean {
  const { from, to } = editor.state.selection;
  let handled = false;
  editor.view.someProp("handleTextInput", (fn) => {
    if (fn(editor.view, from, to, text)) {
      handled = true;
      return true;
    }
    return false;
  });
  return handled;
}

describe("matchInlineMathBeforeDollar", () => {
  it("노션 스타일 $$...$$ 와 마크다운 스타일 $...$ 를 인식한다", () => {
    expect(matchInlineMathBeforeDollar("$$E = mc^2$")).toEqual({
      rawLength: 11,
      latex: "E = mc^2",
    });
    expect(matchInlineMathBeforeDollar("값은 $$x^2$")).toEqual({
      rawLength: 6,
      latex: "x^2",
    });
    expect(matchInlineMathBeforeDollar("식 $a+b")).toEqual({
      rawLength: 4,
      latex: "a+b",
    });
  });

  it("$$x^2 입력 중 첫 번째 닫는 $ 에서는 조기 변환하지 않는다", () => {
    expect(matchInlineMathBeforeDollar("$$x^2")).toBeNull();
    expect(matchInlineMathBeforeDollar("안녕 $$x^2")).toBeNull();
  });

  it("통화 표기·공백·이스케이프에는 오발동하지 않는다", () => {
    expect(matchInlineMathBeforeDollar("$10 ~ ")).toBeNull();
    expect(matchInlineMathBeforeDollar("$10~")).toBeNull();
    expect(matchInlineMathBeforeDollar("$10-")).toBeNull();
    expect(matchInlineMathBeforeDollar("$ a+b")).toBeNull();
    expect(matchInlineMathBeforeDollar("$a+b ")).toBeNull();
    expect(matchInlineMathBeforeDollar("\\$x+y")).toBeNull();
  });
});

describe("MathBlock / MathInline / MathShortcuts 통합", () => {
  it("커맨드로 블록 수식과 인라인 수식을 삽입한다", () => {
    const editor = createMathEditor();
    editor.commands.insertMathBlock("E = mc^2", { openEditor: false });
    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "mathBlock",
      attrs: { latex: "E = mc^2" },
    });

    editor.commands.setContent("<p>공식: </p>");
    editor.commands.focus("end");
    editor.commands.insertMathInline("\\alpha + \\beta", { openEditor: false });
    const para = editor.getJSON().content?.[0];
    expect(para?.content?.some((n) => n.type === "mathInline" && n.attrs?.latex === "\\alpha + \\beta")).toBe(
      true,
    );
    editor.destroy();
  });

  it("빈 문단에서 $$ 뒤 Space 또는 Enter 입력 시 블록 수식으로 변환한다", () => {
    const editor = createMathEditor("<p>$$</p>");
    editor.commands.focus("end");
    expect(triggerTextInput(editor, " ")).toBe(true);
    expect(editor.getJSON().content?.[0]?.type).toBe("mathBlock");
    editor.destroy();

    const editor2 = createMathEditor("<p>$$</p>");
    editor2.commands.focus("end");
    let keyHandled = false;
    editor2.view.someProp("handleKeyDown", (fn) => {
      if (fn(editor2.view, new KeyboardEvent("keydown", { key: "Enter", cancelable: true }))) {
        keyHandled = true;
        return true;
      }
      return false;
    });
    expect(keyHandled).toBe(true);
    expect(editor2.getJSON().content?.[0]?.type).toBe("mathBlock");
    editor2.destroy();
  });

  it("본문 중 $$수식$$ 과 $수식$ 을 인라인 수식으로 변환하고 코드 블록 안에서는 무시한다", () => {
    const editor = createMathEditor("<p>결과 $$x^2+1$</p>");
    editor.commands.focus("end");
    expect(triggerTextInput(editor, "$")).toBe(true);
    const para = editor.getJSON().content?.[0];
    expect(para?.content).toEqual([
      { type: "text", text: "결과 " },
      { type: "mathInline", attrs: { latex: "x^2+1" } },
    ]);

    editor.commands.setContent("<pre><code>$x^2</code></pre>");
    editor.commands.focus("end");
    expect(triggerTextInput(editor, "$")).toBe(false);
    editor.destroy();
  });

  it("마크다운 내보내기/가져오기 및 QFM 라운드트립이 수식을 보존한다", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "인라인 " },
            { type: "mathInline", attrs: { latex: "a^2 + b^2 = c^2" } },
          ],
        },
        {
          type: "mathBlock",
          attrs: { latex: "\\int_0^1 x^2 dx = \\frac{1}{3}" },
        },
      ],
    };

    const md = pageDocToMarkdown(doc);
    expect(md).toContain("$a^2 + b^2 = c^2$");
    expect(md).toContain("$$\n\\int_0^1 x^2 dx = \\frac{1}{3}\n$$");

    const parsed = notionMarkdownToDoc(md);
    expect(parsed.content?.[0]?.content).toContainEqual({
      type: "mathInline",
      attrs: { latex: "a^2 + b^2 = c^2" },
    });
    expect(parsed.content?.[1]).toEqual({
      type: "mathBlock",
      attrs: { latex: "\\int_0^1 x^2 dx = \\frac{1}{3}" },
    });

    const qfm = docToQfm(doc);
    const back = qfmToDoc(qfm);
    expect(back.content?.[0]?.content).toContainEqual({
      type: "mathInline",
      attrs: { latex: "a^2 + b^2 = c^2" },
    });
    expect(back.content?.[1]).toEqual({
      type: "mathBlock",
      attrs: { latex: "\\int_0^1 x^2 dx = \\frac{1}{3}" },
    });
  });
});
