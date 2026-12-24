export type DateKey = string;
export type IsoDate = string;
export type StepStatus = 'pending' | 'done';
export type TaskPriority = 'low' | 'normal' | 'high';
export type CapacityKind = 'focus' | 'open' | 'lunch';

export type StepConstraint =
  | {
      kind: 'relative';
      earliest?: number;
      latest?: number;
      exact?: number;
      label: string;
      allowOutside?: boolean;
    }
  | {
      kind: 'nextDay';
      start: number;
      end: number;
      label: string;
      allowOutside?: boolean;
    };

export interface ProtocolStepTemplate {
  id: string;
  name: string;
  duration: number;
  constraint?: StepConstraint;
  note?: string;
}

export interface ProtocolTemplate {
  id: string;
  name: string;
  description: string;
  steps: ProtocolStepTemplate[];
}

export interface ProtocolStep {
  id: string;
  templateStepId: string;
  name: string;
  duration: number;
  constraint?: StepConstraint;
  note?: string;
  status: StepStatus;
  plannedStart: IsoDate | null;
  plannedEnd: IsoDate | null;
  actualStart?: IsoDate;
  actualEnd?: IsoDate;
  conflict?: string;
}

export interface ProtocolRun {
  id: string;
  templateId: string;
  name: string;
  anchorStart: IsoDate;
  steps: ProtocolStep[];
}

export interface Meeting {
  id: string;
  title: string;
  start: IsoDate;
  end: IsoDate;
  location?: string;
}

export interface Task {
  id: string;
  title: string;
  date: DateKey;
  duration: number;
  priority: TaskPriority;
  preferredStart?: number;
  plannedStart: IsoDate | null;
  plannedEnd: IsoDate | null;
  done: boolean;
  conflict?: string;
}

export interface CapacitySlot {
  id: string;
  label: string;
  start: number;
  end: number;
  kind: CapacityKind;
  flexibleEnd?: number;
}

export interface PlannerState {
  version: 1;
  reserveMinutes: number;
  capacity: CapacitySlot[];
  templates: ProtocolTemplate[];
  meetings: Meeting[];
  tasks: Task[];
  runs: ProtocolRun[];
}

export interface TimingConflict {
  id: string;
  message: string;
  runId?: string;
  stepId?: string;
  taskId?: string;
}

export interface TimelineItem {
  id: string;
  kind: 'protocol' | 'task' | 'meeting';
  title: string;
  subtitle?: string;
  start: IsoDate;
  end: IsoDate;
  fixed: boolean;
  status?: StepStatus;
  runId?: string;
  stepId?: string;
  taskId?: string;
  meetingId?: string;
  conflict?: string;
}

export interface ScheduleResult {
  state: PlannerState;
  items: TimelineItem[];
  conflicts: TimingConflict[];
}

export interface StepTiming {
  start: IsoDate;
  end: IsoDate;
  actual: boolean;
}
