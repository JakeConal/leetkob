import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const design = readFileSync(new URL("../DESIGN.md", import.meta.url), "utf8").replace(
  /\r\n/g,
  "\n",
);
const css = readFileSync(new URL("../app/design-tokens.css", import.meta.url), "utf8");
const sidecar = JSON.parse(
  readFileSync(new URL("../.impeccable/design.json", import.meta.url), "utf8"),
) as {
  schemaVersion: number;
  designMdFingerprint: { algorithm: string; normalization: string; digest: string };
  extensions: {
    colorMeta: Record<string, { canonical: string; tonalRamp: string[] }>;
    typographyMeta: Record<string, unknown>;
  };
  components: { name: string; refersTo?: string; html: string; css: string }[];
  narrative: { northStar: string; overview: string; keyCharacteristics: string[] };
};

test("canonical design colors, CSS values and sidecar color metadata agree", () => {
  const colors = design.split("\ncolors:")[1]?.split("\ntypography:")[0] ?? "";
  const entries = [...colors.matchAll(/^ {2}([\w-]+): "(#[\da-f]{6})"$/gm)];
  assert.ok(entries.length >= 20);
  assert.deepEqual(
    Object.keys(sidecar.extensions.colorMeta).sort(),
    entries.map((entry) => entry[1]).sort(),
  );
  for (const [, key, value] of entries) {
    assert.ok(key && value);
    assert.ok(css.includes(`--lk-${key}: ${value};`), key);
    const meta = sidecar.extensions.colorMeta[key];
    assert.ok(meta, key);
    assert.equal(meta.canonical, value, key);
    assert.equal(meta.tonalRamp.length, 8, key);
    assert.ok(
      meta.tonalRamp.every((color) => /^oklch\(/.test(color)),
      key,
    );
  }
  const typography = design.split("\ntypography:")[1]?.split("\nrounded:")[0] ?? "";
  assert.deepEqual(
    Object.keys(sidecar.extensions.typographyMeta).sort(),
    [...typography.matchAll(/^ {2}([\w-]+):$/gm)].map((entry) => entry[1]).sort(),
  );
});

test("canonical sections and component sidecar previews are complete and self-contained", () => {
  const headings = [...design.matchAll(/^## (.+)$/gm)].map((entry) => entry[1]);
  assert.deepEqual(headings, [
    "Overview",
    "Colors",
    "Typography",
    "Layout",
    "Elevation & Depth",
    "Shapes",
    "Components",
    "Do's and Don'ts",
  ]);
  assert.equal(sidecar.schemaVersion, 2);
  assert.equal(sidecar.designMdFingerprint.algorithm, "sha256");
  assert.equal(sidecar.designMdFingerprint.normalization, "lf-v1");
  assert.equal(
    sidecar.designMdFingerprint.digest,
    createHash("sha256").update(design).digest("hex"),
  );
  assert.ok(design.includes(`Creative North Star: "${sidecar.narrative.northStar}"`));
  assert.ok(design.includes(sidecar.narrative.overview.replace(/\r\n/g, "\n")));
  for (const item of sidecar.narrative.keyCharacteristics) assert.ok(design.includes(item));
  assert.ok(sidecar.components.length >= 5 && sidecar.components.length <= 10);
  assert.equal(
    new Set(sidecar.components.map((component) => component.name)).size,
    sidecar.components.length,
  );
  const components = design.split("\ncomponents:")[1]?.split("\n---")[0] ?? "";
  for (const { name, refersTo, html, css: previewCss } of sidecar.components) {
    if (refersTo) assert.ok(components.includes(`  ${refersTo}:`), name);
    assert.ok(html.startsWith('<div class="ds-preview">'), name);
    assert.doesNotMatch(html, /<script\b|\bsrc\s*=/i, name);
    assert.doesNotMatch(previewCss, /@import\b|url\(/i, name);
    for (const [, classes] of html.matchAll(/class="([^"]+)"/g)) {
      assert.ok(classes, name);
      assert.ok(
        classes.split(/\s+/).every((className) => className.startsWith("ds-")),
        name,
      );
    }
    for (const [, variable] of previewCss.matchAll(/var\((--lk-[\w-]+)/g)) {
      assert.ok(previewCss.includes(`${variable}:`), `${name}: ${variable}`);
    }
  }
});
