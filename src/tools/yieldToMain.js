/**
 * Lets the browser paint and handle input between steps of a long batch, so
 * the page never freezes. `scheduler.yield()` resumes ahead of other queued
 * work; elsewhere a macrotask does the same job.
 */
export const yieldToMain = () =>
  globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise((resolve) => setTimeout(resolve, 0));
