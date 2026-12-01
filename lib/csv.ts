import type { RoundResult } from './types';

export function escapeCell(raw: string): string {
  // Names and stories come from participants: neutralise spreadsheet formulas
  // (=, +, -, @, tab, CR) so opening the export in Excel can't run anything.
  const value = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function buildCsv(history: RoundResult[]): string {
  const rows: string[][] = [['Round', 'Story', 'Participant', 'Vote', 'Average', 'Consensus']];
  history.forEach((round, index) => {
    for (const { name, vote } of round.votes) {
      rows.push([
        String(index + 1),
        round.story || 'Untitled story',
        name,
        vote,
        round.average !== null ? String(round.average) : '',
        round.consensus ? 'yes' : 'no',
      ]);
    }
  });
  return rows.map((row) => row.map(escapeCell).join(',')).join('\n');
}

export function downloadCsv(csv: string, filename: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
