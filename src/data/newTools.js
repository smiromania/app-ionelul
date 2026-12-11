import { useSyncExternalStore } from 'react';
import changelog from './changelog.json';

const NEW_FOR_MS = 14 * 24 * 60 * 60 * 1000;

/** id -> the day the tool went live, from the changelog. */
const ADDED = new Map();
for (const day of changelog) {
  for (const change of day.changes) if (change.type === 'added') ADDED.set(change.id, Date.parse(day.date));
}
// Prerendered pages are as new as the build; the browser checks against today once hydrated.
const BUILT = changelog.length ? Date.parse(changelog[0].date) : 0;

const isNew = (id, now) => {
  const added = ADDED.get(id);
  return added !== undefined && now - added < NEW_FOR_MS;
};

const noop = () => () => {};

/** Whether a tool went live in the last two weeks. */
export function useIsNew(id) {
  return useSyncExternalStore(
    noop,
    () => isNew(id, Date.now()),
    () => isNew(id, BUILT),
  );
}
