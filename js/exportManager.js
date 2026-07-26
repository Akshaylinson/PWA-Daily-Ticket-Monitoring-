import { APP_NAME, APP_VERSION } from './constants.js';
import { downloadBlob } from './utils.js';

function ensureZip() {
  if (!window.JSZip) {
    throw new Error('JSZip is not available.');
  }
  return window.JSZip;
}

export async function exportPackage(payload, filename = 'employee-package.zip') {
  const JSZip = ensureZip();
  const zip = new JSZip();

  zip.file('employee.json', JSON.stringify(payload.employee ?? {}, null, 2));
  zip.file('tickets.json', JSON.stringify(payload.tickets ?? [], null, 2));
  zip.file('history.json', JSON.stringify(payload.history ?? [], null, 2));
  zip.file('journal.json', JSON.stringify(payload.journal ?? [], null, 2));
  zip.file('sticky-notes.json', JSON.stringify(payload.stickyNotes ?? [], null, 2));
  zip.file('statistics.json', JSON.stringify(payload.statistics ?? {}, null, 2));
  zip.file('settings.json', JSON.stringify(payload.settings ?? {}, null, 2));
  zip.file('presence.json', JSON.stringify(payload.presence ?? [], null, 2));
  zip.file('metadata.json', JSON.stringify({
    app: APP_NAME,
    version: APP_VERSION,
    exported_at: new Date().toISOString(),
    counts: {
      tickets: Array.isArray(payload.tickets) ? payload.tickets.length : 0,
      history: Array.isArray(payload.history) ? payload.history.length : 0,
      journal: Array.isArray(payload.journal) ? payload.journal.length : 0,
      stickyNotes: Array.isArray(payload.stickyNotes) ? payload.stickyNotes.length : 0,
      presence: Array.isArray(payload.presence) ? payload.presence.length : 0
    }
  }, null, 2));

  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, filename);
  return blob;
}
