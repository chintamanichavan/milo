import type { Note } from './model';
import { allRows, announce, read, tx, type Meta, type PhotoRow, type Row } from './store';

interface Reply {
  epoch: string;
  rev: number;
  saved: Record<string, number>;
  notes: { rev: number; note: Note }[];
}

const BATCH = 100;
const TIMEOUT = 20_000;

const NEVER: Meta = { epoch: '', since: 0, lastSync: 0 };

const getMeta = (): Promise<Meta> =>
  tx(['meta'], 'readonly', (at, done) => read<Meta | undefined>(at('meta').get('sync'), (m) => done(m ?? NEVER)));

export interface Status {
  /** edits the computer has not seen yet */
  waiting: number;
  lastSync: number;
}

export async function status(): Promise<Status> {
  const [rows, meta] = await Promise.all([allRows(), getMeta()]);
  return { waiting: rows.filter((r) => r.dirty).length, lastSync: meta.lastSync };
}

let running: Promise<boolean> | null = null;
let again = false;
let timer = 0;

/** soon after the last keystroke, rather than at each one */
export function syncSoon(): void {
  clearTimeout(timer);
  timer = window.setTimeout(() => void sync(), 1500);
}

/** Shares notes with the computer. False if it could not be reached; nothing is lost, it goes next time. */
export function sync(): Promise<boolean> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let ok: boolean;
    do {
      again = false;
      ok = await once().catch(() => false);
    } while (ok && again);
    return ok;
  })().finally(() => {
    running = null;
    window.dispatchEvent(new CustomEvent('milo:brain-status'));
  });
  return running;
}

/** one tab at a time, where the browser can tell us */
const once = async (): Promise<boolean> =>
  navigator.locks ? await navigator.locks.request('milo-brain-sync', () => exchange()) : exchange();

async function exchange(): Promise<boolean> {
  await sendPhotos();
  let news = false;
  for (;;) {
    const meta = await getMeta();
    const dirty = (await allRows()).filter((r) => r.dirty);
    const sending = dirty.slice(0, BATCH);
    const res = await fetch('/api/brain/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ since: meta.since, changes: sending.map((r) => ({ base: r.rev, note: r.note })) }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok || res.headers.get('content-type') !== 'application/json') return false;
    const reply = (await res.json()) as Reply;
    if ((meta.epoch && reply.epoch !== meta.epoch) || reply.rev < meta.since) {
      // the computer has a new or an older database: fill it again from here
      await startOver(reply.epoch);
      await sendPhotos();
      continue;
    }
    await apply(reply, sending);
    news ||= reply.notes.length > 0;
    if (dirty.length <= BATCH) break;
  }
  if (news) announce();
  return true;
}

function apply(reply: Reply, sent: Row[]): Promise<void> {
  const sentAt = new Map(sent.map((r) => [r.id, r.dirty]));
  return tx<void>(['notes', 'meta'], 'readwrite', (at) => {
    const notes = at('notes');
    for (const [id, rev] of Object.entries(reply.saved))
      read<Row | undefined>(notes.get(id), (row) => {
        // typed in while it was on its way: still ours to send, on top of what they now have
        if (row) notes.put({ ...row, rev, dirty: row.dirty === sentAt.get(id) ? 0 : row.dirty });
      });
    for (const { rev, note } of reply.notes)
      read<Row | undefined>(notes.get(note.id), (row) => {
        // an edit they have not seen stays; the next round lets the computer keep both
        if (!row || row.dirty === (sentAt.get(note.id) ?? 0)) notes.put({ id: note.id, note, rev, dirty: 0 });
      });
    at('meta').put({ epoch: reply.epoch, since: reply.rev, lastSync: Date.now() } satisfies Meta, 'sync');
  });
}

function startOver(epoch: string): Promise<void> {
  return tx<void>(['notes', 'photos', 'meta'], 'readwrite', (at) => {
    read<Row[]>(at('notes').getAll(), (rows) => {
      for (const row of rows) at('notes').put({ ...row, rev: 0, dirty: row.dirty + 1 });
    });
    const each = at('photos').openCursor();
    each.onsuccess = () => {
      if (!each.result) return;
      each.result.update({ ...(each.result.value as PhotoRow), sent: false });
      each.result.continue();
    };
    at('meta').put({ epoch, since: 0, lastSync: 0 } satisfies Meta, 'sync');
  });
}

/** photos go before the notes that show them */
async function sendPhotos(): Promise<void> {
  const unsent = await tx<string[]>(['photos'], 'readonly', (at, done) => {
    const ids: string[] = [];
    done(ids);
    const each = at('photos').openCursor();
    each.onsuccess = () => {
      if (!each.result) return;
      if (!(each.result.value as PhotoRow).sent) ids.push(String(each.result.key));
      each.result.continue();
    };
  });
  for (const id of unsent) {
    const row = await tx<PhotoRow | undefined>(['photos'], 'readonly', (at, done) => read(at('photos').get(id), done));
    if (!row) continue;
    const res = await fetch(`/api/brain/photos/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: row.blob,
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) continue; // one bad photo never holds up the notes
    await tx<void>(['photos'], 'readwrite', (at) => {
      read<PhotoRow | undefined>(at('photos').get(id), (now) => {
        if (now) at('photos').put({ ...now, sent: true }, id);
      });
    });
  }
}

addEventListener('online', () => void sync());
document.addEventListener('visibilitychange', () => {
  // going away is the last chance to send what was just typed; coming back is the first to hear news
  if (document.visibilityState === 'visible') void sync();
  else if (timer) {
    clearTimeout(timer);
    void sync();
  }
});
