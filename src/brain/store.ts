import type { Note, Place } from './model';
import { inPlace } from './model';
import { shrink } from '../ui/photos';

/**
 * Every note is on this device, in IndexedDB, and is written here before anything else happens.
 * sync.ts shares them with the computer when it can be reached.
 */
export interface Row {
  id: string;
  note: Note;
  /** the computer's revision this copy is built on; 0 if it has never seen the note */
  rev: number;
  /** goes up with each edit here, back to 0 once the computer has it */
  dirty: number;
}

export interface PhotoRow {
  blob: Blob;
  sent: boolean;
}

export interface Meta {
  /** the computer's database, and how much of it this device has seen */
  epoch: string;
  since: number;
  lastSync: number;
}

type Stores = 'notes' | 'photos' | 'meta';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('milo-brain', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('notes', { keyPath: 'id' });
      request.result.createObjectStore('photos');
      request.result.createObjectStore('meta');
    };
    request.onsuccess = () => {
      // iOS may close it behind our back; the next call opens it again
      request.result.onclose = () => (opening = null);
      resolve(request.result);
    };
    request.onerror = () => {
      opening = null;
      reject(request.error);
    };
  });
  return opening;
}

/** One transaction. `work` queues its requests; the value it set is returned once all of it is on disk. */
export async function tx<T>(
  stores: Stores[],
  mode: IDBTransactionMode,
  work: (at: (s: Stores) => IDBObjectStore, done: (value: T) => void) => void,
): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let value: T;
    t.oncomplete = () => resolve(value);
    t.onabort = () => reject(t.error);
    work((s) => t.objectStore(s), (v) => (value = v));
  });
}

export const read = <T>(request: IDBRequest, then: (value: T) => void): void => {
  request.onsuccess = () => then(request.result as T);
};

/* ---------- telling the page and other tabs ---------- */

const channel = 'BroadcastChannel' in window ? new BroadcastChannel('milo-brain') : null;
const tellPage = (): void => void window.dispatchEvent(new CustomEvent('milo:brain'));
channel?.addEventListener('message', tellPage);

/** notes changed underneath the page: from the computer, or from another tab */
export function announce(): void {
  tellPage();
  channel?.postMessage(1);
}

function edited(): void {
  channel?.postMessage(1);
  void import('./sync').then((m) => m.syncSoon());
}

/* ---------- notes ---------- */

const newId = (kind: 'n' | 'p'): string =>
  `${kind}-${[...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

export const allRows = (): Promise<Row[]> =>
  tx(['notes'], 'readonly', (at, done) => read<Row[]>(at('notes').getAll(), done));

/** every note that is not deleted, newest first */
export async function allNotes(): Promise<Note[]> {
  const rows = await allRows();
  return rows
    .map((r) => r.note)
    .filter((n) => !n.deleted)
    .sort((a, b) => b.created - a.created);
}

export async function getNote(id: string): Promise<Note | null> {
  const row = await tx<Row | undefined>(['notes'], 'readonly', (at, done) => read(at('notes').get(id), done));
  return row && !row.note.deleted ? row.note : null;
}

export async function addNote(fields: Partial<Note>): Promise<Note> {
  const at = Date.now();
  const note: Note = {
    title: '', text: '', source: '', photos: [], bucket: 'inbox', folder: '',
    ...fields,
    id: newId('n'), created: at, updated: at,
  };
  await tx<void>(['notes'], 'readwrite', (s) => {
    s('notes').put({ id: note.id, note, rev: 0, dirty: 1 } satisfies Row);
  });
  // ask the browser not to clear this when space runs low
  void navigator.storage?.persist?.();
  edited();
  return note;
}

/** Changes every note `which` picks, in one transaction. */
async function change(which: (n: Note) => boolean, how: (n: Note) => Partial<Note>): Promise<void> {
  await tx<void>(['notes'], 'readwrite', (at) => {
    read<Row[]>(at('notes').getAll(), (rows) => {
      for (const row of rows)
        if (!row.note.deleted && which(row.note)) at('notes').put(withEdit(row, how(row.note)));
    });
  });
  edited();
}

const withEdit = (row: Row, patch: Partial<Note>): Row => ({
  ...row,
  note: { ...row.note, ...patch, updated: Date.now() },
  dirty: row.dirty + 1,
});

export async function editNote(id: string, patch: Partial<Note>): Promise<void> {
  await tx<void>(['notes'], 'readwrite', (at) => {
    read<Row | undefined>(at('notes').get(id), (row) => {
      if (row && !row.note.deleted) at('notes').put(withEdit(row, patch));
    });
  });
  edited();
}

/** What it said goes; the id stays, so the other devices know to drop it too. */
export async function deleteNote(id: string): Promise<void> {
  const note = await getNote(id);
  await editNote(id, { title: '', text: '', source: '', unclear: '', photos: [], deleted: true });
  const kept = new Set((await allNotes()).flatMap((n) => n.photos));
  await tx<void>(['photos'], 'readwrite', (at) => {
    for (const p of note?.photos ?? []) if (!kept.has(p)) at('photos').delete(p);
  });
}

export const moveFolder = (from: Place, to: Place): Promise<void> =>
  change((n) => inPlace(n, from), () => ({ bucket: to.bucket, folder: to.folder.trim() }));

/* ---------- photos ---------- */

/** wide enough to read a page of a book */
const PHOTO_WIDTH = 1600;

export async function addPhoto(file: Blob): Promise<string> {
  const id = newId('p');
  const blob = await shrink(file, PHOTO_WIDTH);
  await tx<void>(['photos'], 'readwrite', (at) => {
    at('photos').put({ blob, sent: false } satisfies PhotoRow, id);
  });
  return id;
}

/** the photo from this device, or from the computer the first time */
export async function photo(id: string): Promise<Blob | null> {
  const row = await tx<PhotoRow | undefined>(['photos'], 'readonly', (at, done) => read(at('photos').get(id), done));
  if (row) return row.blob;
  try {
    const res = await fetch(`/api/brain/photos/${id}`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok || res.headers.get('content-type') !== 'image/jpeg') return null;
    const blob = await res.blob();
    await tx<void>(['photos'], 'readwrite', (at) => {
      at('photos').put({ blob, sent: true } satisfies PhotoRow, id);
    });
    return blob;
  } catch {
    return null;
  }
}
