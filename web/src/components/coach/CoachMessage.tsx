import type { ReactNode } from 'react';
import { CoachAssistantBubble } from './CoachAssistantBubble';

export function CoachMessage({
  role,
  content,
  animateAssistant,
  isStreaming,
  onTypewriterComplete,
  onTypewriterTick,
  isNew,
  children,
}: {
  role: 'user' | 'assistant';
  content: string;
  animateAssistant?: boolean;
  isStreaming?: boolean;
  onTypewriterComplete?: () => void;
  onTypewriterTick?: () => void;
  isNew?: boolean;
  children?: ReactNode;
}) {
  const rowClass = [
    'coach-msg',
    `coach-msg-${role}`,
    isNew ? 'coach-msg-enter' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rowClass}>
      {role === 'assistant' && (
        <div className="coach-avatar" aria-hidden>
          <img src="/branding/apex-icon.png" alt="" width={34} height={34} />
        </div>
      )}
      <div className="coach-msg-body">
        <div className="coach-msg-label sr-only">{role === 'user' ? 'You' : 'Coach'}</div>
        {role === 'user' ? (
          <div className="coach-bubble coach-bubble-user">{content}</div>
        ) : (
          <>
            <CoachAssistantBubble
              content={content}
              animate={(animateAssistant ?? false) && !isStreaming}
              isStreaming={isStreaming}
              onComplete={onTypewriterComplete}
              onTick={onTypewriterTick}
            />
            {children}
          </>
        )}
      </div>
    </div>
  );
}
