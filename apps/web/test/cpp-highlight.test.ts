import assert from "node:assert/strict";
import test from "node:test";

import { highlightCpp } from "../lib/cpp-highlight.js";
import { highlightJson, splitSyntaxLines } from "../lib/syntax-tokens.js";

test("C++ display tokens preserve source bytes and offsets without interpreting markup", () => {
  for (const source of [
    "",
    "plain_identifier \t\n",
    "#include <iostream>\r\nint main() { return 0; }\r\n",
    '// é 😀 <script>alert("not executed")</script>\n',
    'const char* value = "<img src=x onerror=alert(1)>";',
  ]) {
    const tokens = highlightCpp(source);
    assert.equal(tokens.map((token) => token.text).join(""), source);
    let offset = 0;
    for (const token of tokens) {
      assert.equal(token.offset, offset);
      offset += token.text.length;
    }
  }
});

test("C++ display tokens distinguish directives, comments, literals and keywords", () => {
  const tokens = highlightCpp(
    '#include <iostream>\n// return 99\nint main() { auto text = "for 42"; return 0; }\n',
  );
  const styled = tokens.filter((token) => token.kind !== undefined);
  assert.deepEqual(
    styled.map(({ text, kind }) => ({ text, kind })),
    [
      { text: "#include <iostream>", kind: "directive" },
      { text: "// return 99", kind: "comment" },
      { text: "int", kind: "keyword" },
      { text: "auto", kind: "keyword" },
      { text: '"for 42"', kind: "string" },
      { text: "return", kind: "keyword" },
      { text: "0", kind: "number" },
    ],
  );
});

test("incomplete and raw multiline C++ literals remain display text", () => {
  for (const source of [
    'R"tag(first\n"quoted" 42\nlast)tag"',
    '"unfinished',
    "/* unfinished\nreturn 42",
  ]) {
    const tokens = highlightCpp(source);
    assert.equal(tokens.map((token) => token.text).join(""), source);
    assert.equal(tokens.length, 1);
    assert.equal(tokens[0]?.kind, source.startsWith("/*") ? "comment" : "string");
  }
});

test("numbered code lines preserve multiline highlighting, blank lines, and source text", () => {
  const source = '/* first\n\nlast */\nconst auto value = R"(one\n42)";\n';
  const lines = splitSyntaxLines(highlightCpp(source));
  assert.deepEqual(
    lines.map((line) => line.map((token) => token.text).join("")),
    source.split("\n"),
  );
  assert.equal(lines[2]?.[0]?.kind, "comment");
  assert.equal(lines[4]?.[0]?.kind, "string");
});

test("JSON display tokens separate property names and literals while preserving escapes", () => {
  const example = String.raw`{"input": "4\n9 1", "sample": true, "deduction": 3}`;
  const tokens = highlightJson(example);
  assert.equal(tokens.map((token) => token.text).join(""), example);
  assert.deepEqual(
    tokens.filter((token) => token.kind).map(({ kind }) => kind),
    ["property", "string", "property", "keyword", "property", "number"],
  );
});
