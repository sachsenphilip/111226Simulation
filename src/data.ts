import type {
  CapacitySlot,
  PlannerState,
  ProtocolRun,
  ProtocolStep,
  ProtocolStepTemplate,
  ProtocolTemplate,
} from './types';
import { atMinutes, toDateKey } from './lib/time';

export const DEFAULT_CAPACITY: CapacitySlot[] = [
  { id: 'deep-thinking', label: 'Deep Thinking', start: 9 * 60, end: 10 * 60, kind: 'focus' },
  { id: 'morning-open', label: 'Open', start: 10 * 60, end: 12 * 60 + 30, kind: 'open' },
  {
    id: 'lunch',
    label: 'Lunch',
    start: 12 * 60 + 30,
    end: 14 * 60,
    flexibleEnd: 13 * 60 + 30,
    kind: 'lunch',
  },
  { id: 'afternoon-open', label: 'Open', start: 14 * 60, end: 16 * 60 + 30, kind: 'open' },
  { id: 'evening-open', label: 'Open', start: 16 * 60 + 30, end: 19 * 60, kind: 'open' },
];

export const PROTOCOL_TEMPLATES: ProtocolTemplate[] = [
  {
    id: 'dm',
    name: 'Make DM',
    description: 'A simple two-step preparation with a next-day follow-up.',
    steps: [
      { id: 'dm-make', name: 'Make DM', duration: 30 },
      {
        id: 'dm-ph',
        name: 'Set pH for DM',
        duration: 30,
        constraint: {
          kind: 'nextDay',
          start: 9 * 60,
          end: 17 * 60,
          label: 'Next day · 09:00–17:00',
        },
        note: 'The follow-up stays on the next day, not at a fixed clock time.',
      },
    ],
  },
  {
    id: 'aggregates',
    name: 'Make Aggregates',
    description: 'A multi-day chain with a dilution and an overnight window.',
    steps: [
      { id: 'aggregates-make', name: 'Make Aggregates', duration: 3 * 60 },
      {
        id: 'aggregates-first-dilute',
        name: 'First dilute',
        duration: 15,
        constraint: {
          kind: 'relative',
          earliest: 2 * 60 + 30,
          label: 'Earliest +2h 30m',
          allowOutside: true,
        },
        note: 'Due no earlier than 2.5 hours after Make Aggregates ends.',
      },
      {
        id: 'aggregates-overnight',
        name: 'Overnight step',
        duration: 15,
        constraint: {
          kind: 'relative',
          earliest: 15 * 60,
          latest: 16 * 60,
          label: '15–16h after previous step',
          allowOutside: true,
        },
        note: 'A real window, measured from the previous step’s actual finish.',
      },
      {
        id: 'aggregates-final-dilute',
        name: 'Final dilute',
        duration: 15,
        constraint: {
          kind: 'relative',
          exact: 24 * 60,
          label: 'Exactly 24h after previous step',
          allowOutside: true,
        },
        note: 'The final dilution is anchored to the overnight step, not to midnight.',
      },
    ],
  },
];

let idCounter = 0;

export function uid(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

export function createStep(template: ProtocolStepTemplate, id = uid('step')): ProtocolStep {
  return {
    id,
    templateStepId: template.id,
    name: template.name,
    duration: template.duration,
    constraint: template.constraint,
    note: template.note,
    status: 'pending',
    plannedStart: null,
    plannedEnd: null,
  };
}

export function createRun(template: ProtocolTemplate, anchorStart: string, id = uid('run')): ProtocolRun {
  return {
    id,
    templateId: template.id,
    name: template.name,
    anchorStart,
    steps: template.steps.map((step) => createStep(step)),
  };
}

function completeSeedStep(step: ProtocolStep, start: string, end: string): void {
  step.status = 'done';
  step.plannedStart = start;
  step.plannedEnd = end;
  step.actualStart = start;
  step.actualEnd = end;
}

export function createInitialState(now = new Date()): PlannerState {
  const today = toDateKey(now);
  const at = (minutes: number) => atMinutes(today, minutes).toISOString();
  const dmTemplate = PROTOCOL_TEMPLATES[0];
  const aggregatesTemplate = PROTOCOL_TEMPLATES[1];
  const dm = createRun(dmTemplate, at(10 * 60), 'run-dm');
  const aggregates = createRun(aggregatesTemplate, at(14 * 60), 'run-aggregates');

  if (now.getTime() >= atMinutes(today, 10 * 60 + 30).getTime()) {
    completeSeedStep(dm.steps[0], at(10 * 60), at(10 * 60 + 30));
  }
  if (now.getTime() >= atMinutes(today, 17 * 60).getTime()) {
    completeSeedStep(aggregates.steps[0], at(14 * 60), at(17 * 60));
  }
  if (now.getTime() >= atMinutes(today, 19 * 60 + 45).getTime()) {
    completeSeedStep(aggregates.steps[1], at(19 * 60 + 30), at(19 * 60 + 45));
  }

  const cleaningDone = now.getTime() >= atMinutes(today, 18 * 60).getTime();

  return {
    version: 1,
    reserveMinutes: 45,
    capacity: DEFAULT_CAPACITY.map((slot) => ({ ...slot })),
    templates: PROTOCOL_TEMPLATES.map((template) => ({
      ...template,
      steps: template.steps.map((step) => ({ ...step, constraint: step.constraint ? { ...step.constraint } : undefined })),
    })),
    meetings: [
      {
        id: 'meeting-lab',
        title: 'Lab meeting',
        start: at(11 * 60),
        end: at(11 * 60 + 30),
        location: 'Seminar room',
      },
    ],
    tasks: [
      {
        id: 'task-cleaning',
        title: 'Clean the bench',
        date: today,
        duration: 60,
        priority: 'low',
        preferredStart: 17 * 60,
        plannedStart: cleaningDone ? at(17 * 60) : null,
        plannedEnd: cleaningDone ? at(18 * 60) : null,
        done: cleaningDone,
      },
    ],
    runs: [dm, aggregates],
  };
}
