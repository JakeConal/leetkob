import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const stylesheet = readFileSync(new URL("../app/design-tokens.css", import.meta.url), "utf8");
const colors = new Map(
  [...stylesheet.matchAll(/(--lk-[a-z-]+):\s*(#[\da-f]{6});/gi)].map((match) => [
    match[1]!,
    match[2]!.toLowerCase(),
  ]),
);

function color(name: string): string {
  const value = colors.get(`--lk-${name}`);
  assert.ok(value, `Missing explicit color token: ${name}`);
  return value;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((offset) => {
    const srgb = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(foreground: string, background: string): number {
  const a = luminance(color(foreground));
  const b = luminance(color(background));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test("the approved palette remains recognizable across public and assessment surfaces", () => {
  assert.equal(color("canvas"), "#fafbfc");
  assert.equal(color("surface"), "#ffffff");
  assert.equal(color("ink"), "#162039");
  assert.equal(color("primary"), "#3658cf");
  assert.equal(color("muted"), "#56637a");
  assert.equal(color("surface-subtle"), "#eaeff7");
  assert.notEqual(color("primary"), color("danger"));
});

test("shared text, action and assessment pairs meet normal-text contrast", () => {
  const pairs = [
    ["ink", "canvas"],
    ["ink", "surface"],
    ["ink", "surface-subtle"],
    ["muted", "canvas"],
    ["muted", "surface"],
    ["muted", "surface-subtle"],
    ["ink", "selection"],
    ["primary", "primary-soft"],
    ["primary", "surface"],
    ["on-primary", "primary"],
    ["on-primary", "primary-hover"],
    ["on-primary", "primary-pressed"],
    ...["success", "warning", "info", "danger", "neutral"].flatMap((status) => [
      [status, `${status}-soft`],
      [status, "surface"],
    ]),
    ...["directive", "keyword", "number", "string", "property"].flatMap((syntax) => [
      [`syntax-${syntax}`, "surface"],
      [`syntax-${syntax}`, "surface-code"],
      [`syntax-${syntax}`, "surface-subtle"],
    ]),
  ] as const;
  for (const [foreground, background] of pairs) {
    const ratio = contrast(foreground!, background!);
    assert.ok(ratio >= 4.5, `${foreground} on ${background}: ${ratio.toFixed(2)}:1`);
  }
});

test("focus and interactive boundaries meet non-text contrast against working surfaces", () => {
  for (const foreground of ["focus", "control-border"]) {
    for (const background of ["canvas", "surface", "surface-subtle"]) {
      const ratio = contrast(foreground, background);
      assert.ok(ratio >= 3, `${foreground} on ${background}: ${ratio.toFixed(2)}:1`);
    }
  }
});

test("shared dimensions and reduced-motion feedback are explicit", () => {
  assert.match(stylesheet, /--lk-control-height:\s*44px;/);
  assert.match(stylesheet, /--lk-control-height-comfortable:\s*48px;/);
  assert.match(
    stylesheet,
    /@media\s*\(prefers-reduced-motion: reduce\)\s*\{\s*:root\s*\{\s*--lk-duration-feedback:\s*0s;/,
  );
});
