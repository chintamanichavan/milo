/**
 * The second brain: notes, and the four places they can live. A place says what a note is for:
 * a project has an end, an area goes on, a resource is an interest, the archive is done with.
 * No imports, so the tests can load it straight into node.
 */
export type Bucket = 'inbox' | 'project' | 'area' | 'resource' | 'archive';

export interface Place {
  bucket: Bucket;
  /** the folder's name; empty in the inbox */
  folder: string;
}

export interface Note extends Place {
  id: string;
  title: string;
  text: string;
  /** the book, video or page it came from */
  source: string;
  photos: string[];
  /** written on the Study page */
  study?: boolean;
  /** what a study note left open; emptied once it is clear */
  unclear?: string;
  created: number;
  updated: number;
  deleted?: boolean;
}

export const PLACES: { id: Exclude<Bucket, 'inbox'>; label: string; one: string; line: string }[] = [
  { id: 'project', label: 'Projects', one: 'Project', line: 'Has a goal and an end' },
  { id: 'area', label: 'Areas', one: 'Area', line: 'An ongoing part of your life' },
  { id: 'resource', label: 'Resources', one: 'Resource', line: 'A topic you are interested in' },
  { id: 'archive', label: 'Archive', one: 'Archive', line: 'Done, or paused for now' },
];

/** offered before there is anything in them */
const STARTERS: Place[] = ['Running', 'Lifting', 'Food', 'Study'].map((folder) => ({ bucket: 'area', folder }));

export interface Folder extends Place {
  count: number;
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
export const inPlace = (n: Place, p: Place): boolean => n.bucket === p.bucket && same(n.folder, p.folder);

/** every folder in use, and the starters, by name. A folder exists because a note is in it. */
export function folders(notes: Place[]): Folder[] {
  const out: Folder[] = [];
  for (const n of notes) {
    if (n.bucket === 'inbox') continue;
    const f = out.find((x) => inPlace(x, n));
    if (f) f.count++;
    else out.push({ bucket: n.bucket, folder: n.folder, count: 1 });
  }
  // a starter that was renamed or archived does not come back under its old name elsewhere
  for (const s of STARTERS) if (!out.some((f) => same(f.folder, s.folder))) out.push({ ...s, count: 0 });
  return out.sort((a, b) => a.folder.localeCompare(b.folder));
}

/** where a topic's notes go: the folder that already has its name, or a new area */
export function placeFor(topic: string, notes: Place[]): Place {
  const found = folders(notes).find((f) => f.bucket !== 'archive' && same(f.folder, topic));
  return found ? { bucket: found.bucket, folder: found.folder } : { bucket: 'area', folder: topic.trim() };
}

export interface Topic extends Place {
  count: number;
  last: number;
}

/** what you are learning, most recently studied first */
export function topics(notes: Note[]): Topic[] {
  const out: Topic[] = [];
  for (const n of notes) {
    if (!n.study || n.bucket === 'archive') continue;
    const t = out.find((x) => inPlace(x, n));
    if (t) {
      t.count++;
      t.last = Math.max(t.last, n.created);
    } else out.push({ bucket: n.bucket, folder: n.folder, count: 1, last: n.created });
  }
  return out.sort((a, b) => b.last - a.last);
}

/** a note's name in a list: its title, or the first line it has */
export function heading(n: Note): string {
  const line = n.title.trim() || n.text.trim().split('\n')[0].trim() || n.source.trim();
  return line || (n.photos.length ? 'Photo' : 'Empty note');
}

/** what follows the heading, in one line */
export function preview(n: Note): string {
  const text = n.text.trim();
  const rest = n.title.trim() ? text : text.split('\n').slice(1).join(' ');
  return rest.replace(/\s+/g, ' ').trim().slice(0, 140);
}

/** web links in a note, without the full stop that ended the sentence */
export function links(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>"']+/g) ?? [];
  return [...new Set(found.map((u) => u.replace(/[.,;:!?)\]]+$/, '')))].filter((u) => URL.canParse(u));
}

/** lower case, accents off, so "cafe" finds "Café" */
const plain = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Notes with every word in them. A word in the title counts most, then the folder, then the rest. */
export function search(notes: Note[], query: string): Note[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: { note: Note; score: number }[] = [];
  for (const note of notes) {
    const title = plain(heading(note));
    const folder = plain(note.folder);
    const rest = plain(`${note.text}\n${note.source}\n${note.unclear ?? ''}`);
    let score = 0;
    for (const w of words) {
      const s = title.includes(w) ? 4 : folder.includes(w) ? 2 : rest.includes(w) ? 1 : 0;
      if (!s) {
        score = 0;
        break;
      }
      score += s;
    }
    if (score) hits.push({ note, score });
  }
  return hits.sort((a, b) => b.score - a.score || b.note.updated - a.note.updated).map((h) => h.note);
}
