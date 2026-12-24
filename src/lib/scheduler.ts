import type {
  DateKey,
  IsoDate,
  PlannerState,
  ProtocolRun,
  ProtocolStep,
  ScheduleResult,
  Task,
  TimelineItem,
  TimingConflict,
} from '../types';
import {
  addDaysKey,
  atMinutes,
  formatDateShort,
  getStepTiming,
  isOverlap,
  MINUTE_MS,
  toDateKey,
} from './time';

interface Interval {
  start: number;
  end: number;
}

interface BusyBlock extends Interval {
  id: string;
}

type Placement = Interval;

interface PlacementWindow {
  earliest: number;
  latestStart: number;
  hardEnd?: number;
  allowOutside: boolean;
}

const WEEK_MINUTES = 7 * 1440;
const PRIORITY_ORDER = { high: 0, normal: 1, low: 2 } as const;

function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((interval) => interval.end > interval.start)
    .sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && interval.start <= previous.end) {
      previous.end = Math.max(previous.end, interval.end);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

function subtractIntervals(intervals: Interval[], busy: BusyBlock[]): Interval[] {
  let free = mergeIntervals(intervals);
  for (const block of busy) {
    free = free.flatMap((interval) => {
      if (!isOverlap(interval.start, interval.end, block.start, block.end)) return [interval];
      const pieces: Interval[] = [];
      if (block.start > interval.start) {
        pieces.push({ start: interval.start, end: Math.min(block.start, interval.end) });
      }
      if (block.end < interval.end) {
        pieces.push({ start: Math.max(block.end, interval.start), end: interval.end });
      }
      return pieces.filter((piece) => piece.end > piece.start);
    });
  }
  return free;
}

function getOpenIntervals(state: PlannerState, key: DateKey): Interval[] {
  const openSlots = state.capacity
    .filter((slot) => slot.kind === 'open')
    .sort((a, b) => a.start - b.start);
  const lastOpen = openSlots[openSlots.length - 1];
  const intervals = openSlots.map((slot) => {
    const end = slot.id === lastOpen?.id
      ? Math.max(slot.start, slot.end - state.reserveMinutes)
      : slot.end;
    return {
      start: atMinutes(key, slot.start).getTime(),
      end: atMinutes(key, end).getTime(),
    };
  });
  return mergeIntervals(intervals);
}

function getOutsideIntervals(state: PlannerState, key: DateKey): Interval[] {
  const dayStart = atMinutes(key, 0).getTime();
  const nextDay = atMinutes(addDaysKey(key, 1), 0).getTime();
  const slots = state.capacity
    .map((slot) => ({
      start: Math.max(dayStart, atMinutes(key, slot.start).getTime()),
      end: Math.min(nextDay, atMinutes(key, slot.end).getTime()),
    }))
    .filter((slot) => slot.end > slot.start)
    .sort((a, b) => a.start - b.start);
  const outside: Interval[] = [];
  let cursor = dayStart;
  for (const slot of slots) {
    if (slot.start > cursor) outside.push({ start: cursor, end: slot.start });
    cursor = Math.max(cursor, slot.end);
  }
  if (cursor < nextDay) outside.push({ start: cursor, end: nextDay });
  return outside;
}

function getAllowedIntervals(
  state: PlannerState,
  earliest: number,
  latest: number,
  allowOutside: boolean,
): Interval[] {
  if (latest <= earliest) return [];
  const firstKey = addDaysKey(toDateKey(new Date(earliest)), -1);
  const lastKey = addDaysKey(toDateKey(new Date(latest)), 1);
  const intervals: Interval[] = [];
  let key = firstKey;
  while (key <= lastKey) {
    const dayIntervals = allowOutside
      ? [...getOpenIntervals(state, key), ...getOutsideIntervals(state, key)]
      : getOpenIntervals(state, key);
    intervals.push(...dayIntervals);
    key = addDaysKey(key, 1);
  }
  return mergeIntervals(intervals)
    .map((interval) => ({
      start: Math.max(interval.start, earliest),
      end: Math.min(interval.end, latest),
    }))
    .filter((interval) => interval.end > interval.start);
}

function findPlacement(
  state: PlannerState,
  busy: BusyBlock[],
  window: PlacementWindow,
  duration: number,
): Placement | null {
  const durationMs = duration * MINUTE_MS;
  const searchEnd = Math.max(window.latestStart + durationMs, window.hardEnd ?? 0);
  const allowed = getAllowedIntervals(state, window.earliest, searchEnd, window.allowOutside);
  const free = subtractIntervals(allowed, busy);
  for (const interval of free) {
    const start = Math.max(interval.start, window.earliest);
    const end = start + durationMs;
    if (start > window.latestStart) break;
    if (end <= interval.end && (window.hardEnd === undefined || end <= window.hardEnd)) {
      return { start, end };
    }
  }
  return null;
}

function iso(milliseconds: number): IsoDate {
  return new Date(milliseconds).toISOString();
}

function validInterval(start: IsoDate | null, end: IsoDate | null): start is IsoDate {
  if (!start || !end) return false;
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  return Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;
}

function addBusy(busy: BusyBlock[], id: string, start: IsoDate, end: IsoDate): void {
  busy.push({ id, start: new Date(start).getTime(), end: new Date(end).getTime() });
}

function stepConflict(
  conflicts: TimingConflict[],
  run: ProtocolRun,
  step: ProtocolStep,
  message: string,
): void {
  step.conflict = message;
  conflicts.push({
    id: `step-${run.id}-${step.id}`,
    message,
    runId: run.id,
    stepId: step.id,
  });
}

function taskConflict(conflicts: TimingConflict[], task: Task, message: string): void {
  task.conflict = message;
  conflicts.push({ id: `task-${task.id}`, message, taskId: task.id });
}

function constraintWindow(
  step: ProtocolStep,
  previous: ProtocolStep | undefined,
  run: ProtocolRun,
): PlacementWindow | null {
  if (!previous) {
    const earliest = new Date(run.anchorStart).getTime();
    const key = toDateKey(new Date(earliest));
    const hardEnd = atMinutes(addDaysKey(key, 1), 0).getTime();
    return { earliest, latestStart: hardEnd, hardEnd, allowOutside: false };
  }

  const previousTiming = getStepTiming(previous);
  if (!previousTiming) return null;
  const basis = new Date(previousTiming.end).getTime();
  const constraint = step.constraint;
  if (!constraint) {
    return {
      earliest: basis,
      latestStart: basis + WEEK_MINUTES * MINUTE_MS,
      allowOutside: false,
    };
  }
  if (constraint.kind === 'nextDay') {
    const targetKey = addDaysKey(toDateKey(new Date(basis)), 1);
    const hardEnd = atMinutes(targetKey, constraint.end).getTime();
    return {
      earliest: atMinutes(targetKey, constraint.start).getTime(),
      latestStart: hardEnd,
      hardEnd,
      allowOutside: constraint.allowOutside ?? false,
    };
  }

  const earliest = basis + (constraint.exact ?? constraint.earliest ?? 0) * MINUTE_MS;
  const latestStart = constraint.exact !== undefined
    ? earliest
    : constraint.latest !== undefined
      ? basis + constraint.latest * MINUTE_MS
      : earliest + WEEK_MINUTES * MINUTE_MS;
  return { earliest, latestStart, allowOutside: constraint.allowOutside ?? false };
}

function buildItems(state: PlannerState): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const meeting of state.meetings) {
    if (!validInterval(meeting.start, meeting.end)) continue;
    items.push({
      id: `meeting-${meeting.id}`,
      kind: 'meeting',
      title: meeting.title,
      subtitle: meeting.location ?? 'Calendar · fixed',
      start: meeting.start,
      end: meeting.end,
      fixed: true,
      meetingId: meeting.id,
    });
  }
  for (const run of state.runs) {
    for (const step of run.steps) {
      const timing = getStepTiming(step);
      if (!timing) continue;
      items.push({
        id: `step-${run.id}-${step.id}`,
        kind: 'protocol',
        title: step.name,
        subtitle: run.name,
        start: timing.start,
        end: timing.end,
        fixed: false,
        status: step.status,
        runId: run.id,
        stepId: step.id,
        conflict: step.conflict,
      });
    }
  }
  for (const task of state.tasks) {
    if (!validInterval(task.plannedStart, task.plannedEnd)) continue;
    items.push({
      id: `task-${task.id}`,
      kind: 'task',
      title: task.title,
      subtitle: task.priority === 'low' ? 'Movable · low priority' : 'Movable task',
      start: task.plannedStart!,
      end: task.plannedEnd!,
      fixed: false,
      taskId: task.id,
      conflict: task.conflict,
    });
  }
  return items.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
}

