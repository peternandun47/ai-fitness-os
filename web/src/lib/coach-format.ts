import DOMPurify from 'dompurify';
import { marked } from 'marked';

import { isLogConfirmation } from './string-utils';

marked.setOptions({
  gfm: true,
  breaks: false,
});

const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'em',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'blockquote',
  'code',
  'pre',
  'h1',
  'h2',
  'h3',
  'h4',
  'hr',
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatPlainCoachHtml(text: string): string {
  return escapeHtml(text).replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br />');
}

export function formatCoachContent(content: string): string {
  const trimmed = content.trim();
  if (!trimmed) return '';

  const html = marked.parse(trimmed, { async: false }) as string;
  return DOMPurify.sanitize(html, { ALLOWED_TAGS });
}

/** Plain text with line breaks while streaming or mid typewriter. */
export function formatCoachContentPlain(content: string): string {
  const trimmed = content.trim();
  if (!trimmed) return '';
  return `<p>${formatPlainCoachHtml(trimmed)}</p>`;
}

export function formatCoachMessage(content: string): string {
  return formatCoachContent(content);
}

export { isLogConfirmation };

export function isErrorMessage(content: string): boolean {
  const t = content.trim().toLowerCase();
  return t.startsWith("couldn't") || t.startsWith('error') || t.includes('failed to');
}
