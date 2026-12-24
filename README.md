# Still

A calm planner for people whose day is not a calendar. Still is a local-first React prototype for structured laboratory work: named capacity slots, relative-time protocol chains, movable tasks, and a deliberate reserve.

## Run

```bash
npm install
npm run dev -- --host 127.0.0.1
```

Open the loopback URL printed by Vite. The production build is available with `npm run build` and `npm run preview`.

## The scheduling model

- **Capacity, not hours.** Deep Thinking is protected, open slots hold structured work, lunch remains flexible in the UI, and the final part of the day is reserved. Adjacent open slots are merged when placing long protocols.
- **Fixed inputs stay fixed.** Meetings and completed steps are anchors. Adding a meeting can move pending work, but cannot overlap a fixed meeting or completed block.
- **Follow-ups are relative.** A step can have an earliest offset, a latest offset, an exact offset, or a next-day window. Offsets are measured from the previous step's actual finish when one exists, otherwise from its planned finish.
- **Real finishes recalculate the chain.** Completing a step opens an actual completion-time editor. Dependent steps are placed again from that timestamp.
- **Nights are allowed when the protocol requires them.** Time-critical relative steps can use time outside the usual capacity bands. Movable tasks cannot. Impossible windows are reported as conflicts instead of being silently overlapped.
- **Reserve is real capacity.** The reserve is subtracted from the last open slot before tasks and protocols are placed. It can be adjusted in 15-minute increments.

The example data includes Make DM, Make Aggregates, a fixed lab meeting, and a movable cleaning task. The Aggregates chain demonstrates a 2.5-hour earliest dilution, a 15–16-hour overnight window, and an exact 24-hour final dilution.

## Interactions

- Use the arrows or **Today** to move between days.
- Select a timeline block or chain step to inspect it and edit its actual completion time.
- Use **Add** for a protocol, task, or fixed meeting. The movable-work **Add** opens the task form directly.
- Select a movable task to inspect or remove it; use its circle to toggle completion.
- Adjust **Reserve** to rebalance the day. The reset icon restores the example day.
- Due-soon, happening-now, overdue, and conflict states appear in the supporting rail.

State is persisted in browser `localStorage` under `still-planner-v1`. Times are stored as ISO timestamps and displayed in the browser's local timezone. There is no backend or external font/request dependency. Calendar events are represented by the fixed-meeting input boundary; provider synchronization is outside this local prototype.

## Verification

```bash
npm test
npm run lint
npm run build
npm audit
```

The scheduler tests cover multi-day relative chains, actual-completion recalculation, next-day follow-ups, meetings and reserve enforcement, exact-window conflicts, and tasks that cannot fit outside the reserve.
