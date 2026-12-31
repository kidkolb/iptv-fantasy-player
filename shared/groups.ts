import type { Category } from './types.ts';

/** Providers sort categories by a short label in front: "US| Sports", "[UK] News", "FR - Cinéma". Null without one. */
export function groupOf(name: string): string | null {
  const label = /^[^\p{L}\p{N}]*([\p{L}\p{N}]{2,5})(?:\s*[|:┃│\])]|\s+[-–]|[-–]\s)/u.exec(name)?.[1];
  return label && /\p{Lu}/u.test(label) && label === label.toUpperCase() ? label : null;
}

export interface Group { label: string | null; categories: Category[] }

/** The labels in use, the largest first, then everything without one. */
export function groupsOf(categories: Category[]): Group[] {
  const by = new Map<string | null, Category[]>();
  for (const c of categories) {
    const label = groupOf(c.name), group = by.get(label);
    if (group) group.push(c); else by.set(label, [c]);
  }
  return [...by].map(([label, all]) => ({ label, categories: all }))
    .sort((a, b) => Number(a.label === null) - Number(b.label === null) || b.categories.length - a.categories.length);
}
