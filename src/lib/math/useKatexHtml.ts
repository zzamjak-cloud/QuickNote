// KaTeX 지연 로드 + LaTeX → HTML 변환 훅.
// 첫 수식 노드가 마운트될 때만 KaTeX 를 동적 로드하며, 로드 완료 후에는 동기 렌더한다.

import { useEffect, useMemo, useState } from "react";
import { getKatexSync, loadKatex, renderLatexToHtml } from "./katexLoader";

export function useKatexHtml(latex: string, displayMode: boolean): {
  html: string | null;
  ready: boolean;
} {
  const [ready, setReady] = useState(() => getKatexSync() !== null);

  useEffect(() => {
    if (ready) return;
    let cancelled = false;
    void loadKatex()
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch(() => {
        // KaTeX 로드 실패 시 원문 LaTeX 폴백 표시
      });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  const html = useMemo(() => {
    if (!ready) return null;
    const katex = getKatexSync();
    if (!katex) return null;
    if (!latex.trim()) return "";
    return renderLatexToHtml(katex, latex, displayMode);
  }, [latex, displayMode, ready]);

  return { html, ready };
}
