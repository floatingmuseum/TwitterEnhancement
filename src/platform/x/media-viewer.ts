export function mostVisibleMedia<T extends HTMLElement>(candidates: T[]): T | null {
  if (candidates.length === 1) return candidates[0] ?? null;

  let visible: T | null = null;
  let largestArea = 0;
  for (const candidate of candidates) {
    const rect = candidate.getBoundingClientRect();
    const width = Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0);
    const height = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
    const area = Math.max(0, width) * Math.max(0, height);
    if (area > largestArea) {
      visible = candidate;
      largestArea = area;
    }
  }
  return visible;
}
