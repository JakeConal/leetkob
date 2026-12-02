import assert from "node:assert/strict";
import test from "node:test";

import { highlightCpp } from "../lib/cpp-highlight.js";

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
