/** Calendar dates stay local across time zones and daylight-saving changes. */
export function mealPlanDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseMealPlanDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, 12);
  return Number.isFinite(date.getTime()) && date.getFullYear() === year
    && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

export function assertMealPlanStartDate(startDate: string): void {
  if (!parseMealPlanDate(startDate)) throw new Error('Choose a valid meal-plan start date.');
  if (startDate < mealPlanDateKey(new Date())) throw new Error('Choose today or a future start date. Past meal plans cannot be replaced.');
}

export function getMealPlanDates(startDate: string): string[] {
  const start = parseMealPlanDate(startDate);
  if (!start) throw new Error('Choose a valid meal-plan start date.');
  return Array.from({ length: 7 }, (_unused, offset) => {
    const date = new Date(start);
    date.setDate(start.getDate() + offset);
    return mealPlanDateKey(date);
  });
}
