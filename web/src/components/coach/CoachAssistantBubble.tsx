import { useTypewriter } from '../../hooks/useTypewriter';
import { formatCoachContent, isErrorMessage, isLogConfirmation } from '../../lib/coach-format';

export function CoachAssistantBubble({
  content,
  animate,
  isStreaming,
  onComplete,
  onTick,
}: {
  content: string;
  animate: boolean;
  isStreaming?: boolean;
  onComplete?: () => void;
  onTick?: () => void;
}) {
  const { visible, isTyping } = useTypewriter(content, animate, onComplete, onTick);

  const className = [
    'coach-bubble',
    'coach-bubble-assistant',
    isLogConfirmation(content) ? 'coach-bubble-log' : '',
    isErrorMessage(content) ? 'coach-bubble-error' : '',
    isTyping ? 'coach-bubble-typing' : '',
    isStreaming ? 'coach-bubble-streaming' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={className}>
      <span dangerouslySetInnerHTML={{ __html: formatCoachContent(visible) }} />
      {(isTyping || isStreaming) && <span className="coach-typewriter-cursor" aria-hidden />}
    </div>
  );
}
