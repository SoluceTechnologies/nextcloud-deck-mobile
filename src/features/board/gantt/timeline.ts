import dayjs from 'dayjs';

export type GanttScale = 'day' | 'week' | 'month';
export type GanttCard = { startdate?: number | null; duedate?: number | null };
export type GanttRowData<T> = { card: T; startDay: number; days: number };
export type Tick = { day: number; label: string; current: boolean };
export type Timeline<T> = { origin: number; totalDays: number; rows: GanttRowData<T>[]; ticks: Tick[] };

const PAST_DAYS = 60;
const FUTURE_DAYS = 200;
const TRAILING_DAYS = 30;
const VISIBLE_DAYS: Record<GanttScale, number> = { day: 10, week: 42, month: 182 };
const WIDE_VISIBLE_FACTOR = 1.6;

export function dayWidth(scale: GanttScale, viewport: number, wide: boolean): number {
  return viewport / (VISIBLE_DAYS[scale] * (wide ? WIDE_VISIBLE_FACTOR : 1));
}

export function daysBetween(from: number, to: number): number {
  return Math.round(dayjs(to).startOf('day').diff(dayjs(from).startOf('day'), 'hour', true) / 24);
}

function mondayOf(ms: number): dayjs.Dayjs {
  const day = dayjs(ms).startOf('day');
  return day.subtract((day.day() + 6) % 7, 'day');
}

function tickLabel(at: dayjs.Dayjs, scale: GanttScale): string {
  if (scale === 'day') return at.format('dd[\n]D');
  if (scale === 'week') return at.format('D MMM');
  return at.format(at.month() === 0 ? 'MMM YYYY' : 'MMM');
}

export function buildTimeline<T extends GanttCard>(cards: T[], scale: GanttScale, now: number): Timeline<T> {
  const today = dayjs(now).startOf('day');
  let first = today.subtract(PAST_DAYS, 'day').valueOf();
  let last = today.add(FUTURE_DAYS, 'day').valueOf();

  const ranges = cards.flatMap((card) => {
    const due = card.duedate ?? card.startdate;
    const start = card.startdate ?? card.duedate;
    if (!due || !start) return [];
    const from = Math.min(start, due);
    const to = Math.max(start, due);
    first = Math.min(first, from);
    last = Math.max(last, to);
    return [{ card, from, to }];
  });

  const begin = scale === 'month' ? dayjs(first).startOf('month') : mondayOf(first);
  const origin = begin.valueOf();
  const totalDays = daysBetween(origin, last) + TRAILING_DAYS;

  const ticks: Tick[] = [];
  for (let at = begin; ; at = at.add(1, scale)) {
    const day = daysBetween(origin, at.valueOf());
    if (day >= totalDays) break;
    const next = at.add(1, scale);
    ticks.push({ day, label: tickLabel(at, scale), current: !today.isBefore(at) && today.isBefore(next) });
  }

  return {
    origin,
    totalDays,
    ticks,
    rows: ranges
      .sort((a, b) => a.from - b.from || a.to - b.to)
      .map(({ card, from, to }) => ({
        card,
        startDay: daysBetween(origin, from),
        days: daysBetween(from, to) + 1,
      })),
  };
}

export function shiftDates(
  card: GanttCard,
  moveDays: number,
  growDays: number,
): { startdate?: number; duedate?: number } {
  const shifted: { startdate?: number; duedate?: number } = {};
  if (moveDays !== 0 && card.startdate) shifted.startdate = dayjs(card.startdate).add(moveDays, 'day').valueOf();
  if (moveDays + growDays !== 0 && card.duedate) {
    shifted.duedate = dayjs(card.duedate).add(moveDays + growDays, 'day').valueOf();
  }
  return shifted;
}
