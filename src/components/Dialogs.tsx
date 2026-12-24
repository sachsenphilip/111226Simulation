import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type {
  DateKey,
  IsoDate,
  ProtocolRun,
  ProtocolStep,
  ProtocolTemplate,
  Task,
  TaskPriority,
  TimelineItem,
} from '../types';
import {
  formatDateLong,
  formatDuration,
  formatMinutes,
  formatTime,
  fromLocalInput,
  getStepTiming,
  toDateKey,
  toLocalInput,
} from '../lib/time';
import { Icon } from './Icon';

interface ModalShellProps {
  eyebrow?: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

function ModalShell({ eyebrow, title, onClose, children }: ModalShellProps) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <div>
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h2>{title}</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close dialog" onClick={onClose}>
            <Icon name="x" size={18} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

type AddMode = 'protocol' | 'task' | 'meeting';

interface AddDialogProps {
  date: DateKey;
  defaultStart?: number;
  initialMode?: AddMode;
  templates: ProtocolTemplate[];
  onClose: () => void;
  onAddProtocol: (templateId: string, start: IsoDate) => string | void;
  onAddTask: (title: string, date: DateKey, duration: number, priority: TaskPriority, preferredStart: number) => string | void;
  onAddMeeting: (title: string, start: IsoDate, end: IsoDate, location: string) => string | void;
}

export function AddDialog({
  date,
  defaultStart,
  initialMode = 'protocol',
  templates,
  onClose,
  onAddProtocol,
  onAddTask,
  onAddMeeting,
}: AddDialogProps) {
  const [mode, setMode] = useState<AddMode>(initialMode);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const [protocolDate, setProtocolDate] = useState(date);
  const [protocolTime, setProtocolTime] = useState(formatMinutes(defaultStart ?? 10 * 60));
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDate, setTaskDate] = useState(date);
  const [taskDuration, setTaskDuration] = useState(60);
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('normal');
  const [taskTime, setTaskTime] = useState(formatMinutes(14 * 60));
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(date);
  const [meetingStart, setMeetingStart] = useState('11:00');
  const [meetingEnd, setMeetingEnd] = useState('11:30');
  const [meetingLocation, setMeetingLocation] = useState('');
  const [error, setError] = useState('');
  const selectedTemplate = templates.find((template) => template.id === templateId) ?? templates[0];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    let result: string | void;
    if (mode === 'protocol') {
      if (!selectedTemplate) {
        setError('Choose a protocol to add.');
        return;
      }
      result = onAddProtocol(selectedTemplate.id, fromLocalInput(`${protocolDate}T${protocolTime}`));
    } else if (mode === 'task') {
      if (!taskTitle.trim()) {
        setError('Give the task a name.');
        return;
      }
      result = onAddTask(taskTitle.trim(), taskDate, taskDuration, taskPriority, Number(taskTime.split(':')[0]) * 60 + Number(taskTime.split(':')[1]));
    } else {
      if (!meetingTitle.trim()) {
        setError('Give the meeting a name.');
        return;
      }
      const start = fromLocalInput(`${meetingDate}T${meetingStart}`);
      const end = fromLocalInput(`${meetingDate}T${meetingEnd}`);
      if (new Date(end).getTime() <= new Date(start).getTime()) {
        setError('The meeting must end after it starts.');
        return;
      }
      result = onAddMeeting(meetingTitle.trim(), start, end, meetingLocation.trim());
    }
    if (result) setError(result);
    else onClose();
  };

  return (
    <ModalShell eyebrow="Add to your day" title="What needs to happen?" onClose={onClose}>
      <div className="mode-tabs" role="tablist" aria-label="Item type">
        {(['protocol', 'task', 'meeting'] as AddMode[]).map((item) => (
          <button
            className={mode === item ? 'is-active' : ''}
            key={item}
            type="button"
            role="tab"
            aria-selected={mode === item}
            onClick={() => { setMode(item); setError(''); }}
          >
            <Icon name={item === 'protocol' ? 'flask' : item === 'task' ? 'leaf' : 'calendar'} size={15} />
            {item === 'protocol' ? 'Protocol' : item === 'task' ? 'Task' : 'Meeting'}
          </button>
        ))}
      </div>
      <form onSubmit={submit}>
        {mode === 'protocol' && (
          <>
            <div className="template-options">
              {templates.map((template) => (
                <button
                  className={`template-option ${selectedTemplate?.id === template.id ? 'is-selected' : ''}`}
                  key={template.id}
                  type="button"
                  onClick={() => setTemplateId(template.id)}
                >
                  <span className="template-option-top"><Icon name="flask" size={16} /><span>{template.steps.length} steps</span></span>
                  <strong>{template.name}</strong>
                  <span>{template.description}</span>
                  <small>{formatDuration(template.steps.reduce((total, step) => total + step.duration, 0))} of hands-on time</small>
                </button>
              ))}
            </div>
            <div className="form-grid two-columns">
              <label>Start date<input type="date" value={protocolDate} onChange={(event) => setProtocolDate(event.target.value)} required /></label>
              <label>Earliest start<input type="time" value={protocolTime} onChange={(event) => setProtocolTime(event.target.value)} required /></label>
            </div>
            <p className="form-hint"><Icon name="rotate" size={14} /> The first step finds capacity. Every follow-up is placed from the previous finish.</p>
          </>
        )}
        {mode === 'task' && (
          <>
            <label className="full-field">Task name<input autoFocus value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="e.g. Clean the bench" required /></label>
            <div className="form-grid two-columns">
              <label>Due date<input type="date" value={taskDate} onChange={(event) => setTaskDate(event.target.value)} required /></label>
              <label>Duration (minutes)<input type="number" min="5" step="5" value={taskDuration} onChange={(event) => setTaskDuration(Number(event.target.value))} required /></label>
              <label>Priority<select value={taskPriority} onChange={(event) => setTaskPriority(event.target.value as TaskPriority)}><option value="low">Low · movable</option><option value="normal">Normal</option><option value="high">High</option></select></label>
              <label>Prefer after<input type="time" value={taskTime} onChange={(event) => setTaskTime(event.target.value)} required /></label>
            </div>
            <p className="form-hint"><Icon name="leaf" size={14} /> Tasks fit into open capacity and never consume the reserve.</p>
          </>
        )}
        {mode === 'meeting' && (
          <>
            <label className="full-field">Meeting name<input autoFocus value={meetingTitle} onChange={(event) => setMeetingTitle(event.target.value)} placeholder="e.g. Lab meeting" required /></label>
            <label className="full-field">Location <span className="optional">optional</span><input value={meetingLocation} onChange={(event) => setMeetingLocation(event.target.value)} placeholder="Seminar room" /></label>
            <div className="form-grid meeting-date-grid">
              <label>Date<input type="date" value={meetingDate} onChange={(event) => setMeetingDate(event.target.value)} required /></label>
              <label>Starts<input type="time" value={meetingStart} onChange={(event) => setMeetingStart(event.target.value)} required /></label>
              <label>Ends<input type="time" value={meetingEnd} onChange={(event) => setMeetingEnd(event.target.value)} required /></label>
            </div>
            <p className="form-hint"><Icon name="calendar" size={14} /> Meetings are fixed. Still will work around them, never through them.</p>
          </>
        )}
        {error && <p className="form-error" role="alert"><Icon name="alert" size={14} />{error}</p>}
        <div className="form-actions">
          <button className="button button-secondary" type="button" onClick={onClose}>Cancel</button>
          <button className="button button-primary" type="submit">Add {mode}<Icon name="arrow-right" size={15} /></button>
        </div>
      </form>
    </ModalShell>
  );
}

