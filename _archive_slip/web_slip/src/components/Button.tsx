import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
};

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-[var(--accent)] text-[var(--accent-fg)] border border-transparent hover:opacity-90 disabled:opacity-45',
  secondary:
    'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border)] hover-surface disabled:opacity-45',
  ghost:
    'bg-transparent text-[var(--ink-muted)] border border-transparent hover:text-[var(--ink)] hover-surface disabled:opacity-45',
  danger:
    'bg-[var(--danger-bg)] text-[var(--danger)] border border-[var(--danger)]/25 hover:opacity-90 disabled:opacity-45',
};

const sizeClasses: Record<Size, string> = {
  sm: 'h-8 px-2.5 text-xs gap-1.5 rounded-[6px]',
  md: 'h-9 px-3.5 text-sm gap-2 rounded-[6px]',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`press-scale inline-flex items-center justify-center font-medium select-none cursor-pointer disabled:cursor-not-allowed ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
