// KaTeX 지연 로더 — 수식 노드가 실제 마운트될 때만 katex JS + CSS 를 동적 로드한다.
// vite.config.ts 의 manualChunks 에 katex 를 넣지 않아야 초기 번들에서 자연 분리된다.

type KatexModule = typeof import("katex").default;

let cachedKatex: KatexModule | null = null;
let loadingPromise: Promise<KatexModule> | null = null;

/** 이미 로드된 KaTeX 인스턴스를 동기 반환(미로드 시 null). */
export function getKatexSync(): KatexModule | null {
  return cachedKatex;
}

/** KaTeX 모듈과 스타일시트를 1회만 동적 로드한다. */
export function loadKatex(): Promise<KatexModule> {
  if (cachedKatex) return Promise.resolve(cachedKatex);
  if (!loadingPromise) {
    loadingPromise = Promise.all([
      import("katex"),
      import("katex/dist/katex.min.css"),
    ])
      .then(([mod]) => {
        const instance = (mod.default ?? mod) as KatexModule;
        cachedKatex = instance;
        return instance;
      })
      .catch((err) => {
        loadingPromise = null;
        throw err;
      });
  }
  return loadingPromise;
}

/**
 * LaTeX 문자열을 안전한 KaTeX HTML 문자열로 렌더링한다.
 * - `trust: false`: 임의 URL/HTML 명령(\href, \htmlClass 등) 차단(XSS 방어).
 * - `throwOnError: false`: 문법 오류가 있어도 에디터 크래시 없이 오류 토큰을 붉게 표시.
 */
export function renderLatexToHtml(
  katex: KatexModule,
  latex: string,
  displayMode: boolean,
): string {
  const trimmed = latex.trim();
  if (!trimmed) return "";
  return katex.renderToString(trimmed, {
    displayMode,
    throwOnError: false,
    strict: false,
    trust: false,
    output: "htmlAndMathml",
    errorColor: "#ef4444",
  });
}
