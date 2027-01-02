import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { Button } from './Button';
import { pushOverlayCloser } from '../../lib/backStack';
import { useMotionScale } from '../../theme/ThemeProvider';
import { tweenTransition } from '../../theme/motion';

const EASE = [0.22, 1, 0.36, 1];

/** 弹窗：手机端贴底抽屉，桌面端居中；毛玻璃 + 200ms 淡入位移 */
export function Modal({ open, onClose, title, children, footer, maxWidth = 'md:max-w-lg' }) {
  const motionScale = useMotionScale();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const unregisterBack = pushOverlayCloser(() => onCloseRef.current?.());
    const onKey = (e) => {
      if (e.key === 'Escape' && unregisterBack.isTop()) {
        e.preventDefault();
        onCloseRef.current?.();
      }
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6"
          style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
        >
          <motion.div
            className="absolute inset-0 bg-black/30 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={tweenTransition(motionScale, 0.2)}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            className={`relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-line bg-surface/95 shadow-2xl backdrop-blur-md md:rounded-2xl ${maxWidth}`}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={tweenTransition(motionScale, 0.22, EASE)}
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
              <div className="min-w-0 truncate text-[15px] font-semibold">{title}</div>
              <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="关闭">
                <X size={17} />
              </Button>
            </div>
            <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && (
              <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function ConfirmDialog({ open, title, message, confirmText = '确认', danger = false, onConfirm, onCancel }) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      maxWidth="md:max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            取消
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmText}
          </Button>
        </>
      }
    >
      <div className="text-sm leading-relaxed text-fg-2">{message}</div>
    </Modal>
  );
}