interface StepDialogProps {
  run: ProtocolRun;
  step: ProtocolStep;
  now: Date;
  onClose: () => void;
  onComplete: (runId: string, stepId: string, completedAt: IsoDate) => string | void;
  onUpdateAnchor: (runId: string, start: IsoDate) => string | void;
}

export function StepDialog({ run, step, now, onClose, onComplete, onUpdateAnchor }: StepDialogProps) {
  const [completedAt, setCompletedAt] = useState(toLocalInput(step.actualEnd ?? now));
  const [anchorStart, setAnchorStart] = useState(toLocalInput(run.anchorStart));
  const [error, setError] = useState('');
  const timing = getStepTiming(step);
  const stepIndex = run.steps.findIndex((item) => item.id === step.id);
  const isFirst = stepIndex === 0;

  const complete = (event: FormEvent) => {
    event.preventDefault();
    if (!completedAt || !Number.isFinite(new Date(completedAt).getTime())) {
      setError('Choose a valid completion time.');
      return;
    }
    const result = onComplete(run.id, step.id, fromLocalInput(completedAt));
    if (result) setError(result);
    else onClose();
  };

  const updateAnchor = (event: FormEvent) => {
    event.preventDefault();
    const result = onUpdateAnchor(run.id, fromLocalInput(anchorStart));
    if (result) setError(result);
    else onClose();
  };

  return (
    <ModalShell eyebrow={`${run.name} · step ${stepIndex + 1} of ${run.steps.length}`} title={step.name} onClose={onClose}>
      <div className="step-status-line">
        <span className={`status-pill ${step.status === 'done' ? 'is-complete' : ''}`}>
          {step.status === 'done' ? <Icon name="check" size={12} /> : <span className="status-dot" />}
          {step.status === 'done' ? 'Completed' : 'Pending'}
        </span>
        <span>{formatDuration(step.duration)}</span>
      </div>
      <div className="step-timing-card">
        <div><span>Scheduled</span><strong>{timing ? `${formatTime(timing.start)}–${formatTime(timing.end)}` : 'No time yet'}</strong><small>{timing ? formatDateLong(toDateKey(timing.start)) : 'Resolve the timing conflict'}</small></div>
        <Icon name="clock" size={21} />
      </div>
      <div className="constraint-note">
        <Icon name="rotate" size={17} />
        <div><strong>{step.constraint?.label ?? 'Starts the chain'}</strong><p>{step.note ?? 'This is the anchor for the rest of the protocol.'}</p></div>
      </div>
      {step.conflict && <p className="form-error" role="alert"><Icon name="alert" size={14} />{step.conflict}</p>}
      {isFirst && step.status === 'pending' && (
        <form className="anchor-form" onSubmit={updateAnchor}>
          <label className="full-field">First step’s earliest start<input type="datetime-local" value={anchorStart} onChange={(event) => setAnchorStart(event.target.value)} required /></label>
          <button className="button button-secondary" type="submit">Update start</button>
        </form>
      )}
      <form onSubmit={complete}>
        <label className="full-field">{step.status === 'done' ? 'Actual completion time' : 'When did it actually finish?'}<input type="datetime-local" value={completedAt} onChange={(event) => setCompletedAt(event.target.value)} required /></label>
        <p className="form-hint"><Icon name="rotate" size={14} /> Every dependent step recalculates from this real timestamp.</p>
        {error && <p className="form-error" role="alert"><Icon name="alert" size={14} />{error}</p>}
        <div className="form-actions">
          <button className="button button-secondary" type="button" onClick={onClose}>Cancel</button>
          <button className="button button-primary" type="submit">{step.status === 'done' ? 'Save completion' : 'Mark done & recalculate'}<Icon name="check" size={15} /></button>
        </div>
      </form>
    </ModalShell>
  );
}

