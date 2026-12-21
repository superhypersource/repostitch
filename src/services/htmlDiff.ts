export type DiffLineKind = 'context' | 'added' | 'removed';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
  oldLineNumber: number | null;
  newLineNumber: number | null;
}

export interface HtmlDiffResult {
  lines: DiffLine[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
}

const MAX_LCS_CELLS = 400_000;

function splitLines(text: string): string[] {
  if (!text) return [];
  return text.replace(/\r\n/g, '\n').split('\n');
}

function buildResult(lines: DiffLine[]): HtmlDiffResult {
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;
  for (const line of lines) {
    if (line.kind === 'added') addedCount += 1;
    else if (line.kind === 'removed') removedCount += 1;
    else unchangedCount += 1;
  }
  return { lines, addedCount, removedCount, unchangedCount };
}

/**
 * Lightweight pure-TypeScript line-level diff helper for comparing consecutive
 * StitchHtmlVersion snapshots without external dependencies.
 */
export function computeLineDiff(previousText: string, nextText: string): HtmlDiffResult {
  const oldLines = splitLines(previousText);
  const newLines = splitLines(nextText);

  if (oldLines.length === 0 && newLines.length === 0) {
    return { lines: [], addedCount: 0, removedCount: 0, unchangedCount: 0 };
  }

  // Trim shared prefix
  let prefix = 0;
  const minLen = Math.min(oldLines.length, newLines.length);
  while (prefix < minLen && oldLines[prefix] === newLines[prefix]) {
    prefix += 1;
  }

  // Trim shared suffix
  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (oldEnd > prefix && newEnd > prefix && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd -= 1;
    newEnd -= 1;
  }

  const result: DiffLine[] = [];

  for (let i = 0; i < prefix; i += 1) {
    result.push({
      kind: 'context',
      text: oldLines[i],
      oldLineNumber: i + 1,
      newLineNumber: i + 1,
    });
  }

  const midOld = oldLines.slice(prefix, oldEnd);
  const midNew = newLines.slice(prefix, newEnd);
  const m = midOld.length;
  const n = midNew.length;

  if (m === 0) {
    for (let j = 0; j < n; j += 1) {
      result.push({
        kind: 'added',
        text: midNew[j],
        oldLineNumber: null,
        newLineNumber: prefix + j + 1,
      });
    }
  } else if (n === 0) {
    for (let i = 0; i < m; i += 1) {
      result.push({
        kind: 'removed',
        text: midOld[i],
        oldLineNumber: prefix + i + 1,
        newLineNumber: null,
      });
    }
  } else if (m * n <= MAX_LCS_CELLS) {
    // Exact LCS dynamic programming on the changed middle window
    const cols = n + 1;
    const dp = new Int32Array((m + 1) * cols);

    for (let i = m - 1; i >= 0; i -= 1) {
      const rowOffset = i * cols;
      const nextRowOffset = (i + 1) * cols;
      for (let j = n - 1; j >= 0; j -= 1) {
        if (midOld[i] === midNew[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
        } else {
          const down = dp[nextRowOffset + j];
          const right = dp[rowOffset + j + 1];
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midOld[i] === midNew[j]) {
        result.push({
          kind: 'context',
          text: midOld[i],
          oldLineNumber: prefix + i + 1,
          newLineNumber: prefix + j + 1,
        });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
        result.push({
          kind: 'removed',
          text: midOld[i],
          oldLineNumber: prefix + i + 1,
          newLineNumber: null,
        });
        i += 1;
      } else {
        result.push({
          kind: 'added',
          text: midNew[j],
          oldLineNumber: null,
          newLineNumber: prefix + j + 1,
        });
        j += 1;
      }
    }

    while (i < m) {
      result.push({
        kind: 'removed',
        text: midOld[i],
        oldLineNumber: prefix + i + 1,
        newLineNumber: null,
      });
      i += 1;
    }

    while (j < n) {
      result.push({
        kind: 'added',
        text: midNew[j],
        oldLineNumber: null,
        newLineNumber: prefix + j + 1,
      });
      j += 1;
    }
  } else {
    // Bounded linear fallback for very large files to keep UI responsive
    const newIndexMap = new Map<string, number[]>();
    for (let j = 0; j < n; j += 1) {
      const bucket = newIndexMap.get(midNew[j]);
      if (bucket) {
        if (bucket.length < 16) bucket.push(j);
      } else {
        newIndexMap.set(midNew[j], [j]);
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midOld[i] === midNew[j]) {
        result.push({
          kind: 'context',
          text: midOld[i],
          oldLineNumber: prefix + i + 1,
          newLineNumber: prefix + j + 1,
        });
        i += 1;
        j += 1;
        continue;
      }
      const candidates = newIndexMap.get(midOld[i]);
      const matchJ = candidates?.find((idx) => idx >= j && idx - j <= 32);
      if (matchJ !== undefined) {
        while (j < matchJ) {
          result.push({
            kind: 'added',
            text: midNew[j],
            oldLineNumber: null,
            newLineNumber: prefix + j + 1,
          });
          j += 1;
        }
      } else {
        result.push({
          kind: 'removed',
          text: midOld[i],
          oldLineNumber: prefix + i + 1,
          newLineNumber: null,
        });
        i += 1;
      }
    }

    while (i < m) {
      result.push({
        kind: 'removed',
        text: midOld[i],
        oldLineNumber: prefix + i + 1,
        newLineNumber: null,
      });
      i += 1;
    }
    while (j < n) {
      result.push({
        kind: 'added',
        text: midNew[j],
        oldLineNumber: null,
        newLineNumber: prefix + j + 1,
      });
      j += 1;
    }
  }

  for (let k = 0; k < oldLines.length - oldEnd; k += 1) {
    result.push({
      kind: 'context',
      text: oldLines[oldEnd + k],
      oldLineNumber: oldEnd + k + 1,
      newLineNumber: newEnd + k + 1,
    });
  }

  return buildResult(result);
}
