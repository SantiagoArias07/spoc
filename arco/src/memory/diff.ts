interface Op {
  tag: " " | "-" | "+";
  line: string;
}

/**
 * Escape anything that could rewrite the terminal or reorder text visually: C0 controls,
 * DEL, ESC (keeping tab), the C1 range, and the bidi overrides/isolates. These are what let
 * a crafted note hide or disguise what is being approved.
 */
function escapeControls(line: string): string {
  let out = "";
  for (const char of line) {
    const code = char.codePointAt(0) ?? 0;
    const dangerous =
      code <= 0x08 ||
      (code >= 0x0b && code <= 0x1f) ||
      code === 0x7f ||
      (code >= 0x80 && code <= 0x9f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069);
    if (!dangerous) {
      out += char;
    } else {
      out +=
        code <= 0xff
          ? `\\x${code.toString(16).padStart(2, "0")}`
          : `\\u${code.toString(16).padStart(4, "0")}`;
    }
  }
  return out;
}

/** Longest-common-subsequence line diff, walked into context/-/+ operations. */
function diffLines(a: string[], b: string[]): Op[] {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const row = dp[i] ?? [];
      row[j] =
        a[i] === b[j]
          ? (dp[i + 1]?.[j + 1] ?? 0) + 1
          : Math.max(dp[i + 1]?.[j] ?? 0, dp[i]?.[j + 1] ?? 0);
    }
  }

  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ tag: " ", line: a[i] ?? "" });
      i++;
      j++;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      ops.push({ tag: "-", line: a[i] ?? "" });
      i++;
    } else {
      ops.push({ tag: "+", line: b[j] ?? "" });
      j++;
    }
  }
  while (i < n) ops.push({ tag: "-", line: a[i++] ?? "" });
  while (j < m) ops.push({ tag: "+", line: b[j++] ?? "" });
  return ops;
}

/**
 * A complete, positional line diff. Unlike a set comparison, moving a line shows as a
 * removal and an addition; unlike a truncated summary, every changed line is shown; and
 * control characters are escaped so the output cannot manipulate the terminal.
 */
export function unifiedDiff(before: string, after: string): string {
  return diffLines(before.split("\n"), after.split("\n"))
    .map((op) => `${op.tag} ${escapeControls(op.line)}`)
    .join("\n");
}
