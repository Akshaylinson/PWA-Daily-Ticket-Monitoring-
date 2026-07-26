import { fileToArrayBuffer } from './utils.js';

function ensureZip() {
  if (!window.JSZip) {
    throw new Error('JSZip is not available.');
  }
  return window.JSZip;
}

async function readJson(zip, path, fallback) {
  const entry = zip.file(path);
  if (!entry) {
    return fallback;
  }
  return JSON.parse(await entry.async('text'));
}

export async function importPackage(file) {
  const JSZip = ensureZip();
  const data = await fileToArrayBuffer(file);
  const zip = await JSZip.loadAsync(data);

  const employee = await readJson(zip, 'employee.json', {});
  const tickets = await readJson(zip, 'tickets.json', []);
  const history = await readJson(zip, 'history.json', []);
  const journal = await readJson(zip, 'journal.json', []);
  const stickyNotes = await readJson(zip, 'sticky-notes.json', []);
  const statistics = await readJson(zip, 'statistics.json', {});
  const settings = await readJson(zip, 'settings.json', {});
  const presence = await readJson(zip, 'presence.json', []);
  const metadata = await readJson(zip, 'metadata.json', {});

  return { employee, tickets, history, journal, stickyNotes, presence, statistics, settings, metadata };
}
