export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export function createRecurringSchedule(time: string, days: number[], turnOn: boolean): string {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error('Select a valid time.');
  }
  if (days.length === 0 || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new Error('Select at least one valid day.');
  }

  const selectedDays = weekdays.map((_, day) => day).filter((day) => days.includes(day)).join('');
  return `${time.replace(':', '')}-${selectedDays}-${turnOn ? 'on' : 'off'}`;
}
