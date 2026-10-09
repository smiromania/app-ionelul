import { useSyncExternalStore } from 'react';

/** Reader-chosen display options, kept in this browser and applied as classes on <html>. */
export const DEFAULTS = { size: 0, contrast: false, links: false, spacing: false, font: false, motion: false, focus: false };

const KEY = 'a11y.v1';
const listeners = new Set();
let state = null;

function read() {
  if (state === null) {
    try {
      state = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      state = DEFAULTS;
    }
  }
  return state;
}

/** Sets the classes that app CSS keys on. Safe to call repeatedly. */
export function applyAccessibility(settings) {
  const root = document.documentElement;
  for (let i = 1; i <= 2; i++) root.classList.toggle(`a11y-size-${i}`, settings.size === i);
  for (const key of ['contrast', 'links', 'spacing', 'font', 'motion', 'focus']) root.classList.toggle(`a11y-${key}`, Boolean(settings[key]));
}

export function setAccessibility(patch) {
  state = { ...read(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage can be blocked; the options still work until the page closes.
  }
  applyAccessibility(state);
  listeners.forEach((listener) => listener());
}

export const resetAccessibility = () => setAccessibility(DEFAULTS);

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The current options; defaults on the server so the prerendered HTML matches the first render. */
export default function useAccessibility() {
  return useSyncExternalStore(subscribe, read, () => DEFAULTS);
}
