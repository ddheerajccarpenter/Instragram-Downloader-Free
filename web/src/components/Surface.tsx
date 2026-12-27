import type { HTMLAttributes, ReactNode } from 'react';

type SurfaceProps = HTMLAttributes<HTMLDivElement> & {
  children?: ReactNode;
  variant?: 'default' | 'subtle';
};

/**
 * Clean structural card surface. Liquid Glass is reserved selectively
 * for the floating navigation dock and primary/action buttons.
 */
export function Surface({
  children,
  variant = 'default',
  className = '',
  ...rest
}: SurfaceProps) {
  const tone =
    variant === 'subtle'
      ? 'bg-[var(--elevated)] border border-[var(--border)]'
      : 'bg-[var(--surface)] border border-[var(--border)] shadow-[0_1px_2px_rgba(9,9,11,0.04)] dark:shadow-none';

  return (
    <div className={`rounded-2xl ${tone} ${className}`} {...rest}>
      {children}
    </div>
  );
}
