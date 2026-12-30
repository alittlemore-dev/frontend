import { Update } from '../../core/content/content.model';

export interface UpdateGroup {
  datetime: string;
  label: string;
  entries: Update[];
}

export function groupUpdateEntries(entries: Update[], language: string): UpdateGroup[] {
  const groups = new Map<string, Update[]>();
  for (const entry of [...entries].sort(
    (a, b) => b.month.localeCompare(a.month) || a.position - b.position,
  )) {
    const list = groups.get(entry.month) ?? [];
    list.push(entry);
    groups.set(entry.month, list);
  }
  return [...groups].map(([datetime, rows]) => ({
    datetime,
    label: formatMonthLabel(datetime, language),
    entries: rows,
  }));
}

function formatMonthLabel(month: string, dateLocale: string): string {
  const date = parseUpdateMonth(month);
  const parts = new Intl.DateTimeFormat(dateLocale, {
    month: 'long',
    timeZone: 'UTC',
    year: 'numeric',
  }).formatToParts(date);
  const monthPart = requireDatePart(parts, 'month', month);
  const yearPart = requireDatePart(parts, 'year', month);
  return `${capitalizeFirstLetter(monthPart)} ${yearPart}`;
}

function parseUpdateMonth(month: string): Date {
  const match = /^(?<year>\d{4})-(?<month>\d{2})$/.exec(month);
  if (match?.groups === undefined) {
    throw new Error(`Invalid update month: ${month}`);
  }

  const year = Number.parseInt(match.groups['year'], 10);
  const monthIndex = Number.parseInt(match.groups['month'], 10) - 1;
  if (monthIndex < 0 || monthIndex > 11) {
    throw new Error(`Invalid update month: ${month}`);
  }

  return new Date(Date.UTC(year, monthIndex, 1));
}

function requireDatePart(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
  month: string,
): string {
  const part = parts.find((item) => item.type === type);
  if (part === undefined) {
    throw new Error(`Cannot format update month: ${month}`);
  }
  return part.value;
}

function capitalizeFirstLetter(value: string): string {
  const firstLetter = value.charAt(0);
  if (firstLetter === '') {
    return value;
  }
  return firstLetter.toLocaleUpperCase() + value.slice(1);
}
