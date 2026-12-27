import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { GlassButton } from './liquid-glass/glass-button';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> & {
  variant?: Variant;
  size?: Size;
  asChild?: boolean;
  children: ReactNode;
};

const variantClasses: Record<Variant, string> = {
  primary: 'bg-[#09090b] font-medium text-white dark:bg-[#fafafa] dark:text-[#09090b]',
  secondary: 'font-medium text-[var(--ink)]',
  ghost: 'font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]',
  danger: 'bg-[#b91c1c] font-medium text-white dark:bg-[#dc2626] dark:text-white',
};

/**
 * Selective Liquid Glass button wrapper used consistently for actions.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  asChild = false,
  className = '',
  type = 'button',
  onClick,
  children,
  ...rest
}: ButtonProps) {
  return (
    <GlassButton
      asChild={asChild}
      type={type}
      size={size === 'sm' ? 'sm' : 'md'}
      material={variant === 'primary' || variant === 'danger' ? 'tinted' : 'clear'}
      className={`select-none cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${variantClasses[variant]} ${className}`}
      onClick={onClick ? (event) => onClick(event as unknown as MouseEvent<HTMLButtonElement>) : undefined}
      {...rest}
    >
      {children}
    </GlassButton>
  );
}
