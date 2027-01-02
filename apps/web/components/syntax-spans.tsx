import { Fragment } from "react";

import type { SyntaxToken } from "../lib/syntax-tokens.js";

export function SyntaxSpans({ tokens }: { readonly tokens: readonly SyntaxToken[] }) {
  return tokens.map(({ text, offset, kind }) =>
    kind === undefined ? (
      <Fragment key={offset}>{text}</Fragment>
    ) : (
      <span key={offset} className={`code-token--${kind}`}>
        {text}
      </span>
    ),
  );
}
