import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
};

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function ConfirmDialog({ open, title, description, onClose, children }: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
            onClick={onClose}
            className="absolute inset-0 bg-black/45"
          />
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-desc"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 4 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="relative z-10 w-full max-w-sm rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 shadow-xl overscroll-contain"
          >
            <h2 id="confirm-dialog-title" className="text-base font-semibold tracking-tight text-[var(--ink)]">
              {title}
            </h2>
            <p id="confirm-dialog-desc" className="mt-1.5 text-sm text-[var(--ink-muted)]">
              {description}
            </p>
            <div className="mt-5 flex justify-end gap-2">{children}</div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
