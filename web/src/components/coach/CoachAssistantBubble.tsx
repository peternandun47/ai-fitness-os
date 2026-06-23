import { useTypewriter } from '../../hooks/useTypewriter';
import { formatCoachContent, isErrorMessage, isLogConfirmation } from '../../lib/coach-format';

export function CoachAssistantBubble({
  content,
  animate,
  onComplete,
  onTick,
}: {
  content: string;
  animate: boolean;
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
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={className}>
      <span dangerouslySetInnerHTML={{ __html: formatCoachContent(visible) }} />
      {isTyping && <span className="coach-typewriter-cursor" aria-hidden />}
    </div>
  );
}
