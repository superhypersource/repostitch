import { describe, expect, it } from 'vitest';
import { computeLineDiff } from './htmlDiff';

describe('computeLineDiff', () => {
  it('returns empty diff for two empty strings', () => {
    const result = computeLineDiff('', '');
    expect(result.lines).toEqual([]);
    expect(result.addedCount).toBe(0);
    expect(result.removedCount).toBe(0);
    expect(result.unchangedCount).toBe(0);
  });

  it('marks all lines as context when inputs are identical', () => {
    const html = '<!DOCTYPE html>\n<html>\n<body>Hello</body>\n</html>';
    const result = computeLineDiff(html, html);
    expect(result.addedCount).toBe(0);
    expect(result.removedCount).toBe(0);
    expect(result.unchangedCount).toBe(4);
    expect(result.lines.every((l) => l.kind === 'context')).toBe(true);
    expect(result.lines[0]).toEqual({
      kind: 'context',
      text: '<!DOCTYPE html>',
      oldLineNumber: 1,
      newLineNumber: 1,
    });
  });

  it('detects added, removed, and unchanged lines with accurate line numbers', () => {
    const v1 = [
      '<!DOCTYPE html>',
      '<html>',
      '  <body>',
      '    <h1>Old Title</h1>',
      '    <p>Keep me</p>',
      '  </body>',
      '</html>',
    ].join('\n');

    const v2 = [
      '<!DOCTYPE html>',
      '<html>',
      '  <body>',
      '    <h1>New Title</h1>',
      '    <section id="pricing">Pro $19</section>',
      '    <p>Keep me</p>',
      '  </body>',
      '</html>',
    ].join('\n');

    const result = computeLineDiff(v1, v2);
    expect(result.removedCount).toBe(1);
    expect(result.addedCount).toBe(2);
    expect(result.unchangedCount).toBe(6);

    const removed = result.lines.find((l) => l.kind === 'removed');
    expect(removed).toEqual({
      kind: 'removed',
      text: '    <h1>Old Title</h1>',
      oldLineNumber: 4,
      newLineNumber: null,
    });

    const added = result.lines.filter((l) => l.kind === 'added');
    expect(added.map((l) => l.text)).toEqual([
      '    <h1>New Title</h1>',
      '    <section id="pricing">Pro $19</section>',
    ]);
    expect(added.map((l) => l.newLineNumber)).toEqual([4, 5]);
  });
});
