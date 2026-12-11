export function sleepMinutes(start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.floor((end - start) / 60_000);
}

export function formatSleepDuration(minutes) {
  if (minutes === 0) return "less than 1 min";
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${remainder} min`;
  return remainder ? `${hours} h ${remainder} min` : `${hours} h`;
}

export function sleepSummary(start, end) {
  const minutes = sleepMinutes(start, end);
  if (minutes === null) return "";
  const feedback = minutes >= 7 * 60 ? "met the 7-hour adult sleep target" : "below the 7-hour adult sleep target";
  return `Estimated sleep: ${formatSleepDuration(minutes)} · ${feedback}.`;
}
