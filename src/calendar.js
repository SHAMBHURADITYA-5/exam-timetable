// Turns "start on this date, two exams a day" into dated exam sessions.

const DAY = 86400000;
const NAMES = { 1: ["Exam"], 2: ["Morning", "Afternoon"], 3: ["Morning", "Afternoon", "Evening"] };

/**
 * Every session in order: its date, its name, the day it falls on and its clock position.
 * Nights count as one empty session and a skipped day as a whole day of them, so the solver
 * knows that Monday evening to Tuesday morning is a rest and Monday morning to evening is not.
 */
export function sessions({ start, days, perDay, skip = [0], closed = [] }) {
  const first = Date.parse(`${start}T00:00:00Z`);
  if (Number.isNaN(first)) throw new Error("Choose the date of the first exam.");
  if (!Number.isInteger(days) || days < 1 || days > 120) throw new Error("Exam days must be between 1 and 120.");
  if (!NAMES[perDay]) throw new Error("Sessions a day must be 1, 2 or 3.");
  if (new Set(skip).size >= 7) throw new Error("At least one day of the week must be open for exams.");
  const out = [];
  for (let day = 0, used = 0; used < days; day++) {
    const date = new Date(first + day * DAY);
    const iso = date.toISOString().slice(0, 10);
    if (skip.includes(date.getUTCDay()) || closed.includes(iso)) continue;
    used++;
    for (let i = 0; i < perDay; i++) {
      out.push({ date: iso, name: NAMES[perDay][i], day, time: day * (perDay + 1) + i });
    }
  }
  return out;
}

/**
 * Where each pinned exam goes: [exam, slot] pairs. A pin is a date and a session name, not a slot
 * number, so it stays on its day when the start date or the holidays change.
 */
export function pinSlots(slots, pins, exams) {
  return [...pins].map(([exam, pin]) => {
    const slot = slots.findIndex((s) => s.date === pin.date && s.name === pin.name);
    if (slot < 0) {
      throw new Error(
        `${exams[exam]} is pinned to ${showDate(pin.date)}, ${pin.name}, which is not one of your sessions now. ` +
          "Unpin it below, or change the dates back.",
      );
    }
    return [exam, slot];
  });
}

/** Read "2026-12-25, 2027-01-01" as a list of dates. */
export function readDates(text) {
  return text.split(/[\s,;]+/).filter(Boolean).map((part) => {
    const date = new Date(`${part}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(part) || Number.isNaN(date.getTime()) || !date.toISOString().startsWith(part)) {
      throw new Error(`"${part}" is not a date. Write holidays like 2026-12-25.`);
    }
    return part;
  });
}

/** "Mon 4 Jan" in the reader's own language. */
export function showDate(date) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
  });
}
