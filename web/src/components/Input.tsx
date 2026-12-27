import type { InputHTMLAttributes, ReactNode } from 'react';
import { X } from 'lucide-react';

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  start?: ReactNode;
  end?: ReactNode;
  clearable?: boolean;
  onClear?: () => void;
  inputSize?: 'md' | 'lg';
};

export function Input({
  start,
  end,
  clearable = false,
  onClear,
  inputSize = 'md',
  className = '',
  value,
  ...rest
}: InputProps) {
  const height = inputSize === 'lg' ? 'h-11' : 'h-10';
  const hasValue = typeof value === 'string' ? value.length > 0 : Boolean(value);

  return (
    <div
      className={`relative flex ${height} w-full items-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] transition-colors duration-150 focus-within:border-[var(--focus)] focus-within:ring-2 focus-within:ring-[var(--focus)]/15 ${className}`}
    >
      {start ? (
        <span className="pointer-events-none flex shrink-0 items-center pl-3 text-[var(--ink-subtle)]">
          {start}
        </span>
      ) : null}
      <input
        value={value}
        className={`h-full min-w-0 flex-1 bg-transparent px-3 text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:outline-none sm:text-sm ${
          start ? 'pl-2' : ''
        } ${clearable && hasValue && !end ? 'pr-9' : ''}`}
        {...rest}
      />
      {clearable && hasValue && onClear ? (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear input"
          className="mr-1.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[var(--ink-subtle)] transition-colors duration-150 hover:bg-[var(--elevated)] hover:text-[var(--ink)]"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
      {end ? <div className="flex shrink-0 items-center pr-1.5">{end}</div> : null}
    </div>
  );
}
