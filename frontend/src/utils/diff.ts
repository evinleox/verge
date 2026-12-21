export interface DiffOp {
  type: 'eq' | 'del' | 'add';
  leftNum: number | null;
  rightNum: number | null;
  left: string | null;
  right: string | null;
}

export interface SplitCell {
  num: number;
  text: string;
  type: 'eq' | 'del' | 'add';
}

export interface SplitRow {
  left: SplitCell | null;
  right: SplitCell | null;
}

export function computeDiff(baseLines: string[], headLines: string[]): DiffOp[] {
  const m = baseLines.length;
  const n = headLines.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (baseLines[i] === headLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (baseLines[i] === headLines[j]) {
      ops.push({ type: 'eq', leftNum: i + 1, rightNum: j + 1, left: baseLines[i], right: headLines[j] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'del', leftNum: i + 1, rightNum: null, left: baseLines[i], right: null });
      i++;
    } else {
      ops.push({ type: 'add', leftNum: null, rightNum: j + 1, left: null, right: headLines[j] });
      j++;
    }
  }
  while (i < m) {
    ops.push({ type: 'del', leftNum: i + 1, rightNum: null, left: baseLines[i], right: null });
    i++;
  }
  while (j < n) {
    ops.push({ type: 'add', leftNum: null, rightNum: j + 1, left: null, right: headLines[j] });
    j++;
  }
  return ops;
}

export function buildSplitRows(ops: DiffOp[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let idx = 0;
  while (idx < ops.length) {
    if (ops[idx].type === 'eq') {
      rows.push({
        left: { num: ops[idx].leftNum!, text: ops[idx].left!, type: 'eq' },
        right: { num: ops[idx].rightNum!, text: ops[idx].right!, type: 'eq' },
      });
      idx++;
    } else {
      const dels: DiffOp[] = [];
      const adds: DiffOp[] = [];
      while (idx < ops.length && ops[idx].type !== 'eq') {
        if (ops[idx].type === 'del') dels.push(ops[idx]);
        else adds.push(ops[idx]);
        idx++;
      }
      const maxLen = Math.max(dels.length, adds.length);
      for (let k = 0; k < maxLen; k++) {
        rows.push({
          left: dels[k] ? { num: dels[k].leftNum!, text: dels[k].left!, type: 'del' } : null,
          right: adds[k] ? { num: adds[k].rightNum!, text: adds[k].right!, type: 'add' } : null,
        });
      }
    }
  }
  return rows;
}
