import { labelSpot } from '@/features/board/gantt/geometry';
import { buildTimeline, daysBetween, shiftDates } from '@/features/board/gantt/timeline';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const NOW = at(2026, 12, 27);

describe('buildTimeline', () => {
  it('spans whole days from start to due, sorted by start', () => {
    const late = { id: 'late', startdate: at(2027, 1, 4, 9), duedate: at(2027, 1, 6, 8) };
    const early = { id: 'early', startdate: at(2026, 12, 21, 23), duedate: at(2026, 12, 22, 1) };
    const { rows, origin } = buildTimeline([late, early], 'week', NOW);

    expect(rows.map((r) => [r.card.id, r.days])).toEqual([['early', 2], ['late', 3]]);
    expect(rows[1].startDay - rows[0].startDay).toBe(14);
    expect(new Date(origin).getDay()).toBe(1);
  });

  it('draws one day for a single date and reads swapped dates in order', () => {
    const { rows } = buildTimeline(
      [{ duedate: NOW }, { startdate: NOW }, { startdate: at(2027, 1, 5), duedate: at(2027, 1, 3) }, {}],
      'day',
      NOW,
    );
    expect(rows.map((r) => r.days)).toEqual([1, 1, 3]);
  });

  it('marks the tick of today once at every scale', () => {
    for (const scale of ['day', 'week', 'month'] as const) {
      expect(buildTimeline([], scale, NOW).ticks.filter((t) => t.current)).toHaveLength(1);
    }
  });
});

it('counts calendar days across a clock change', () => {
  expect(daysBetween(at(2027, 3, 27), at(2027, 3, 29))).toBe(2);
  expect(daysBetween(at(2027, 3, 29), at(2027, 3, 27))).toBe(-2);
});

describe('shiftDates', () => {
  it('moves both dates and keeps their time of day across a clock change', () => {
    const moved = shiftDates({ startdate: at(2027, 3, 26, 9), duedate: at(2027, 3, 27, 18) }, 3, 0);
    expect([new Date(moved.startdate!).getHours(), new Date(moved.duedate!).getHours()]).toEqual([9, 18]);
    expect(new Date(moved.startdate!).getDate()).toBe(29);
  });

  it('changes only the due date when the bar grows', () => {
    expect(shiftDates({ startdate: NOW, duedate: NOW }, 0, 2)).toEqual({ duedate: at(2026, 12, 29) });
  });

  it('never invents a missing date', () => {
    expect(shiftDates({ startdate: NOW }, 1, 0)).toEqual({ startdate: at(2026, 12, 28) });
    expect(shiftDates({ duedate: NOW }, 0, 0)).toEqual({});
  });
});

describe('labelSpot', () => {
  it.each([
    ['after the bar', [20, 50, 80, 0, 400, 12], { x: 78, maxWidth: 210, inside: false }],
    ['after it, on two lines, when room is short', [100, 130, 80, 0, 400, 12], { x: 238, maxWidth: 124, inside: false }],
    ['before it when the right side is full', [300, 60, 80, 0, 400, 12], { x: 212, maxWidth: 210, inside: false }],
    ['inside a bar that fills the screen', [20, 370, 80, 0, 400, 12], { x: 42, maxWidth: 210, inside: true }],
    ['pinned left for a bar scrolled away', [-300, 50, 80, 0, 400, 12], { x: 12, maxWidth: 210, inside: false }],
    ['pinned right for a bar still to come', [900, 50, 80, 0, 400, 12], { x: 308, maxWidth: 210, inside: false }],
  ])('puts the title %s', (_name, args, expected) => {
    expect(labelSpot(...(args as [number, number, number, number, number, number]))).toEqual(expected);
  });
});
