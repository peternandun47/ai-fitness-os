import type { InputHTMLAttributes, ReactNode } from 'react';

export function Input({
  label,
  hint,
  className = '',
  id,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
}) {
  const inputId = id ?? (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  const input = (
    <input
      id={inputId}
      className={`ui-input input ${className}`.trim()}
      {...props}
    />
  );

  if (!label && !hint) return input;

  return (
    <label className="ui-field" htmlFor={inputId}>
      {label && <span className="ui-field-label">{label}</span>}
      {input}
      {hint && <span className="ui-field-hint">{hint}</span>}
    </label>
  );
}

export function TextArea({
  label,
  hint,
  className = '',
  id,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  hint?: string;
}) {
  const inputId = id ?? (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  const field = (
    <textarea
      id={inputId}
      className={`ui-input textarea ${className}`.trim()}
      {...props}
    />
  );

  if (!label && !hint) return field;

  return (
    <label className="ui-field" htmlFor={inputId}>
      {label && <span className="ui-field-label">{label}</span>}
      {field}
      {hint && <span className="ui-field-hint">{hint}</span>}
    </label>
  );
}
