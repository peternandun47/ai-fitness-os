import type { ReactNode } from 'react';

export function ProfileSection({
  id,
  title,
  description,
  accent,
  children,
  className = '',
}: {
  id?: string;
  title: string;
  description?: string;
  accent?: 'calories' | 'coach' | 'recovery' | 'neutral';
  children: ReactNode;
  className?: string;
}) {
  const accentClass = accent && accent !== 'neutral' ? ` profile-section-accent-${accent}` : '';

  return (
    <section id={id} className={`profile-section${accentClass} ${className}`.trim()}>
      <div className="profile-section-head">
        <h2 className="profile-section-title">{title}</h2>
        {description && <p className="profile-section-desc">{description}</p>}
      </div>
      <div className="profile-section-body">{children}</div>
    </section>
  );
}
