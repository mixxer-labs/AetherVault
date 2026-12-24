import type { Transition } from 'framer-motion';

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 480,
  damping: 28,
  mass: 0.72,
};

export const SPRING_BOUNCY: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 21,
  mass: 0.88,
};

export const SPRING_FLUID: Transition = {
  type: 'spring',
  stiffness: 270,
  damping: 29,
  mass: 1.0,
};

export const INTERACTIVE_TAP = {
  whileHover: { y: -1.5, scale: 1.015 },
  whileTap: { scale: 0.96 },
  transition: SPRING_SNAPPY,
};
