import type {
  ProtocolRun,
  ProtocolStep,
  Task,
  TimingConflict,
} from '../types';
import {
  formatDayRelative,
  formatDuration,
  formatRelative,
  formatTime,
  getStepTiming,
  MINUTE_MS,
  toDateKey,
} from '../lib/time';
import { Icon } from './Icon';

interface ProtocolRailProps {
  runs: ProtocolRun[];
  activeRunId: string;
  now: Date;
  reserveMinutes: number;
  conflicts: TimingConflict[];
  tasks: Task[];
  onSelectRun: (runId: string) => void;
  onSelectStep: (runId: string, stepId: string) => void;
  onSelectConflict: (conflict: TimingConflict) => void;
  onSelectTask: (taskId: string) => void;
  onToggleTask: (taskId: string) => void;
  onAddTask: () => void;
}

interface PendingStep {
  run: ProtocolRun;
  step: ProtocolStep;
  start: number;
  end: number;
}

function pendingSteps(runs: ProtocolRun[]): PendingStep[] {
  return runs.flatMap((run) => run.steps.flatMap((step) => {
    if (step.status === 'done') return [];
    const timing = getStepTiming(step);
    if (!timing) return [];
    return [{
      run,
      step,
      start: new Date(timing.start).getTime(),
      end: new Date(timing.end).getTime(),
    }];
  })).sort((a, b) => a.start - b.start);
}

