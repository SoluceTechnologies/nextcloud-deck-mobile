const FENCE_LINE = /^\s*(?:`{3,}|~{3,})/;
const TASK_LINE = /^\s*(?:[-*+]|\d+[.)])\s+\[( |x|X)\]/;

export type TaskProgress = { done: number; total: number };

export function taskProgress(markdown: string): TaskProgress {
  const progress = { done: 0, total: 0 };
  if (!markdown.includes('[')) return progress;
  let inFence = false;
  for (const line of markdown.split('\n')) {
    if (FENCE_LINE.test(line)) {
      inFence = !inFence;
      continue;
    }
    const match = inFence ? null : TASK_LINE.exec(line);
    if (!match) continue;
    progress.total += 1;
    if (match[1] !== ' ') progress.done += 1;
  }
  return progress;
}
