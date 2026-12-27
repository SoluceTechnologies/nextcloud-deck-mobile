import type { CardTileData } from '@/features/board/components/CardTile';
import { STACK_COLORS } from '@/features/board/palette';
import { matchesQuery } from '@/features/search/matchCard';
import type { SearchQuery } from '@/features/search/parseQuery';

export type Facet = 'assigned' | 'tag' | 'date' | 'list';
export type BoardFilters = Partial<Record<Facet, string>>;
export type FacetOption = { value: string; label: string; color?: string | null };

export const NO_FILTERS: BoardFilters = {};
export const FACETS: readonly Facet[] = ['assigned', 'tag', 'date', 'list'];
export const DATE_PRESETS = ['overdue', 'today', 'week', 'month', 'none'] as const;

type StackLike = { id: string; title: string };
type CardLike = {
  id: string;
  boardId: string;
  stackId: string;
  title: string;
  description: string;
  duedate?: number | null;
  doneAt?: number | null;
};
type Relations = {
  labelsByCard: ReadonlyMap<string, { title: string; color?: string | null }[]>;
  assigneesByCard: ReadonlyMap<string, CardTileData['assignees']>;
};

export function hasFilters(filters: BoardFilters): boolean {
  return FACETS.some((facet) => filters[facet] !== undefined);
}

export function stackColors(stacks: StackLike[]): Map<string, string> {
  return new Map(stacks.map((stack, index) => [stack.id, STACK_COLORS[index % STACK_COLORS.length]]));
}

export function filterCards<T extends CardLike>(
  cards: T[],
  stacks: StackLike[],
  relations: Relations,
  filters: BoardFilters,
  now: number,
): T[] {
  if (!hasFilters(filters)) return cards;

  const query: SearchQuery = {
    title: [],
    description: [],
    board: [],
    text: [],
    list: [],
    tag: [],
    assigned: [],
    date: filters.date ? [{ comparator: '=', value: filters.date }] : [],
  };

  return cards.filter((card) => {
    if (filters.list !== undefined && card.stackId !== filters.list) return false;
    const labels = (relations.labelsByCard.get(card.id) ?? []).map((label) => label.title);
    if (filters.tag !== undefined && !labels.includes(filters.tag)) return false;
    const assignees = (relations.assigneesByCard.get(card.id) ?? []).map((person) => person.participant);
    if (filters.assigned !== undefined && !assignees.includes(filters.assigned)) return false;
    if (filters.date === 'overdue' && card.doneAt) return false;
    return matchesQuery(
      {
        id: card.id,
        boardId: card.boardId,
        title: card.title,
        description: card.description,
        duedate: card.duedate ?? null,
        stackTitle: '',
        boardTitle: '',
        labels,
        assignees,
      },
      query,
      now,
    );
  });
}

export function facetOptions(
  stacks: StackLike[],
  cards: { id: string }[],
  relations: Relations,
  dateLabel: (preset: (typeof DATE_PRESETS)[number]) => string,
): Record<Facet, FacetOption[]> {
  const tags = new Map<string, string | null>();
  const people = new Map<string, string>();
  for (const { id } of cards) {
    for (const label of relations.labelsByCard.get(id) ?? []) tags.set(label.title, label.color ?? null);
    for (const person of relations.assigneesByCard.get(id) ?? []) {
      people.set(person.participant, person.displayName || person.participant);
    }
  }
  const byLabel = (a: FacetOption, b: FacetOption) => a.label.localeCompare(b.label);
  const colors = stackColors(stacks);

  return {
    assigned: [...people].map(([value, label]) => ({ value, label })).sort(byLabel),
    tag: [...tags].map(([value, color]) => ({ value, label: value, color })).sort(byLabel),
    date: DATE_PRESETS.map((value) => ({ value, label: dateLabel(value) })),
    list: stacks.map((stack) => ({ value: stack.id, label: stack.title, color: colors.get(stack.id) })),
  };
}

export function fullIndexOf(visibleIds: string[], allIds: string[], visibleIndex: number): number {
  if (visibleIndex <= 0) {
    const first = visibleIds[0];
    return first === undefined ? allIds.length : Math.max(0, allIds.indexOf(first));
  }
  const previous = visibleIds[Math.min(visibleIndex, visibleIds.length) - 1];
  return allIds.indexOf(previous) + 1;
}