export function ProtocolRail({
  runs,
  activeRunId,
  now,
  reserveMinutes,
  conflicts,
  tasks,
  onSelectRun,
  onSelectStep,
  onSelectConflict,
  onSelectTask,
  onToggleTask,
  onAddTask,
}: ProtocolRailProps) {
  const activeRun = runs.find((run) => run.id === activeRunId) ?? runs[0];
  const pending = pendingSteps(runs);
  const nowMs = now.getTime();
  const happening = pending.find((item) => nowMs >= item.start && nowMs < item.end);
  const soon = pending.find((item) => item.start > nowMs && item.start - nowMs <= 15 * MINUTE_MS);
  const overdue = pending.find((item) => item.end <= nowMs && toDateKey(item.start) === toDateKey(now));
  const attention = happening ?? soon ?? overdue;
  const attentionLabel = happening ? 'Happening now' : soon ? 'Start soon' : 'Needs attention';
  const currentStep = activeRun?.steps.find((step) => step.status === 'pending');
  const currentTiming = currentStep ? getStepTiming(currentStep) : null;
  const doneCount = activeRun?.steps.filter((step) => step.status === 'done').length ?? 0;
  const totalCount = activeRun?.steps.length ?? 0;
  const progress = totalCount ? (doneCount / totalCount) * 100 : 0;

  return (
    <aside className="right-rail">
      {attention && (
        <button
          className={`due-banner ${overdue && !happening && !soon ? 'is-overdue' : ''}`}
          type="button"
          onClick={() => onSelectStep(attention.run.id, attention.step.id)}
        >
          <span className="due-pulse" />
          <span className="due-copy">
            <strong>{attentionLabel} · {attention.step.name}</strong>
            <span>{formatTime(attention.start)} · {formatRelative(attention.start, now)}</span>
          </span>
          <Icon name="arrow-up-right" size={16} />
        </button>
      )}

      {conflicts.length > 0 && (
        <div className="conflict-banner">
          <Icon name="alert" size={17} />
          <div>
            <strong>{conflicts.length === 1 ? 'One timing conflict' : `${conflicts.length} timing conflicts`}</strong>
            <button type="button" onClick={() => onSelectConflict(conflicts[0])}>{conflicts[0].message}</button>
          </div>
        </div>
      )}

      {activeRun && (
        <>
          <div className="run-switcher" aria-label="Active protocols">
            {runs.map((run) => (
              <button
                className={run.id === activeRun.id ? 'is-active' : ''}
                key={run.id}
                type="button"
                onClick={() => onSelectRun(run.id)}
              >
                {run.name}
              </button>
            ))}
          </div>
          <section className="motion-card">
            <div className="motion-orbit" />
            <div className="motion-topline">
              <span className="eyebrow eyebrow-light">In motion</span>
              <span className="live-indicator"><span /> live</span>
            </div>
            <h2>{activeRun.name}</h2>
            <p className="motion-step-name">{currentStep?.name ?? 'Every step is complete'}</p>
            <div className="motion-time">
              {currentTiming ? (
                <>
                  <span>{formatTime(currentTiming.start)}</span>
                  <span className="motion-time-divider">—</span>
                  <span>{formatTime(currentTiming.end)}</span>
                </>
              ) : (
                <span className="motion-time-small">Find a time</span>
              )}
            </div>
            <div className="motion-date">
              {currentTiming ? `${formatDayRelative(toDateKey(currentTiming.start), now)} · ${formatRelative(currentTiming.start, now)}` : 'This step needs attention'}
            </div>
            <div className="progress-track" aria-label={`${doneCount} of ${totalCount} steps complete`}>
              <span style={{ width: `${progress}%` }} />
            </div>
            <div className="progress-copy">
              <span>{doneCount} of {totalCount} steps complete</span>
              <span>{currentStep ? formatDuration(currentStep.duration) : 'Done'}</span>
            </div>
            {currentStep && (
              <button className="button button-light motion-button" type="button" onClick={() => onSelectStep(activeRun.id, currentStep.id)}>
                {currentStep.status === 'done' ? 'View step' : 'Complete step'}
                <Icon name="arrow-up-right" size={16} />
              </button>
            )}
          </section>

          <section className="rail-section chain-section">
            <div className="section-heading">
              <h3>Protocol chain</h3>
              <span>{totalCount} steps</span>
            </div>
            <div className="chain-list">
              {activeRun.steps.map((step, index) => {
                const timing = getStepTiming(step);
                const isCurrent = currentStep?.id === step.id;
                return (
                  <button
                    className={`chain-item ${step.status === 'done' ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''} ${step.conflict ? 'has-conflict' : ''}`}
                    key={step.id}
                    type="button"
                    onClick={() => onSelectStep(activeRun.id, step.id)}
                  >
                    <span className="chain-marker">
                      {step.status === 'done' ? <Icon name="check" size={13} /> : index + 1}
                    </span>
                    <span className="chain-copy">
                      <strong>{step.name}</strong>
                      <span>{step.constraint?.label ?? 'Starts the chain'} · {formatDuration(step.duration)}</span>
                      <span className="chain-time">
                        {timing ? `${formatDayRelative(toDateKey(timing.start), now)} · ${formatTime(timing.start)}` : 'No conflict-free time'}
                      </span>
                    </span>
                    {step.conflict ? <Icon name="alert" size={15} /> : <Icon name="chevron-down" size={14} />}
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}

      <section className="rail-section tasks-section">
        <div className="section-heading">
          <h3>Movable work</h3>
          <button className="text-button" type="button" onClick={onAddTask}><Icon name="plus" size={13} /> Add</button>
        </div>
        <div className="task-list">
          {tasks.length === 0 && <p className="empty-copy">Nothing movable due on this day.</p>}
          {tasks.map((task) => (
            <div className={`task-row ${task.done ? 'is-done' : ''}`} key={task.id}>
              <button
                className="task-check"
                type="button"
                aria-label={task.done ? `Mark ${task.title} not done` : `Mark ${task.title} done`}
                onClick={() => onToggleTask(task.id)}
              >
                {task.done && <Icon name="check" size={12} />}
              </button>
              <button className="task-copy" type="button" onClick={() => onSelectTask(task.id)}>
                <strong>{task.title}</strong>
                <span>{formatDuration(task.duration)} · {task.priority} priority</span>
                {task.conflict && <span className="task-conflict">{task.conflict}</span>}
              </button>
              <span className="task-time">{task.plannedStart ? formatTime(task.plannedStart) : '—'}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="rail-note">
        <Icon name="leaf" size={17} />
        <span><strong>{reserveMinutes} minutes stay unplanned.</strong><br />A little reserve for the unexpected.</span>
      </div>
    </aside>
  );
}