function findCollisions(items: TimelineItem[]): TimingConflict[] {
  const collisions: TimingConflict[] = [];
  for (let left = 0; left < items.length; left += 1) {
    for (let right = left + 1; right < items.length; right += 1) {
      const a = items[left];
      const b = items[right];
      if (!isOverlap(new Date(a.start).getTime(), new Date(a.end).getTime(), new Date(b.start).getTime(), new Date(b.end).getTime())) {
        continue;
      }
      const message = `“${a.title}” overlaps “${b.title}”. Move one of the blocks.`;
      a.conflict = message;
      b.conflict = message;
      collisions.push({
        id: `collision-${a.id}-${b.id}`,
        message,
        runId: a.runId ?? b.runId,
        stepId: a.stepId ?? b.stepId,
        taskId: a.taskId ?? b.taskId,
      });
    }
  }
  return collisions;
}

export function schedulePlanner(source: PlannerState): ScheduleResult {
  const state = JSON.parse(JSON.stringify(source)) as PlannerState;
  const busy: BusyBlock[] = [];
  const conflicts: TimingConflict[] = [];

  for (const meeting of state.meetings) {
    if (validInterval(meeting.start, meeting.end)) {
      addBusy(busy, `meeting-${meeting.id}`, meeting.start, meeting.end);
    } else {
      conflicts.push({ id: `meeting-${meeting.id}`, message: `“${meeting.title}” has an invalid time.` });
    }
  }

  for (const run of state.runs) {
    for (const step of run.steps) {
      step.conflict = undefined;
      if (step.status === 'done') {
        const timing = getStepTiming(step);
        if (timing) {
          step.plannedStart = timing.start;
          step.plannedEnd = timing.end;
          addBusy(busy, `step-${run.id}-${step.id}`, timing.start, timing.end);
        } else {
          stepConflict(conflicts, run, step, `“${step.name}” is complete but has no valid completion time.`);
        }
      } else {
        step.plannedStart = null;
        step.plannedEnd = null;
      }
    }
  }

  for (const task of state.tasks) {
    task.conflict = undefined;
    if (task.done && validInterval(task.plannedStart, task.plannedEnd)) {
      addBusy(busy, `task-${task.id}`, task.plannedStart!, task.plannedEnd!);
    } else if (!task.done) {
      task.plannedStart = null;
      task.plannedEnd = null;
    }
  }

  const orderedRuns = [...state.runs].sort((a, b) =>
    new Date(a.anchorStart).getTime() - new Date(b.anchorStart).getTime(),
  );
  for (const run of orderedRuns) {
    for (let index = 0; index < run.steps.length; index += 1) {
      const step = run.steps[index];
      if (step.status === 'done') continue;
      const previous = index > 0 ? run.steps[index - 1] : undefined;
      const window = constraintWindow(step, previous, run);
      if (!window || !Number.isFinite(window.earliest) || !Number.isFinite(window.latestStart)) {
        stepConflict(conflicts, run, step, `“${step.name}” is waiting for the previous step to finish.`);
        continue;
      }
      const placement = findPlacement(state, busy, window, step.duration);
      if (!placement) {
        const message = index === 0
          ? `No conflict-free capacity for “${step.name}” on ${formatDateShort(toDateKey(new Date(window.earliest)))}.`
          : `No free moment for “${step.name}” in its ${step.constraint?.label ?? 'relative'} window.`;
        stepConflict(conflicts, run, step, message);
        continue;
      }
      step.plannedStart = iso(placement.start);
      step.plannedEnd = iso(placement.end);
      addBusy(busy, `step-${run.id}-${step.id}`, step.plannedStart, step.plannedEnd);
    }
  }

  const orderedTasks = [...state.tasks].sort((a, b) => {
    const priority = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    return priority || a.date.localeCompare(b.date);
  });
  for (const task of orderedTasks) {
    if (task.done) continue;
    const earliest = atMinutes(task.date, task.preferredStart ?? 0).getTime();
    const latest = atMinutes(addDaysKey(task.date, 1), 0).getTime();
    const placement = findPlacement(state, busy, {
      earliest,
      latestStart: latest,
      hardEnd: latest,
      allowOutside: false,
    }, task.duration);
    if (!placement) {
      taskConflict(conflicts, task, `No room for “${task.title}” on ${formatDateShort(task.date)}. Move a block or reduce the reserve.`);
      continue;
    }
    task.plannedStart = iso(placement.start);
    task.plannedEnd = iso(placement.end);
    addBusy(busy, `task-${task.id}`, task.plannedStart, task.plannedEnd);
  }

  const items = buildItems(state);
  conflicts.push(...findCollisions(items));
  return { state, items, conflicts };
}
