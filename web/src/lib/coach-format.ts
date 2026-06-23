/** Light markdown for coach bubbles (bold, bullets, line breaks). */
export function formatCoachContent(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/^• /gm, '<span class="chat-bullet">•</span> ')
    .replace(/\n\n/g, '<br /><br />')
    .replace(/\n/g, '<br />');
}

export function isLogConfirmation(content: string): boolean {
  return /^Logged (meal|workout|soreness|to your diary)/i.test(content.trim());
}

export function isErrorMessage(content: string): boolean {
  return content.trimStart().startsWith('Error:');
}
