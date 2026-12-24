import type { CSSProperties } from 'react';
import type { CapacitySlot, DateKey, TimelineItem } from '../types';
import {
  atMinutes,
  formatDuration,
  formatMinutes,
  formatTime,
  MINUTE_MS,
  toDateKey,
} from '../lib/time';
import { Icon } from './Icon';

const DAY_START = 9 * 60;
const DAY_END = 19 * 60;
const PX_PER_MINUTE = 1.25;
const CANVAS_HEIGHT = (DAY_END - DAY_START) * PX_PER_MINUTE;

interface TimelineProps {
  date: DateKey;
  capacity: CapacitySlot[];
  reserveMinutes: number;
  items: TimelineItem[];
  now: Date;
  onSelectItem: (item: TimelineItem) => void;
  onAddAt: (minutes: number) => void;
}

interface PositionedItem {
  item: TimelineItem;
  style: CSSProperties;
  compact: boolean;
}

export function Timeline({
  date,
  capacity,
  reserveMinutes,
  items,
  now,
  onSelectItem,
  onAddAt,
}: TimelineProps) {
  const dayStart = atMinutes(date, DAY_START).getTime();
  const dayEnd = atMinutes(date, DAY_END).getTime();
  const visibleItems = items.filter((item) => {
    const start = new Date(item.start).getTime();
    const end = new Date(item.end).getTime();
    return start < dayEnd && end > dayStart;
  });
  const outsideItems = items.filter((item) => {
    const start = new Date(item.start).getTime();
    const end = new Date(item.end).getTime();
    const outside = start >= dayEnd || end <= dayStart;
    return outside && (toDateKey(item.start) === date || toDateKey(item.end) === date);
  });
  const positionedItems: PositionedItem[] = visibleItems.map((item) => {
    const start = Math.max(dayStart, new Date(item.start).getTime());
    const end = Math.min(dayEnd, new Date(item.end).getTime());
    const height = ((end - start) / MINUTE_MS) * PX_PER_MINUTE;
    return {
      item,
      compact: height < 62,
      style: {
        top: ((start - dayStart) / MINUTE_MS) * PX_PER_MINUTE,
        height: Math.max(28, height),
      },
    };
  });
  const openSlots = capacity.filter((slot) => slot.kind === 'open');
  const lastOpen = openSlots[openSlots.length - 1];
  const reserveStart = lastOpen ? Math.max(lastOpen.start, lastOpen.end - reserveMinutes) : DAY_END;
  const showNow = toDateKey(now) === date && now.getTime() >= dayStart && now.getTime() <= dayEnd;
  const nowTop = ((now.getTime() - dayStart) / MINUTE_MS) * PX_PER_MINUTE;
  const railLabels = [
    ...capacity.map((slot) => ({
      minutes: slot.start,
      time: formatMinutes(slot.start),
      label: slot.label,
      detail: slot.kind === 'focus'
        ? 'protected'
        : slot.kind === 'lunch'
          ? `flex to ${formatMinutes(slot.end)}`
          : slot.kind === 'open' && slot.id === lastOpen?.id
            ? `${reserveMinutes} min reserve`
            : 'capacity',
    })),
    { minutes: DAY_END, time: formatMinutes(DAY_END), label: '', detail: '' },
  ];

  return (
    <div className="timeline-wrap">
      <div className="timeline-grid">
        <div className="time-rail" style={{ height: CANVAS_HEIGHT }}>
          {railLabels.map((label, index) => (
            <div
              className={`rail-label ${index === railLabels.length - 1 ? 'rail-label-end' : ''}`}
              key={`${label.time}-${index}`}
              style={{ top: (label.minutes - DAY_START) * PX_PER_MINUTE }}
            >
              <span className="rail-time">{label.time}</span>
              {label.label && <span className="rail-slot-name">{label.label}</span>}
              {label.detail && <span className="rail-slot-detail">{label.detail}</span>}
            </div>
          ))}
        </div>
        <div className="timeline-canvas" style={{ height: CANVAS_HEIGHT }}>
          {capacity.map((slot) => {
            const top = (slot.start - DAY_START) * PX_PER_MINUTE;
            const height = (slot.end - slot.start) * PX_PER_MINUTE;
            return (
              <div
                className={`slot-band slot-${slot.kind}`}
                key={slot.id}
                style={{ top, height }}
              >
                <span className="slot-band-label">
                  {slot.kind === 'focus' ? 'protected focus' : slot.kind === 'lunch' ? 'flexible break' : 'open capacity'}
                </span>
                {slot.kind === 'open' && (
                  <button
                    className="slot-add"
                    type="button"
                    aria-label={`Add work at ${formatMinutes(slot.start)}`}
                    onClick={() => onAddAt(slot.start)}
                  >
                    <Icon name="plus" size={14} />
                  </button>
                )}
              </div>
            );
          })}
          {lastOpen && reserveMinutes > 0 && (
            <div
              className="reserve-band"
              style={{
                top: (reserveStart - DAY_START) * PX_PER_MINUTE,
                height: (lastOpen.end - reserveStart) * PX_PER_MINUTE,
              }}
            >
              <Icon name="leaf" size={13} />
              <span>Reserve · {reserveMinutes} min</span>
            </div>
          )}
          {positionedItems.map(({ item, style, compact }) => (
            <button
              className={`timeline-block block-${item.kind} ${compact ? 'is-compact' : ''} ${item.status === 'done' ? 'is-done' : ''} ${item.conflict ? 'has-conflict' : ''}`}
              key={item.id}
              style={style}
              type="button"
              onClick={() => onSelectItem(item)}
            >
              <span className="block-topline">
                <span className="block-time">{formatTime(item.start)}–{formatTime(item.end)}</span>
                {item.status === 'done' && <Icon name="check" size={13} />}
                {item.kind === 'meeting' && <Icon name="calendar" size={12} />}
              </span>
              <span className="block-title">{item.title}</span>
              {!compact && <span className="block-meta">{item.subtitle} · {formatDuration(Math.round((new Date(item.end).getTime() - new Date(item.start).getTime()) / MINUTE_MS))}</span>}
            </button>
          ))}
          {showNow && (
            <div className="now-line" style={{ top: nowTop }}>
              <span className="now-label">NOW · {formatTime(now)}</span>
            </div>
          )}
        </div>
      </div>
      {outsideItems.length > 0 && (
        <div className="outside-blocks">
          <div className="outside-heading">
            <span><Icon name="clock" size={14} /> Outside usual hours</span>
            <span>time-critical</span>
          </div>
          {outsideItems.map((item) => (
            <button className="outside-item" key={item.id} type="button" onClick={() => onSelectItem(item)}>
              <span className="outside-item-dot" />
              <span className="outside-item-copy">
                <strong>{item.title}</strong>
                <span>{item.subtitle}</span>
              </span>
              <span className="outside-item-time">{formatTime(item.start)}–{formatTime(item.end)}</span>
              <Icon name="arrow-up-right" size={14} />
            </button>
          ))}
        </div>
      )}
      <div className="timeline-footnote">
        <span><span className="legend-dot legend-protocol" /> Protocol</span>
        <span><span className="legend-dot legend-meeting" /> Fixed meeting</span>
        <span><span className="legend-dot legend-task" /> Movable work</span>
        <span className="timeline-footnote-right">Times recalculate from real finishes</span>
      </div>
    </div>
  );
}
