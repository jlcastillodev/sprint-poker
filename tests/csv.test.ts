import { describe, expect, it } from 'vitest';
import { buildCsv, escapeCell } from '@/lib/csv';

describe('buildCsv', () => {
  it('writes a header only for an empty history', () => {
    expect(buildCsv([])).toBe('Round,Story,Participant,Vote,Average,Consensus');
  });

  it('writes one row per vote and escapes special characters', () => {
    const csv = buildCsv([
      {
        story: 'Login, "SSO"',
        votes: [
          { name: 'Ada', vote: '5' },
          { name: 'Grace\nHopper', vote: '8' },
        ],
        average: 6.5,
        consensus: false,
      },
      { story: '', votes: [{ name: 'Ada', vote: 'M' }], average: null, consensus: false },
    ]);
    expect(csv.split('\n').slice(0, 1)).toEqual(['Round,Story,Participant,Vote,Average,Consensus']);
    expect(csv).toContain('1,"Login, ""SSO""",Ada,5,6.5,no');
    expect(csv).toContain('1,"Login, ""SSO""","Grace\nHopper",8,6.5,no');
    expect(csv).toContain('2,Untitled story,Ada,M,,no');
  });
});

describe('escapeCell', () => {
  it.each(['=HYPERLINK("http://x")', '+1', '-2+3', '@SUM(A1)'])('neutralises formula %s', (value) => {
    expect(escapeCell(value).replace(/^"/, '').startsWith("'")).toBe(true);
  });

  it('leaves normal values alone', () => {
    expect(escapeCell('Ada')).toBe('Ada');
    expect(escapeCell('13')).toBe('13');
  });
});
