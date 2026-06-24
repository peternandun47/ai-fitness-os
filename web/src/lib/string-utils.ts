export function underscoreToSpace(s: string): string {
  return s.includes('_') ? s.split('_').join(' ') : s;
}

export function hyphenToUnderscore(s: string): string {
  return s.includes('-') ? s.split('-').join('_') : s;
}

export function titleCaseWords(s: string): string {
  return s
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

export function formatLabelFromKey(s: string): string {
  return titleCaseWords(underscoreToSpace(s));
}

export function parseLocalTimeFragment(s: string): string | null {
  const tIdx = s.indexOf('T');
  if (tIdx >= 0 && s.length >= tIdx + 6 && s[tIdx + 3] === ':') {
    const hh = Number(s.slice(tIdx + 1, tIdx + 3));
    const mm = s.slice(tIdx + 4, tIdx + 6);
    if (Number.isFinite(hh)) return `${hh}:${mm}`;
  }
  const colon = s.indexOf(':');
  if (colon > 0 && colon + 2 <= s.length) {
    const hh = Number(s.slice(0, colon));
    const mm = s.slice(colon + 1, colon + 3);
    if (Number.isFinite(hh)) return `${hh}:${mm}`;
  }
  return null;
}

export function stripYearFromChartLabel(label: string): string {
  const comma = label.indexOf(',');
  if (comma === -1) return label;
  const afterComma = label.slice(comma + 1).trim();
  if (afterComma.length === 4 && Number.isFinite(Number(afterComma))) {
    return label.slice(0, comma).trim();
  }
  return label;
}

export function formatCoachHtml(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text.startsWith('**', i)) {
      const end = text.indexOf('**', i + 2);
      if (end > i + 2) {
        out += `<strong>${text.slice(i + 2, end)}</strong>`;
        i = end + 2;
        continue;
      }
    }
    if (text.startsWith('• ', i)) {
      out += '<span class="chat-bullet">•</span> ';
      i += 2;
      continue;
    }
    if (text.startsWith('\n\n', i)) {
      out += '<br /><br />';
      i += 2;
      continue;
    }
    if (text[i] === '\n') {
      out += '<br />';
      i += 1;
      continue;
    }
    out += text[i++];
  }
  return out;
}

export function isLogConfirmation(content: string): boolean {
  const t = content.trim().toLowerCase();
  return (
    t.startsWith('logged meal') ||
    t.startsWith('logged workout') ||
    t.startsWith('logged soreness') ||
    t.startsWith('logged to your diary')
  );
}