interface ItemDialogProps {
  item: TimelineItem;
  task?: Task;
  unscheduled?: boolean;
  onClose: () => void;
  onToggleTask?: (taskId: string) => void;
  onDelete?: (item: TimelineItem) => void;
}

export function ItemDialog({ item, task, unscheduled = false, onClose, onToggleTask, onDelete }: ItemDialogProps) {
  return (
    <ModalShell eyebrow={item.kind === 'meeting' ? 'Fixed commitment' : 'Movable work'} title={item.title} onClose={onClose}>
      <div className="step-timing-card">
        <div><span>{unscheduled ? 'Due' : formatDateLong(toDateKey(item.start))}</span><strong>{unscheduled ? 'No time yet' : `${formatTime(item.start)}–${formatTime(item.end)}`}</strong><small>{unscheduled ? formatDateLong(toDateKey(item.start)) : item.subtitle}</small></div>
        <Icon name={item.kind === 'meeting' ? 'calendar' : 'leaf'} size={21} />
      </div>
      <p className="item-dialog-copy">{item.kind === 'meeting' ? 'Pinned from the calendar. Still protects this time when placing every other block.' : 'This task can move to another open moment on its due day. The reserve stays untouched.'}</p>
      {task?.conflict && <p className="form-error" role="alert"><Icon name="alert" size={14} />{task.conflict}</p>}
      <div className="form-actions item-dialog-actions">
        {onDelete && <button className="text-button danger-button" type="button" onClick={() => onDelete(item)}><Icon name="trash" size={14} /> Remove</button>}
        <span className="action-spacer" />
        {task && onToggleTask && <button className="button button-secondary" type="button" onClick={() => { onToggleTask(task.id); onClose(); }}>{task.done ? 'Mark not done' : 'Mark done'}</button>}
        <button className="button button-primary" type="button" onClick={onClose}>Done</button>
      </div>
    </ModalShell>
  );
}
