import { motion } from "framer-motion";
import { Box, Card, Paper } from "@mui/material";

// Motion-wrapped MUI primitives. `motion.create` composes framer-motion with a
// component that forwards refs + props (MUI's Box/Card/Paper all qualify), so we
// get spring/tween animation on real themed surfaces.
export const MotionBox = motion.create(Box);
export const MotionCard = motion.create(Card);
export const MotionPaper = motion.create(Paper);

// A soft, natural spring reused for hover/press micro-interactions.
export const spring = { type: "spring" as const, stiffness: 380, damping: 30, mass: 0.7 };

// Fade + rise used for entrances (auth hero, dialogs, cards).
export const riseIn = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const } },
};

// Parent container that reveals its children one after another.
export const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } },
};

// A single staggered child (list rows, grid tiles, stat cards).
export const staggerItem = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.34, ease: [0.22, 1, 0.36, 1] as const } },
};

// Reusable hover-lift/press-shrink props for interactive tiles.
export const hoverLift = {
  whileHover: { y: -3, transition: spring },
  whileTap: { scale: 0.985 },
};
