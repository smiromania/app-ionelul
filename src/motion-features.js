/**
 * Framer Motion's DOM animation features, in their own module so
 * `LazyMotion` can pull them in after first paint.
 *
 * Importing `motion.div` directly would bundle the whole animation engine into
 * the initial chunk: ~41 kB gzipped for one 180 ms cross-fade. Pairing the
 * lightweight `m` component with this async feature bundle keeps ~25 kB of that
 * off the critical path, which matters more here than on a heavier app because
 * every route is prerendered and otherwise paints immediately.
 */
export { domAnimation as default } from 'framer-motion';
