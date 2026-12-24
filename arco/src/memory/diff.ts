interface Op {
  tag: " " | "-" | "+";
  line: string;
}

/** Escape C0 control chars, DEL and ESC (keep tab) so a diff can't rewrite the terminal. */
function escapeControls(line: string): string {
  let out = "";
  for (const char of line) {
    const code = char.charCodeAt(0);
    const isControl = code <= 0x08 || (code >= 0x0b && code <= 0x1f) || code === 0x7f;
    out += isControl ? `\\x${code.toString(16).padStart(2, "0")}` : char;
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
