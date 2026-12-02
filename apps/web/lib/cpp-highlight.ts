type CppTokenKind = "comment" | "directive" | "keyword" | "number" | "string";

interface CppToken {
  readonly text: string;
  readonly offset: number;
  readonly kind?: CppTokenKind;
}

const styledGroups = ["comment", "directive", "string", "number"] as const;
const keywords = new Set(
  (
    "alignas alignof and and_eq asm auto bitand bitor bool break case catch char char16_t char32_t " +
    "class compl const constexpr const_cast continue decltype default delete do double dynamic_cast " +
    "else enum explicit export extern false float for friend goto if inline int long mutable namespace " +
    "new noexcept not not_eq nullptr operator or or_eq private protected public register " +
    "reinterpret_cast return short signed sizeof static static_assert static_cast struct switch " +
    "template this thread_local throw true try typedef typeid typename union unsigned using virtual " +
    "void volatile wchar_t while xor xor_eq"
  ).split(" "),
);

const lexemes = new RegExp(
  [
    /(?<comment>\/\*[\s\S]*?(?:\*\/|$(?![\s\S]))|\/\/(?:[^\n\\]|\\[\s\S]?)*)/,
    /(?<directive>^[\t ]*#[\t ]*[a-zA-Z_]\w*(?:[\t ]*<[^>\n]*>)?)/,
    /(?<string>(?:u8|[uUL])?(?:R"(?<delimiter>[^\s()\\]{0,16})\([\s\S]*?(?:\)\k<delimiter>"|$(?![\s\S]))|"(?:[^"\\\n]|\\[\s\S]?)*"?|'(?:[^'\\\n]|\\[\s\S]?)*'?))/,
    /(?<number>(?:\d|\.\d)(?:[\w.]|'\w|(?<=[eEpP])[+-])*)/,
    /[a-zA-Z_]\w*/,
  ]
    .map((expression) => expression.source)
    .join("|"),
  "gm",
);

/** Breaks editor text into display spans without interpreting or executing it. */
export function highlightCpp(source: string): CppToken[] {
  const tokens: CppToken[] = [];
  let offset = 0;
  for (const match of source.matchAll(lexemes)) {
    const text = match[0];
    const index = match.index;
    const groups = match.groups;
    const kind =
      styledGroups.find((group) => groups?.[group] !== undefined) ??
      (keywords.has(text) ? "keyword" : undefined);
    if (kind === undefined) continue;
    if (index > offset) tokens.push({ text: source.slice(offset, index), offset });
    tokens.push({ text, offset: index, kind });
    offset = index + text.length;
  }
  if (offset < source.length) tokens.push({ text: source.slice(offset), offset });
  return tokens;
}
