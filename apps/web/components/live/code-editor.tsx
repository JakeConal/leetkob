import { Fragment, useEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";

import { highlightCpp } from "../../lib/cpp-highlight";

export const MAX_SOURCE_BYTES = 65_536;

export function CodeEditor({
  source,
  onChange,
  sourceRef,
  tooLarge,
  readOnly,
}: {
  readonly source: string;
  readonly onChange: (source: string) => void;
  readonly sourceRef: RefObject<HTMLTextAreaElement | null>;
  readonly tooLarge: boolean;
  readonly readOnly: boolean;
}) {
  const highlight = useRef<HTMLElement>(null);
  const gutter = useRef<HTMLPreElement>(null);
  const tokens = useMemo(() => (tooLarge ? [] : highlightCpp(source)), [source, tooLarge]);
  const lineCount = source.slice(0, MAX_SOURCE_BYTES).split("\n").length;
  const lineNumbers = useMemo(
    () => Array.from({ length: lineCount }, (_, index) => index + 1).join("\n"),
    [lineCount],
  );

  function syncScroll({ scrollLeft, scrollTop }: HTMLTextAreaElement) {
    if (highlight.current) {
      highlight.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
    }
    if (gutter.current) gutter.current.style.transform = `translateY(${-scrollTop}px)`;
  }

  useEffect(() => {
    if (sourceRef.current) syncScroll(sourceRef.current);
  }, [source, sourceRef]);

  return (
    <div className="code-editor">
      <div className="line-numbers" aria-hidden="true">
        <pre ref={gutter}>{lineNumbers}</pre>
      </div>
      <div className="code-editor-input" data-highlighted={tokens.length > 0}>
        <pre className="code-editor-highlight" aria-hidden="true">
          <code ref={highlight}>
            {tokens.map(({ text, offset, kind }) =>
              kind === undefined ? (
                <Fragment key={offset}>{text}</Fragment>
              ) : (
                <span key={offset} className={`code-token--${kind}`}>
                  {text}
                </span>
              ),
            )}
          </code>
        </pre>
        <textarea
          ref={sourceRef}
          id="submission-source"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          required
          readOnly={readOnly}
          value={source}
          onChange={(event) => onChange(event.target.value)}
          onScroll={(event) => syncScroll(event.currentTarget)}
          placeholder="// Write or paste your C++17 solution here."
          aria-invalid={tooLarge || undefined}
          aria-describedby="submission-source-hint submission-source-size"
        />
      </div>
    </div>
  );
}
