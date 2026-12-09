export interface SyntaxToken {
  readonly text: string;
  readonly offset: number;
  readonly kind?: "comment" | "directive" | "keyword" | "number" | "string" | "property";
}

const jsonLexemes =
  /(?<property>"(?:\\.|[^"\\])*"(?=\s*:))|(?<string>"(?:\\.|[^"\\])*")|(?<number>-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(?<keyword>\b(?:true|false|null)\b)/g;

/** Colors JSON examples without interpreting or reformatting their contents. */
export function highlightJson(source: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let offset = 0;
  for (const match of source.matchAll(jsonLexemes)) {
    const index = match.index;
    const text = match[0];
    const kind = (["property", "string", "number", "keyword"] as const).find(
      (group) => match.groups?.[group] !== undefined,
    );
    if (kind === undefined) continue;
    if (offset < index) tokens.push({ text: source.slice(offset, index), offset });
    tokens.push({ text, offset: index, kind });
    offset = index + text.length;
  }
  if (offset < source.length) tokens.push({ text: source.slice(offset), offset });
  return tokens;
}

/** Keeps syntax colors across lines of the same comment, string, or directive. */
export function splitSyntaxLines(tokens: readonly SyntaxToken[]): SyntaxToken[][] {
  let line: SyntaxToken[] = [];
  const lines = [line];
  for (const token of tokens) {
    let offset = token.offset;
    for (const [index, text] of token.text.split("\n").entries()) {
      if (index > 0) {
        line = [];
        lines.push(line);
      }
      if (text !== "") line.push({ ...token, text, offset });
      offset += text.length + 1;
    }
  }
  return lines;
}
