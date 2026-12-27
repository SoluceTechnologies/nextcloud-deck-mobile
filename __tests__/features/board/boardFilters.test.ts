import { facetOptions, filterCards, fullIndexOf, hasFilters } from '@/features/board/boardFilters';

const NOW = new Date(2026, 11, 27, 12).getTime();
const DAY = 86_400_000;
const stacks = [{ id: 's1', title: 'Doing' }, { id: 's2', title: 'Doing later' }];
const card = (id: string, over = {}) => ({ id, boardId: 'b1', stackId: 's1', title: id, description: '', duedate: null, doneAt: null, ...over });
const relations = {
  labelsByCard: new Map([['a', [{ title: 'Bug', color: '#f00' }]], ['b', [{ title: 'Bugfix', color: null }]]]),
  assigneesByCard: new Map([['a', [{ participant: 'ann', displayName: 'Ann' }]], ['b', [{ participant: 'annie', displayName: 'Annie' }]]]),
};
const ids = (filters: object, cards = [card('a'), card('b'), card('c', { stackId: 's2' })]) =>
  filterCards(cards, stacks, relations, filters, NOW).map((c) => c.id);

describe('filterCards', () => {
  it('returns the very same list when nothing is filtered', () => {
    const cards = [card('a')];
    expect(filterCards(cards, stacks, relations, {}, NOW)).toBe(cards);
  });

  it('matches a list, a tag and a person exactly, not by prefix', () => {
    expect(ids({ list: 's1' })).toEqual(['a', 'b']);
    expect(ids({ tag: 'Bug' })).toEqual(['a']);
    expect(ids({ assigned: 'ann' })).toEqual(['a']);
  });

  it('combines the filters', () => {
    expect(ids({ list: 's1', tag: 'Bugfix' })).toEqual(['b']);
    expect(ids({ list: 's2', tag: 'Bugfix' })).toEqual([]);
  });

  it('uses the due date presets of the search, without the cards already done', () => {
    const cards = [
      card('late', { duedate: NOW - DAY }),
      card('lateDone', { duedate: NOW - DAY, doneAt: NOW }),
      card('soon', { duedate: NOW + 2 * DAY }),
      card('undated'),
    ];
    expect(ids({ date: 'overdue' }, cards)).toEqual(['late']);
    expect(ids({ date: 'week' }, cards)).toEqual(['soon']);
    expect(ids({ date: 'none' }, cards)).toEqual(['undated']);
  });
});

it('lists each value once, sorted by name, with the lists in board order', () => {
  const cards = [...relations.labelsByCard.keys(), ...relations.assigneesByCard.keys()].map((id) => ({ id }));
  const options = facetOptions(stacks, cards, relations, (preset) => preset);
  expect(options.assigned.map((o) => o.label)).toEqual(['Ann', 'Annie']);
  expect(options.tag).toEqual([{ value: 'Bug', label: 'Bug', color: '#f00' }, { value: 'Bugfix', label: 'Bugfix', color: null }]);
  expect(options.list.map((o) => o.value)).toEqual(['s1', 's2']);
  expect(options.date).toHaveLength(5);
});

it('knows whether a filter is active', () => {
  expect(hasFilters({})).toBe(false);
  expect(hasFilters({ tag: undefined })).toBe(false);
  expect(hasFilters({ tag: 'Bug' })).toBe(true);
});

describe('fullIndexOf', () => {
  const all = ['a', 'b', 'c', 'd'];

  it.each([
    [['a', 'c'], 0, 0],
    [['a', 'c'], 1, 1],
    [['a', 'c'], 2, 3],
    [['b', 'c'], 0, 1],
    [[], 0, 4],
    [all, 2, 2],
  ])('drops next to the visible neighbour: %j at %i lands at %i', (visible, index, expected) => {
    expect(fullIndexOf(visible, all, index)).toBe(expected);
  });
});

it('offers only the people and tags of this board', () => {
  const account = {
    labelsByCard: new Map([['here', [{ title: 'Bug' }]], ['elsewhere', [{ title: 'Other' }]]]),
    assigneesByCard: new Map([['elsewhere', [{ participant: 'zoe', displayName: 'Zoe' }]]]),
  } as any;
  const options = facetOptions(stacks, [{ id: 'here' }], account, (preset) => preset);
  expect(options.assigned).toEqual([]);
  expect(options.tag.map((o) => o.value)).toEqual(['Bug']);
});
