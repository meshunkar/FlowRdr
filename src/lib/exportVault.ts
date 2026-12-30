import type { SavedWord } from '../types';

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvEscape(value: string): string {
  const needsQuotes = /[",\n\r]/.test(value);
  // Mitigate spreadsheet formula injection when exporting CSV
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return needsQuotes ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function exportVaultAsJSON(words: SavedWord[]) {
  const payload = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'FlowRdr',
      count: words.length,
      words,
    },
    null,
    2
  );
  downloadBlob(payload, `flowrdr-word-vault-${dateSlug()}.json`, 'application/json;charset=utf-8');
}

export function exportVaultAsCSV(words: SavedWord[]) {
  const headers = [
    'Word / Phrase',
    'Part of Speech',
    'Pronunciation',
    'Meaning',
    'Nepali Gloss',
    'Context Sentence',
    'Example',
    'Source',
    'Tags',
    'Status',
    'Saved Date',
  ];
  const rows = words.map((w) => [
    w.word,
    w.partOfSpeech,
    w.pronunciation,
    w.meaning,
    w.nepaliGloss,
    w.contextSentence,
    w.example,
    w.sourceTitle,
    w.tags.join('; '),
    w.status,
    new Date(w.savedAt).toISOString().slice(0, 10),
  ]);
  const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
  downloadBlob(csv, `flowrdr-word-vault-${dateSlug()}.csv`, 'text/csv;charset=utf-8');
}

export function exportVaultAsMarkdown(words: SavedWord[]) {
  const lines: string[] = [
    '# FlowRdr Personal Word Vault',
    '',
    `Exported on ${new Date().toLocaleDateString()} · ${words.length} saved entries`,
    '',
  ];

  for (const w of words) {
    lines.push(`## ${w.word}${w.partOfSpeech ? ` _(${w.partOfSpeech})_` : ''}`);
    if (w.pronunciation) lines.push(`- **Pronunciation:** ${w.pronunciation}`);
    lines.push(`- **Meaning:** ${w.meaning}`);
    if (w.nepaliGloss) lines.push(`- **Nepali gloss:** ${w.nepaliGloss}`);
    if (w.contextSentence) lines.push(`- **Context:** "${w.contextSentence}"`);
    if (w.example) lines.push(`- **Example:** ${w.example}`);
    lines.push(
      `- **Status:** ${w.status === 'learned' ? 'Learned' : 'Reviewing'} · **Source:** ${w.sourceTitle || 'Personal reading'} · **Saved:** ${new Date(w.savedAt).toLocaleDateString()}`
    );
    if (w.tags.length > 0) lines.push(`- **Tags:** ${w.tags.join(', ')}`);
    lines.push('');
  }

  downloadBlob(lines.join('\n'), `flowrdr-word-vault-${dateSlug()}.md`, 'text/markdown;charset=utf-8');
}

function dateSlug(): string {
  return new Date().toISOString().slice(0, 10);
}
