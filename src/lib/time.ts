import type { DateKey, IsoDate, StepTiming, ProtocolStep } from '../types';

export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;

export function toDateKey(value: Date | IsoDate | number): DateKey {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function fromDateKey(key: DateKey): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function atMinutes(key: DateKey, minutes: number): Date {
  const date = fromDateKey(key);
  date.setMinutes(minutes);
  return date;
}

export function addDaysKey(key: DateKey, amount: number): DateKey {
  const date = fromDateKey(key);
  date.setDate(date.getDate() + amount);
  return toDateKey(date);
}

export function addMinutes(value: IsoDate | Date | number, minutes: number): Date {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  date.setTime(date.getTime() + minutes * MINUTE_MS);
  return date;
}

export function minutesOfDay(value: Date | IsoDate | number): number {
  const date = value instanceof Date ? value : new Date(value);
  return date.getHours() * 60 + date.getMinutes();
}

export function formatMinutes(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function formatTime(value: Date | IsoDate | number): string {
  return formatMinutes(minutesOfDay(value));
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins ? `${hours}h ${mins}m` : `${hours}h`;
}

export function formatDateLong(key: DateKey): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(fromDateKey(key));
}

export function formatDateShort(value: DateKey | Date | IsoDate): string {
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? fromDateKey(value)
    : new Date(value);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatDayRelative(key: DateKey, now: Date): string {
  const today = toDateKey(now);
  if (key === today) return 'Today';
  if (key === addDaysKey(today, 1)) return 'Tomorrow';
  if (key === addDaysKey(today, -1)) return 'Yesterday';
  return formatDateShort(key);
}

export function formatRelative(target: IsoDate | Date | number, now: Date): string {
  const targetDate = target instanceof Date ? target : new Date(target);
  const difference = Math.round((targetDate.getTime() - now.getTime()) / MINUTE_MS);
  const absolute = Math.abs(difference);
  if (absolute < 1) return 'now';
  const days = Math.floor(absolute / 1440);
  const hours = Math.floor((absolute % 1440) / 60);
  const minutes = absolute % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes && !days) parts.push(`${minutes}m`);
  const label = parts.join(' ') || '1m';
  return difference > 0 ? `in ${label}` : `${label} ago`;
}

export function toLocalInput(value: Date | IsoDate | number): string {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function fromLocalInput(value: string): IsoDate {
  return new Date(value).toISOString();
}

export function getStepTiming(step: ProtocolStep): StepTiming | null {
  if (step.status === 'done' && step.actualStart && step.actualEnd) {
    return { start: step.actualStart, end: step.actualEnd, actual: true };
  }
  if (step.plannedStart && step.plannedEnd) {
    return { start: step.plannedStart, end: step.plannedEnd, actual: false };
  }
  return null;
}

export function isOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}
