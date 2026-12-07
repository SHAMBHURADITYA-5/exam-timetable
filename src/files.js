// Reading and writing the CSV files.

const STUDENT = /^(student|roll|prn|enrol|seat|registration|candidate)/i;
const EXAM = /^(exam|course|subject|paper|module)/i;

/** Split CSV text into rows. Handles quotes, and commas, semicolons or tabs between cells. */
export function rows(text) {
  text = text.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0];
  const mark = [",", ";", "\t"].reduce((a, b) => (firstLine.split(b).length > firstLine.split(a).length ? b : a));
  const out = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (c === mark) {
      row.push(cell.trim());
      cell = "";
    } else if (c === "\n") {
      out.push([...row, cell.trim()]);
      row = [];
      cell = "";
    } else {
      cell += c;
    }
  }
  if (quoted) throw new Error("A quotation mark in the file is never closed.");
  out.push([...row, cell.trim()]);
  return out.filter((r) => r.some((x) => x !== ""));
}

/** Read a list of who sits which exam. Returns [student, exam] pairs. */
export function readEntries(text) {
  const table = rows(text);
  if (!table.length) throw new Error("The file is empty.");
  let student = table[0].findIndex((h) => STUDENT.test(h));
  let exam = table[0].findIndex((h) => EXAM.test(h));
  let firstRow = 1;
  if (student < 0 && exam < 0) {
    [student, exam, firstRow] = [0, 1, 0]; // no headings
  } else if (student < 0 || exam < 0) {
    throw new Error(`The file needs a "student" column and an "exam" column. It has: ${table[0].join(", ")}.`);
  }
  const pairs = [];
  for (let i = firstRow; i < table.length; i++) {
    const [s, e] = [table[i][student], table[i][exam]];
    if (!s || !e) throw new Error(`Row ${i + 1} is missing a student or an exam: "${table[i].join(", ")}".`);
    pairs.push([s, e]);
  }
  if (!pairs.length) throw new Error("The file has headings but no rows under them.");
  return pairs;
}

/** Write rows as CSV. A cell that a spreadsheet would run as a formula gets a leading quote mark. */
export function toCsv(table) {
  const cell = (value) => {
    let s = String(value);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return table.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
