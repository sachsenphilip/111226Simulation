import { describe, expect, it } from 'vitest';
import {
  createRun,
  DEFAULT_CAPACITY,
  PROTOCOL_TEMPLATES,
} from '../data';
import type { PlannerState, ProtocolTemplate } from '../types';
import { schedulePlanner } from './scheduler';
import {
  addMinutes,
  atMinutes,
  MINUTE_MS,
  minutesOfDay,
  toDateKey,
} from './time';

const DAY = '2026-01-05';

function template(id: string): ProtocolTemplate {
  const found = PROTOCOL_TEMPLATES.find((item) => item.id === id);
  if (!found) throw new Error(`Missing template ${id}`);
  return found;
}

function emptyState(): PlannerState {
  return {
    version: 1,
    reserveMinutes: 45,
    capacity: DEFAULT_CAPACITY.map((slot) => ({ ...slot })),
    templates: PROTOCOL_TEMPLATES,
    meetings: [],
    tasks: [],
    runs: [],
  };
}

function aggregatesState(): PlannerState {
  const state = emptyState();
  state.runs = [createRun(template('aggregates'), atMinutes(DAY, 14 * 60).toISOString(), 'run-aggregates')];
  return state;
}

describe('relative-time scheduling', () => {
  it('places a multi-day chain using relative offsets and preserves the reserve', () => {
    const result = schedulePlanner(aggregatesState());
    const steps = result.state.runs[0].steps;

    expect(minutesOfDay(steps[0].plannedStart!)).toBe(14 * 60);
    expect(minutesOfDay(steps[1].plannedStart!)).toBe(19 * 60 + 30);
    expect(toDateKey(steps[2].plannedStart!)).toBe('2026-01-06');
    expect(minutesOfDay(steps[2].plannedStart!)).toBe(10 * 60 + 45);
    expect(toDateKey(steps[3].plannedStart!)).toBe('2026-01-07');
    expect(minutesOfDay(steps[3].plannedStart!)).toBe(11 * 60);
    expect(result.conflicts).toHaveLength(0);

    for (let left = 0; left < result.items.length; left += 1) {
      for (let right = left + 1; right < result.items.length; right += 1) {
        const a = result.items[left];
        const b = result.items[right];
        const overlaps = new Date(a.start).getTime() < new Date(b.end).getTime()
          && new Date(b.start).getTime() < new Date(a.end).getTime();
        expect(overlaps).toBe(false);
      }
    }
  });

  it('recalculates every dependent step from the actual completion time', () => {
    const initial = schedulePlanner(aggregatesState());
    const source = initial.state;
    const run = source.runs[0];
    const actualEnd = atMinutes(DAY, 17 * 60 + 30).toISOString();
    run.steps[0].status = 'done';
    run.steps[0].actualStart = atMinutes(DAY, 14 * 60 + 30).toISOString();
    run.steps[0].actualEnd = actualEnd;

    const result = schedulePlanner(source);
    const steps = result.state.runs[0].steps;
    const firstDiluteStart = new Date(steps[1].plannedStart!).getTime();
    const overnightStart = new Date(steps[2].plannedStart!).getTime();

    expect(firstDiluteStart).toBe(new Date(actualEnd).getTime() + 150 * MINUTE_MS);
    expect(overnightStart).toBe(new Date(steps[1].plannedEnd!).getTime() + 15 * 60 * MINUTE_MS);
    expect(steps[1].plannedStart).not.toBe(initial.state.runs[0].steps[1].plannedStart);
    expect(result.conflicts).toHaveLength(0);
  });

  it('schedules a next-day follow-up inside capacity instead of at midnight', () => {
    const state = emptyState();
    state.runs = [createRun(template('dm'), atMinutes(DAY, 10 * 60).toISOString(), 'run-dm')];
    const result = schedulePlanner(state);
    const followUp = result.state.runs[0].steps[1];

    expect(toDateKey(followUp.plannedStart!)).toBe('2026-01-06');
    expect(minutesOfDay(followUp.plannedStart!)).toBe(10 * 60);
    expect(result.conflicts).toHaveLength(0);
  });

  it('keeps movable tasks out of meetings and the end-of-day reserve', () => {
    const state = emptyState();
    state.meetings = [{
      id: 'meeting',
      title: 'Fixed meeting',
      start: atMinutes(DAY, 14 * 60).toISOString(),
      end: atMinutes(DAY, 15 * 60).toISOString(),
    }];
    state.tasks = [{
      id: 'task',
      title: 'Clean the bench',
      date: DAY,
      duration: 60,
      priority: 'low',
      preferredStart: 14 * 60,
      plannedStart: null,
      plannedEnd: null,
      done: false,
    }];
    const result = schedulePlanner(state);
    const task = result.state.tasks[0];

    expect(minutesOfDay(task.plannedStart!)).toBe(15 * 60);
    expect(new Date(task.plannedEnd!).getTime()).toBeLessThanOrEqual(atMinutes(DAY, 18 * 60 + 15).getTime());
    expect(result.conflicts).toHaveLength(0);
  });

  it('reports an impossible exact window rather than overlapping a meeting', () => {
    const initial = schedulePlanner(aggregatesState());
    const source = initial.state;
    const finalStep = source.runs[0].steps[3];
    const finalStart = finalStep.plannedStart!;
    source.meetings = [{
      id: 'fixed-final',
      title: 'Fixed commitment',
      start: finalStart,
      end: addMinutes(finalStart, 15).toISOString(),
    }];

    const result = schedulePlanner(source);
    const recalculatedFinal = result.state.runs[0].steps[3];
    expect(recalculatedFinal.plannedStart).toBeNull();
    expect(result.conflicts.some((conflict) => conflict.stepId === recalculatedFinal.id)).toBe(true);
  });

  it('leaves a task unscheduled when only the reserve remains', () => {
    const state = emptyState();
    state.tasks = [{
      id: 'late-task',
      title: 'Late task',
      date: DAY,
      duration: 60,
      priority: 'normal',
      preferredStart: 18 * 60,
      plannedStart: null,
      plannedEnd: null,
      done: false,
    }];
    const result = schedulePlanner(state);
    expect(result.state.tasks[0].plannedStart).toBeNull();
    expect(result.conflicts[0].taskId).toBe('late-task');
  });
});
