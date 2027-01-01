// 全局动画速度三档：参考安卓系统动画缩放倍率
export const ANIMATION_SPEEDS = [
  { key: 'elegant', label: '优雅', scale: 1.5, desc: '1.5x · 舒缓丝滑' },
  { key: 'balanced', label: '适中', scale: 1.0, desc: '1.0x · 标准均衡' },
  { key: 'enhanced', label: '增强', scale: 0.5, desc: '0.5x · 疾速跟手' },
];

export const ANIMATION_SPEED_KEYS = ANIMATION_SPEEDS.map((s) => s.key);

export function getMotionScale(speed) {
  return ANIMATION_SPEEDS.find((s) => s.key === speed)?.scale ?? 1.0;
}

export function scaledMs(baseMs, scale = 1) {
  return Math.max(0, Math.round(baseMs * scale));
}

export function scaledSec(baseSec, scale = 1) {
  return Math.max(0, Math.round(baseSec * scale * 1000) / 1000);
}

export function springTransition(scale = 1, baseDuration = 0.3, bounce = 0.12) {
  return {
    type: 'spring',
    duration: scaledSec(baseDuration, scale),
    bounce,
  };
}

export function tweenTransition(scale = 1, baseDuration = 0.2, ease = [0.22, 1, 0.36, 1]) {
  return {
    duration: scaledSec(baseDuration, scale),
    ease,
  };
}
