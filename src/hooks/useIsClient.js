import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * False while the build prerenders in Node and during hydration, true after.
 *
 * Lets a component skip anything that only makes sense in a browser (a live
 * fetch, a measured widget) without causing a hydration mismatch: React uses
 * the server snapshot for the first client render, then updates.
 */
export default function useIsClient() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
