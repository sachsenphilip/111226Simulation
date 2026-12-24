import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddDialog, ItemDialog, StepDialog } from './components/Dialogs';
import { Icon } from './components/Icon';
import { ProtocolRail } from './components/ProtocolRail';
import { Timeline } from './components/Timeline';
import { createInitialState, createRun, uid } from './data';
import { schedulePlanner } from './lib/scheduler';
import {
  addDaysKey,
  atMinutes,
  formatDateLong,
  formatTime,
  getStepTiming,
  isOverlap,
  MINUTE_MS,
  toDateKey,
} from './lib/time';
import type {
  DateKey,
  IsoDate,
  PlannerState,
  TaskPriority,
  TimelineItem,
  TimingConflict,
} from './types';
import './styles.css';

const STORAGE_KEY = 'still-planner-v1';

type ModalState =
  | { kind: 'add'; defaultStart?: number; initialMode?: 'protocol' | 'task' | 'meeting' }
  | { kind: 'step'; runId: string; stepId: string }
  | { kind: 'item'; itemId: string }
  | null;

function loadState(): PlannerState {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as PlannerState;
      if (parsed.version === 1 && Array.isArray(parsed.runs) && Array.isArray(parsed.tasks)) return parsed;
    }
  } catch {
    return createInitialState();
  }
  return createInitialState();
}

function greetingFor(date: Date): string {
  if (date.getHours() < 12) return 'Good morning.';
  if (date.getHours() < 18) return 'Good afternoon.';
  return 'Good evening.';
}

function isMovableItem(item: TimelineItem, state: PlannerState): boolean {
  if (item.kind === 'protocol') return item.status === 'pending';
  if (item.kind === 'task') {
    const task = state.tasks.find((candidate) => candidate.id === item.taskId);
    return task ? !task.done : false;
  }
  return false;
}

