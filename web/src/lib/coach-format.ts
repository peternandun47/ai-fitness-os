import { formatCoachHtml, isLogConfirmation } from './string-utils';

export function formatCoachContent(content: string): string {
  return formatCoachHtml(content);
}

export function formatCoachMessage(content: string): string {
  return formatCoachHtml(content);
}

export { isLogConfirmation };

export function isErrorMessage(content: string): boolean {
  const t = content.trim().toLowerCase();
  return t.startsWith("couldn't") || t.startsWith('error') || t.includes('failed to');
}
