/** String helpers — no RegExp anywhere in this module. */

export function underscoreToSpace(s: string): string {
  return s.includes('_') ? s.split('_').join(' ') : s;
}

export function spacesToUnderscore(s: string): string {
  return s.trim().split(' ').filter(Boolean).join('_');
}

export function hyphenToUnderscore(s: string): string {
  return s.includes('-') ? s.split('-').join('_') : s;
}

export function removeAll(str: string, token: string): string {
  if (!token) return str;
  let result = '';
  let i = 0;
  while (i < str.length) {
    if (str.startsWith(token, i)) {
      i += token.length;
    } else {
      result += str[i++];
    }
  }
  return result;
}

export function squishWhitespace(s: string): string {
  let out = '';
  let prevSpace = false;
  for (const ch of s) {
    if (ch === '\n' || ch === '\r' || ch === '\t' || ch === ' ') {
      if (!prevSpace && out.length > 0) {
        out += ' ';
        prevSpace = true;
      }
    } else {
      out += ch;
      prevSpace = false;
    }
  }
  return out.trim();
}

export function stripMarkdownBold(s: string): string {
  return removeAll(s, '**');
}

export function stripMarkdownHeaders(s: string): string {
  const lines = s.split('\n');
  const out: string[] = [];
  for (const line of lines) {
    let i = 0;
    while (i < line.length && line[i] === '#') i++;
    if (i > 0 && i < line.length && line[i] === ' ') {
      out.push(line.slice(i + 1));
    } else {
      out.push(line);
    }
  }
  return out.join('\n');
}

export function firstWord(s: string): string {
  const t = s.trim();
  const sp = t.indexOf(' ');
  return sp === -1 ? t : t.slice(0, sp);
}

export function titleCaseWords(s: string): string {
  return s
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

export function removeWhitespace(s: string): string {
  let out = '';
  for (const ch of s) {
    if (ch !== ' ' && ch !== '\n' && ch !== '\r' && ch !== '\t') out += ch;
  }
  return out;
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

/** Replace numeric tokens not in `known` with replacement. */
export function stripUnknownNumberTokens(
  text: string,
  known: Set<string>,
  replacement = '[computed]'
): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (isDigit(text[i]) || (text[i] === '.' && i + 1 < text.length && isDigit(text[i + 1]))) {
      let j = i;
      while (j < text.length && (isDigit(text[j]) || text[j] === '.')) j++;
      const token = text.slice(i, j);
      out += known.has(token) ? token : replacement;
      i = j;
    } else {
      out += text[i++];
    }
  }
  return out;
}

export function stringIncludesAny(haystack: string, needles: readonly string[]): boolean {
  const lower = haystack.toLowerCase();
  return needles.some((n) => lower.includes(n));
}

export function parseTimezoneOffsetMinutes(timezoneOffset: string | null | undefined): number | null {
  const s = timezoneOffset?.trim();
  if (!s || s.length !== 6) return null;
  const signChar = s[0];
  if (signChar !== '+' && signChar !== '-') return null;
  if (s[3] !== ':') return null;
  const hh = Number(s.slice(1, 3));
  const mm = Number(s.slice(4, 6));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  return (signChar === '+' ? 1 : -1) * (hh * 60 + mm);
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

export function parseMergedCardioId(
  id: string
): { loggedIdx: number; whoopIdx: number; stravaIdx: number } | null {
  const prefix = 'merged-cardio-';
  if (!id.startsWith(prefix)) return null;
  const rest = id.slice(prefix.length);
  const wMarker = '-w';
  const wPos = rest.lastIndexOf(wMarker);
  if (wPos <= 0) return null;
  const sMarker = '-s';
  const afterW = rest.slice(wPos + wMarker.length);
  const sPos = afterW.lastIndexOf(sMarker);
  if (sPos < 0) return null;
  const loggedIdx = Number(rest.slice(0, wPos));
  const whoopIdx = Number(afterW.slice(0, sPos));
  const stravaIdx = Number(afterW.slice(sPos + sMarker.length));
  if (!Number.isFinite(loggedIdx) || !Number.isFinite(whoopIdx) || !Number.isFinite(stravaIdx)) {
    return null;
  }
  return { loggedIdx, whoopIdx, stravaIdx };
}

export function tokenizeWords(text: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  for (const ch of text) {
    if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === ',') {
      if (cur) {
        tokens.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

/** Parse "45 min" / "1.5 hours" style duration from free text. */
export function parseDurationMinFromText(text: string | null | undefined): number | null {
  if (!text?.trim()) return null;
  const tokens = tokenizeWords(text.toLowerCase());
  for (let i = 0; i < tokens.length; i++) {
    const n = parseFloat(tokens[i]);
    if (!Number.isFinite(n)) continue;
    const next = tokens[i + 1] ?? '';
    if (next.startsWith('min')) return Math.round(n);
    if (next === 'h' || next.startsWith('hr') || next.startsWith('hour')) return Math.round(n * 60);
  }
  return null;
}

export function parseMinutesFromMeta(meta: string | null | undefined): number | null {
  if (!meta?.trim()) return null;
  const tokens = tokenizeWords(meta.toLowerCase());
  for (let i = 0; i < tokens.length; i++) {
    const n = parseInt(tokens[i], 10);
    if (!Number.isFinite(n)) continue;
    if (tokens[i + 1] === 'min') return n;
  }
  return null;
}