export default function App() {
  const [state, setState] = useState<PlannerState>(loadState);
  const [selectedDate, setSelectedDate] = useState<DateKey>(() => toDateKey(new Date()));
  const [activeRunId, setActiveRunId] = useState('run-aggregates');
  const [now, setNow] = useState(() => new Date());
  const [modal, setModal] = useState<ModalState>(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduled = useMemo(() => schedulePlanner(state), [state]);
  const viewState = scheduled.state;
  const today = toDateKey(now);
  const activeRun = viewState.runs.find((run) => run.id === activeRunId) ?? viewState.runs[0];
  const visibleItems = useMemo(() => {
    const dayStart = atMinutes(selectedDate, 0).getTime();
    const dayEnd = atMinutes(addDaysKey(selectedDate, 1), 0).getTime();
    return scheduled.items.filter((item) => {
      const start = new Date(item.start).getTime();
      const end = new Date(item.end).getTime();
      return start < dayEnd && end > dayStart;
    });
  }, [scheduled.items, selectedDate]);
  const visibleTasks = viewState.tasks.filter((task) => task.date === selectedDate);
  const selectedStepRun = modal?.kind === 'step'
    ? viewState.runs.find((run) => run.id === modal.runId)
    : undefined;
  const selectedStep = selectedStepRun?.steps.find((step) => step.id === (modal?.kind === 'step' ? modal.stepId : ''));
  const selectedItemFromSchedule = modal?.kind === 'item'
    ? scheduled.items.find((item) => item.id === modal.itemId)
    : undefined;
  const selectedTask = modal?.kind === 'item'
    ? viewState.tasks.find((task) => `task-${task.id}` === modal.itemId)
      ?? (selectedItemFromSchedule?.taskId
        ? viewState.tasks.find((task) => task.id === selectedItemFromSchedule.taskId)
        : undefined)
    : undefined;
  const selectedItem = selectedItemFromSchedule ?? (selectedTask ? {
    id: `task-${selectedTask.id}`,
    kind: 'task' as const,
    title: selectedTask.title,
    subtitle: 'Movable work',
    start: selectedTask.plannedStart ?? atMinutes(selectedTask.date, selectedTask.preferredStart ?? 0).toISOString(),
    end: selectedTask.plannedEnd ?? atMinutes(selectedTask.date, (selectedTask.preferredStart ?? 0) + selectedTask.duration).toISOString(),
    fixed: false,
    taskId: selectedTask.id,
    conflict: selectedTask.conflict,
  } : undefined);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 4200);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast('Local saving is unavailable in this browser.');
    }
  }, [state, showToast]);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const closeModal = useCallback(() => setModal(null), []);

  const goToToday = () => setSelectedDate(toDateKey(new Date()));
  const navigateDate = (amount: number) => setSelectedDate((current) => addDaysKey(current, amount));
  const openAdd = (defaultStart?: number, initialMode?: 'protocol' | 'task' | 'meeting') => {
    setModal({ kind: 'add', defaultStart, initialMode });
  };

  const changeReserve = (amount: number) => {
    setState((current) => ({
      ...current,
      reserveMinutes: Math.max(0, Math.min(120, current.reserveMinutes + amount)),
    }));
  };

  const addProtocol = (templateId: string, start: IsoDate): string | void => {
    const template = state.templates.find((item) => item.id === templateId);
    if (!template) return 'That protocol is no longer available.';
    if (!Number.isFinite(new Date(start).getTime())) return 'Choose a valid start time.';
    const run = createRun(template, start);
    setState((current) => ({ ...current, runs: [...current.runs, run] }));
    setActiveRunId(run.id);
    setSelectedDate(toDateKey(new Date(start)));
    showToast(`${template.name} added · dependent steps are being placed`);
  };

  const addTask = (
    title: string,
    date: DateKey,
    duration: number,
    priority: TaskPriority,
    preferredStart: number,
  ): string | void => {
    if (!Number.isFinite(duration) || duration < 5) return 'Use a duration of at least 5 minutes.';
    const task = {
      id: uid('task'),
      title,
      date,
      duration,
      priority,
      preferredStart,
      plannedStart: null,
      plannedEnd: null,
      done: false,
    };
    setState((current) => ({ ...current, tasks: [...current.tasks, task] }));
    setSelectedDate(date);
    showToast(`${title} added · looking for open capacity`);
  };

  const addMeeting = (title: string, start: IsoDate, end: IsoDate, location: string): string | void => {
    const startMs = new Date(start).getTime();
    const endMs = new Date(end).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 'Choose a valid meeting time.';
    const collision = scheduled.items.find((item) => !isMovableItem(item, viewState) && isOverlap(
      startMs,
      endMs,
      new Date(item.start).getTime(),
      new Date(item.end).getTime(),
    ));
    if (collision) return `That overlaps “${collision.title}”. Choose another time.`;
    setState((current) => ({
      ...current,
      meetings: [...current.meetings, { id: uid('meeting'), title, start, end, location: location || undefined }],
    }));
    setSelectedDate(toDateKey(new Date(start)));
    showToast(`${title} pinned · the day will work around it`);
  };

  const completeStep = (runId: string, stepId: string, completedAt: IsoDate): string | void => {
    const completedMs = new Date(completedAt).getTime();
    if (!Number.isFinite(completedMs)) return 'Choose a valid completion time.';
    const sourceRun = state.runs.find((run) => run.id === runId);
    const sourceStep = sourceRun?.steps.find((step) => step.id === stepId);
    const scheduledRun = viewState.runs.find((run) => run.id === runId);
    const scheduledStep = scheduledRun?.steps.find((step) => step.id === stepId);
    if (!sourceRun || !sourceStep || !scheduledStep) return 'That step could not be found.';
    const stepIndex = sourceRun.steps.findIndex((step) => step.id === stepId);
    const previous = stepIndex > 0 ? scheduledRun?.steps[stepIndex - 1] : undefined;
    const previousTiming = previous ? getStepTiming(previous) : null;
    if (previousTiming && completedMs < new Date(previousTiming.end).getTime()) {
      return 'This step cannot finish before the previous step finishes.';
    }
    const plannedStart = scheduledStep.plannedStart ?? sourceStep.actualStart;
    let actualStart = sourceStep.actualStart ?? plannedStart ?? new Date(completedMs - sourceStep.duration * MINUTE_MS).toISOString();
    if (new Date(actualStart).getTime() >= completedMs) {
      actualStart = new Date(completedMs - sourceStep.duration * MINUTE_MS).toISOString();
    }
    const actualStartMs = new Date(actualStart).getTime();
    const actualCollision = scheduled.items.find((item) => (
      item.id !== `step-${runId}-${stepId}`
      && !isMovableItem(item, viewState)
      && isOverlap(actualStartMs, completedMs, new Date(item.start).getTime(), new Date(item.end).getTime())
    ));
    if (actualCollision) return `That actual time overlaps “${actualCollision.title}”. Choose another completion time.`;
    setState((current) => ({
      ...current,
      runs: current.runs.map((run) => run.id !== runId ? run : {
        ...run,
        steps: run.steps.map((step) => step.id !== stepId ? step : {
          ...step,
          status: 'done',
          plannedStart: actualStart,
          plannedEnd: completedAt,
          actualStart,
          actualEnd: completedAt,
          conflict: undefined,
        }),
      }),
    }));
    const dependentCount = sourceRun.steps.length - stepIndex - 1;
    showToast(`${sourceStep.name} complete · ${dependentCount} dependent ${dependentCount === 1 ? 'step' : 'steps'} recalculated`);
  };

  const updateAnchor = (runId: string, start: IsoDate): string | void => {
    if (!Number.isFinite(new Date(start).getTime())) return 'Choose a valid start time.';
    const run = state.runs.find((item) => item.id === runId);
    if (!run) return 'That protocol could not be found.';
    if (run.steps[0]?.status === 'done') return 'A completed first step keeps its actual time.';
    setState((current) => ({
      ...current,
      runs: current.runs.map((item) => item.id === runId ? { ...item, anchorStart: start } : item),
    }));
    showToast('Start updated · the chain has been recalculated');
  };

  const toggleTask = (taskId: string) => {
    const task = viewState.tasks.find((item) => item.id === taskId);
    if (!task) return;
    if (!task.done && !task.plannedStart) {
      showToast('This task needs a conflict-free time before it can be completed.');
      return;
    }
    setState((current) => ({
      ...current,
      tasks: current.tasks.map((item) => item.id === taskId ? { ...item, done: !item.done } : item),
    }));
    showToast(task.done ? `${task.title} moved back to movable work` : `${task.title} completed`);
  };

  const selectItem = (item: TimelineItem) => {
    if (item.kind === 'protocol' && item.runId && item.stepId) {
      setActiveRunId(item.runId);
      setModal({ kind: 'step', runId: item.runId, stepId: item.stepId });
    } else {
      setModal({ kind: 'item', itemId: item.id });
    }
  };

  const selectConflict = (conflict: TimingConflict) => {
    if (conflict.runId && conflict.stepId) {
      setActiveRunId(conflict.runId);
      setModal({ kind: 'step', runId: conflict.runId, stepId: conflict.stepId });
      return;
    }
    if (conflict.taskId) {
      setModal({ kind: 'item', itemId: `task-${conflict.taskId}` });
      return;
    }
    showToast(conflict.message);
  };

  const deleteItem = (item: TimelineItem) => {
    if (item.meetingId) {
      setState((current) => ({ ...current, meetings: current.meetings.filter((meeting) => meeting.id !== item.meetingId) }));
      showToast('Meeting removed · capacity is available again');
    } else if (item.taskId) {
      setState((current) => ({ ...current, tasks: current.tasks.filter((task) => task.id !== item.taskId) }));
      showToast('Task removed');
    }
    closeModal();
  };

  const resetDemo = () => {
    const fresh = createInitialState(new Date());
    setState(fresh);
    setSelectedDate(toDateKey(new Date()));
    setActiveRunId('run-aggregates');
    closeModal();
    showToast('The example day has been restored');
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" type="button" onClick={goToToday} aria-label="Still — go to today">
          <span className="brand-mark"><span /><span /><span /></span>
          <span className="brand-word">still<span>.</span></span>
        </button>
        <span className="topbar-note">A PLANNER FOR STRUCTURED WORK</span>
        <div className="topbar-actions">
          <span className="save-status"><span className="save-dot" /> Saved locally</span>
          <button className="icon-button" type="button" aria-label="Restore example day" title="Restore example day" onClick={resetDemo}>
            <Icon name="rotate" size={17} />
          </button>
        </div>
      </header>

      <main>
        <section className="day-heading">
          <div>
            <p className="eyebrow">{formatDateLong(selectedDate)}</p>
            <h1>{selectedDate === today ? greetingFor(now) : 'A day with room.'}</h1>
            <p className="day-subtitle">Structured work, relative time, and room for the unexpected.</p>
          </div>
          <div className="date-controls" aria-label="Change day">
            <button className="icon-button" type="button" aria-label="Previous day" onClick={() => navigateDate(-1)}><Icon name="arrow-left" size={17} /></button>
            <button className="today-button" type="button" onClick={goToToday}>Today</button>
            <button className="icon-button" type="button" aria-label="Next day" onClick={() => navigateDate(1)}><Icon name="arrow-right" size={17} /></button>
          </div>
        </section>

        <div className="workspace">
          <section className="day-panel">
            <div className="day-panel-header">
              <div>
                <h2>{selectedDate === today ? 'Today’s shape' : 'Day shape'}</h2>
                <p>{visibleItems.length} {visibleItems.length === 1 ? 'block' : 'blocks'} · capacity, not a grid</p>
              </div>
              <div className="day-actions">
                <div className="reserve-control" title="Unscheduled time protected at the end of the day">
                  <Icon name="leaf" size={14} />
                  <span>Reserve</span>
                  <button type="button" aria-label="Reduce reserve" onClick={() => changeReserve(-15)}>−</button>
                  <strong>{state.reserveMinutes}m</strong>
                  <button type="button" aria-label="Increase reserve" onClick={() => changeReserve(15)}>+</button>
                </div>
                <button className="button button-primary add-button" type="button" onClick={() => openAdd()}><Icon name="plus" size={15} /> Add</button>
              </div>
            </div>
            <Timeline
              date={selectedDate}
              capacity={viewState.capacity}
              reserveMinutes={viewState.reserveMinutes}
              items={visibleItems}
              now={now}
              onSelectItem={selectItem}
              onAddAt={openAdd}
            />
          </section>

          <ProtocolRail
            runs={viewState.runs}
            activeRunId={activeRun?.id ?? ''}
            now={now}
            reserveMinutes={viewState.reserveMinutes}
            conflicts={scheduled.conflicts}
            tasks={visibleTasks}
            onSelectRun={setActiveRunId}
            onSelectStep={(runId, stepId) => {
              setActiveRunId(runId);
              setModal({ kind: 'step', runId, stepId });
            }}
            onSelectConflict={selectConflict}
            onSelectTask={(taskId) => setModal({ kind: 'item', itemId: `task-${taskId}` })}
            onToggleTask={toggleTask}
            onAddTask={() => openAdd(undefined, 'task')}
          />
        </div>

        <section className="bottom-note">
          <span className="bottom-note-icon"><Icon name="flask" size={19} /></span>
          <p><strong>Not a calendar. A rhythm.</strong> Mark a step done and Still finds the next right moment.</p>
          <span className="bottom-note-time">{formatTime(now)} local</span>
        </section>
      </main>

      {modal?.kind === 'add' && (
        <AddDialog
          key={`${selectedDate}-${modal.defaultStart ?? 'default'}-${modal.initialMode ?? 'protocol'}`}
          date={selectedDate}
          defaultStart={modal.defaultStart}
          initialMode={modal.initialMode}
          templates={viewState.templates}
          onClose={closeModal}
          onAddProtocol={addProtocol}
          onAddTask={addTask}
          onAddMeeting={addMeeting}
        />
      )}
      {modal?.kind === 'step' && selectedStepRun && selectedStep && (
        <StepDialog
          run={selectedStepRun}
          step={selectedStep}
          now={now}
          onClose={closeModal}
          onComplete={completeStep}
          onUpdateAnchor={updateAnchor}
        />
      )}
      {modal?.kind === 'item' && selectedItem && (
        <ItemDialog
          item={selectedItem}
          task={selectedTask}
          unscheduled={selectedTask ? !selectedTask.plannedStart : false}
          onClose={closeModal}
          onToggleTask={toggleTask}
          onDelete={deleteItem}
        />
      )}
      {toast && <div className="toast" role="status"><Icon name="check" size={15} />{toast}</div>}
    </div>
  );
}
