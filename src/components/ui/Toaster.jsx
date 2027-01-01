import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';
import { useMotionScale } from '../../theme/ThemeProvider';
import { tweenTransition } from '../../theme/motion';

const ICON = {
  success: <CircleCheck size={16} className="text-success" />,
  error: <CircleAlert size={16} className="text-danger" />,
  info: <Info size={16} className="text-accent" />,
};

export function Toaster() {
  const toasts = useUiStore((s) => s.toasts);
  const motionScale = useMotionScale();
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),12px)] z-[60] flex flex-col items-center gap-2 px-4">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={tweenTransition(motionScale, 0.2)}
            className="pointer-events-auto flex items-center gap-2 rounded-xl border border-line bg-surface/90 px-3.5 py-2 text-sm shadow-lg backdrop-blur-md"
          >
            {ICON[t.kind] ?? ICON.info}
            <span>{t.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
