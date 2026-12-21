import { miloMark } from '../../badge';
import { BRAIN_DRAFT_KEY } from '../../keys';
import { esc } from '../../ui/dom';
import { closeSheet, sheet } from '../../ui/sheet';
import { dayKey } from '../../ui/time';
import { toast } from '../../ui/toast';
import { due, weekday } from '../../week/model';
import { isTicked, loadWeek, logged, saveWeek, toggle } from '../../week/store';
import {
  PLACES,
  folders,
  heading,
  inPlace,
  links,
  placeFor,
  preview,
  search,
  topics,
  type Bucket,
  type Note,
  type Place,
} from '../model';
import { addNote, addPhoto, allNotes, deleteNote, editNote, getNote, moveFolder, photo } from '../store';
import { status, sync } from '../sync';

type Cleanup = () => void;

const PAGES = [
  ['', 'Inbox'],
  ['study', 'Study'],
  ['find', 'Find'],
];

const shell = (active: string, body: string): string => `
  <section class="today brain detail">
    <header class="head"><span class="wordmark">${miloMark()}<b>MILO</b></span></header>
    <nav class="subnav">${PAGES.map(
      ([id, label]) => `<a class="subtab tap${active === id ? ' on' : ''}" href="#/brain${id ? `/${id}` : ''}">${label}</a>`,
    ).join('')}</nav>
    ${body}
  </section>`;

/* ---------- small pieces ---------- */

const folderHref = (p: Place): string => `#/brain/folder/${p.bucket}/${encodeURIComponent(p.folder)}`;
const placeOf = (b: Bucket): (typeof PLACES)[number] | undefined => PLACES.find((p) => p.id === b);

const placeName = (p: Place): string => {
  if (p.bucket === 'inbox') return 'Inbox';
  const place = placeOf(p.bucket)!;
  return p.folder ? `${place.one} · ${p.folder}` : place.label;
};

function ago(ms: number): string {
  const min = Math.floor((Date.now() - ms) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  const days = Math.floor(min / (24 * 60));
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

function row(n: Note, file = false): string {
  const more = preview(n);
  const where = n.bucket === 'inbox' ? '' : `${esc(placeName(n))} · `;
  return `<li class="br-row">
    <a href="#/brain/note/${n.id}">
      ${n.photos.length ? `<img class="br-thumb" data-photo="${n.photos[0]}" alt="">` : ''}
      <div><b>${esc(heading(n))}</b>
        ${more ? `<p>${esc(more)}</p>` : ''}
        <span class="sub">${where}${ago(n.created)}</span></div>
    </a>
    ${file ? `<button class="link tap" data-file="${n.id}">File</button>` : ''}
  </li>`;
}

const rows = (notes: Note[], file = false): string =>
  `<ul class="br-list">${notes.map((n) => row(n, file)).join('')}</ul>`;

/** fills in photos once the page is drawn; returns how to let go of them */
function showPhotos(root: ParentNode): Cleanup {
  const urls: string[] = [];
  let gone = false;
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-photo]'))
    void photo(img.dataset.photo!)
      .then((blob) => {
        if (gone) return;
        if (!blob) {
          img.alt = 'This photo is still on another device';
          return;
        }
        const url = URL.createObjectURL(blob);
        urls.push(url);
        img.src = url;
      })
      .catch(() => {});
  return () => {
    gone = true;
    urls.forEach((u) => URL.revokeObjectURL(u));
  };
}

/** calls back when notes change from elsewhere, until cleaned up */
function onNews(fn: () => void): Cleanup {
  window.addEventListener('milo:brain', fn);
  return () => window.removeEventListener('milo:brain', fn);
}

async function statusLine(): Promise<string> {
  const { waiting, lastSync } = await status();
  if (waiting) return `Saved on this device. ${plural(waiting, 'change')} waiting for your computer.`;
  return lastSync ? 'Saved on this device and on your computer.' : '';
}

/** a list that redraws itself, without touching what is being typed above it */
function live(root: HTMLElement, sel: string, draw: () => Promise<string>): { paint: () => Promise<void>; stop: Cleanup } {
  let drop: Cleanup = () => {};
  let turn = 0;
  const paint = async (): Promise<void> => {
    const mine = ++turn;
    const html = await draw();
    const host = root.querySelector<HTMLElement>(sel);
    if (!host || mine !== turn) return;
    drop();
    host.innerHTML = html;
    drop = showPhotos(host);
  };
  const off = onNews(() => void paint());
  return {
    paint,
    stop: () => {
      turn++;
      off();
      drop();
    },
  };
}

/** what is typed but not saved yet, so closing the app never loses a thought */
type Draft = Partial<Record<'thought' | 'topic' | 'learned' | 'unclear' | 'source', string>>;

function draft(): Draft {
  try {
    return (JSON.parse(localStorage.getItem(BRAIN_DRAFT_KEY) ?? 'null') as Draft | null) ?? {};
  } catch {
    return {};
  }
}

const setDraft = (patch: Draft): void => localStorage.setItem(BRAIN_DRAFT_KEY, JSON.stringify({ ...draft(), ...patch }));

const grow = (el: HTMLTextAreaElement): void => {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + 2}px`;
};

const cannotSave = (): void => toast('Could not save. Your words are still here.');

/** Cmd or Ctrl and Enter saves, on a laptop */
const onSaveKey = (el: HTMLElement, save: () => void): void =>
  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) {
      ev.preventDefault();
      save();
    }
  });

/* ---------- inbox: say it first, sort it later ---------- */

export function brainInboxView(root: HTMLElement): Cleanup {
  root.innerHTML = shell(
    '',
    `<div class="br-write">
      <textarea class="br-text" id="thought" rows="4" placeholder="A thought, a quote, a link…" aria-label="New note">${esc(draft().thought ?? '')}</textarea>
      <div class="br-actions">
        <button class="big" id="saveThought">SAVE</button>
        <label class="chip tap">Photo<input class="sr" id="pick" type="file" accept="image/*" multiple></label>
      </div>
      <p class="sub" id="brStatus" role="status"></p>
    </div>
    <div id="inbox"></div>`,
  );
  const box = root.querySelector<HTMLTextAreaElement>('#thought')!;
  grow(box);
  box.addEventListener('input', () => {
    grow(box);
    setDraft({ thought: box.value });
  });

  const list = live(root, '#inbox', async () => {
    const notes = (await allNotes()).filter((n) => n.bucket === 'inbox');
    return notes.length
      ? `<p class="tag section">Inbox · ${notes.length} to file</p>${rows(notes, true)}`
      : '<p class="line sub">Nothing to file. New notes land here first. Put them in a project or area later.</p>';
  });
  const showStatus = async (): Promise<void> => {
    const line = await statusLine();
    const el = root.querySelector('#brStatus');
    if (el) el.textContent = line;
  };
  const onStatus = (): void => void showStatus();
  window.addEventListener('milo:brain-status', onStatus);

  let saving = false;
  const save = async (photos: File[]): Promise<void> => {
    const text = box.value.trim();
    if (saving || (!text && !photos.length)) return;
    saving = true;
    try {
      const ids: string[] = [];
      for (const p of photos) ids.push(await addPhoto(p));
      await addNote({ text, photos: ids });
      box.value = '';
      setDraft({ thought: '' });
      grow(box);
      toast('Saved', true);
      await Promise.all([list.paint(), showStatus()]);
    } catch {
      cannotSave();
    } finally {
      saving = false;
    }
  };
  root.querySelector('#saveThought')!.addEventListener('click', () => void save([]));
  onSaveKey(box, () => void save([]));
  root.querySelector<HTMLInputElement>('#pick')!.addEventListener('change', (ev) => {
    const input = ev.target as HTMLInputElement;
    void save([...(input.files ?? [])]).then(() => (input.value = ''));
  });
  root.querySelector('#inbox')!.addEventListener('click', (ev) => {
    const id = (ev.target as HTMLElement).closest<HTMLElement>('[data-file]')?.dataset.file;
    if (id) void fileSheet(id, () => void list.paint());
  });

  void list.paint();
  void showStatus();
  void sync();
  return () => {
    list.stop();
    window.removeEventListener('milo:brain-status', onStatus);
  };
}

/* ---------- filing ---------- */

const bucketChips = (on?: Bucket): string =>
  PLACES.filter((p) => p.id !== 'archive')
    .map((p) => `<button class="chip tap${p.id === on ? ' on' : ''}" type="button" data-bucket="${p.id}">${p.one}</button>`)
    .join('');

async function fileSheet(id: string, done: () => void): Promise<void> {
  const [note, notes] = await Promise.all([getNote(id), allNotes()]);
  if (!note) return;
  const all = folders(notes);
  const group = (p: (typeof PLACES)[number]): string => {
    const here = all.filter((f) => f.bucket === p.id && f.folder);
    if (!here.length || p.id === 'archive') return '';
    return `<p class="tag section">${p.label}</p><div class="chips">${here
      .map((f) => `<button class="chip tap${inPlace(note, f) ? ' on' : ''}" data-to="${f.bucket}" data-name="${esc(f.folder)}">${esc(f.folder)}</button>`)
      .join('')}</div>`;
  };
  const host = sheet(
    'Where does it go?',
    `${PLACES.map(group).join('')}
    <p class="tag section">Somewhere new</p>
    <input class="dest" id="newName" type="text" maxlength="60" placeholder="Name" aria-label="Name of the new folder">
    <div class="chips" id="newIn">${bucketChips()}</div>
    <p class="sub br-hint">A project has an end. An area goes on. A resource is an interest.</p>
    <div class="chips">
      <button class="chip tap" data-to="archive" data-name="${esc(note.folder)}">Archive it</button>
      ${note.bucket === 'inbox' ? '' : '<button class="chip tap" data-to="inbox" data-name="">Back to Inbox</button>'}
    </div>`,
  );
  const go = async (to: Place): Promise<void> => {
    try {
      await editNote(id, { bucket: to.bucket, folder: to.folder });
    } catch {
      toast('Could not move it. Try again.');
      return;
    }
    closeSheet(host);
    toast(to.bucket === 'inbox' ? 'Back in the Inbox' : `Filed in ${to.folder || 'the Archive'}`, true);
    done();
  };
  host.querySelector('.sheet-body')!.addEventListener('click', (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-to],[data-bucket]');
    if (!el) return;
    if (el.dataset.to) void go({ bucket: el.dataset.to as Bucket, folder: el.dataset.name ?? '' });
    else {
      const name = host.querySelector<HTMLInputElement>('#newName')!;
      if (name.value.trim()) void go({ bucket: el.dataset.bucket as Bucket, folder: name.value.trim() });
      else name.focus();
    }
  });
}

/* ---------- study: what you learn, in your own words ---------- */

/** writing about it is studying: tick today's box on the Week page, if today has one */
function tickStudy(topic: string): boolean {
  const today = new Date();
  if (!due('study', weekday(today))) return false;
  const week = loadWeek();
  const key = dayKey(today);
  if (!week.topics[key]) {
    week.topics[key] = topic.slice(0, 60);
    saveWeek(week);
  }
  if (isTicked(week, logged(), key, 'study')) return false;
  toggle(week, key, 'study');
  return true;
}

export function brainStudyView(root: HTMLElement): Cleanup {
  const d = draft();
  const topic = d.topic || loadWeek().topics[dayKey()] || '';
  root.innerHTML = shell(
    'study',
    `<div class="br-write">
      <label class="field"><span class="sub">What are you learning?</span>
        <input class="dest" id="topic" type="text" maxlength="60" autocomplete="off" placeholder="Topic" value="${esc(topic)}"></label>
      <div class="chips" id="topicChips"></div>
      <label class="field"><span class="sub">What did you learn? Close the book and use your own words.</span>
        <textarea class="br-text" id="learned" rows="5">${esc(d.learned ?? '')}</textarea></label>
      <label class="field"><span class="sub">What is still unclear?</span>
        <textarea class="br-text" id="unclear" rows="1">${esc(d.unclear ?? '')}</textarea></label>
      <label class="field"><span class="sub">Book, video or course</span>
        <input class="dest" id="source" type="text" maxlength="200" value="${esc(d.source ?? '')}"></label>
      <button class="big" id="saveStudy">SAVE</button>
    </div>
    <div id="study"></div>`,
  );
  const field = (id: string): HTMLInputElement | HTMLTextAreaElement => root.querySelector(`#${id}`)!;
  const keys = ['topic', 'learned', 'unclear', 'source'] as const;
  for (const k of keys) {
    const el = field(k);
    if (el instanceof HTMLTextAreaElement) grow(el);
    el.addEventListener('input', () => {
      if (el instanceof HTMLTextAreaElement) grow(el);
      setDraft({ [k]: el.value });
    });
  }

  const list = live(root, '#study', async () => {
    const notes = await allNotes();
    const learning = topics(notes);
    const chips = root.querySelector('#topicChips');
    if (chips)
      chips.innerHTML = learning
        .slice(0, 6)
        .map((t) => `<button class="chip tap" type="button" data-topic="${esc(t.folder)}">${esc(t.folder)}</button>`)
        .join('');
    const open = notes.filter((n) => n.study && n.bucket !== 'archive' && n.unclear?.trim());
    return `${
      open.length
        ? `<p class="tag section">Still unclear · ${open.length}</p>
          <ul class="br-list">${open
            .map((n) => `<li class="br-row"><a href="#/brain/note/${n.id}"><div><b>${esc(n.unclear!.trim())}</b>
              <span class="sub">${esc(n.folder || 'Inbox')} · ${ago(n.created)}</span></div></a></li>`)
            .join('')}</ul>`
        : ''
    }
    <p class="tag section">Learning now</p>
    ${
      learning.length
        ? `<ul class="br-list">${learning
            .map((t) => `<li class="br-row"><a href="${folderHref(t)}"><div><b>${esc(t.folder || 'Inbox')}</b>
              <span class="sub">${plural(t.count, 'study note')} · last ${ago(t.last)}</span></div></a></li>`)
            .join('')}</ul>`
        : '<p class="line sub">Your topics appear here after the first note.</p>'
    }`;
  });

  let saving = false;
  const save = async (): Promise<void> => {
    const [name, text, unclear, source] = keys.map((k) => field(k).value.trim());
    if (saving) return;
    if (!name) return field('topic').focus();
    if (!text && !unclear) return field('learned').focus();
    saving = true;
    try {
      await addNote({ ...placeFor(name, await allNotes()), text, unclear, source, study: true });
      // the topic and the book stay: the next note is usually from the same ones
      for (const k of ['learned', 'unclear'] as const) {
        field(k).value = '';
        grow(field(k) as HTMLTextAreaElement);
      }
      setDraft({ topic: name, learned: '', unclear: '', source });
      toast(tickStudy(name) ? 'Saved. Study is ticked for today.' : 'Saved', true);
      await list.paint();
    } catch {
      cannotSave();
    } finally {
      saving = false;
    }
  };
  root.querySelector('#saveStudy')!.addEventListener('click', () => void save());
  onSaveKey(field('learned'), () => void save());
  onSaveKey(field('unclear'), () => void save());
  root.querySelector('#topicChips')!.addEventListener('click', (ev) => {
    const name = (ev.target as HTMLElement).closest<HTMLElement>('[data-topic]')?.dataset.topic;
    if (!name) return;
    field('topic').value = name;
    setDraft({ topic: name });
  });

  void list.paint();
  void sync();
  return list.stop;
}

/* ---------- find: search, or walk through the folders ---------- */

/** kept while the app is open, so coming back from a note shows the same results */
let query = '';

export function brainFindView(root: HTMLElement): Cleanup {
  root.innerHTML = shell(
    'find',
    `<input class="dest" id="q" type="search" placeholder="Search your notes" aria-label="Search your notes" value="${esc(query)}">
    <div id="found"></div>`,
  );
  const list = live(root, '#found', async () => {
    const notes = await allNotes();
    if (query.trim()) {
      const hits = search(notes, query);
      const shown = hits.slice(0, 50);
      return `<p class="tag section">${plural(hits.length, 'note')}${hits.length > shown.length ? ' · first 50' : ''}</p>${rows(shown)}`;
    }
    const all = folders(notes);
    return PLACES.map((p) => {
      const here = all.filter((f) => f.bucket === p.id);
      return `<div class="br-group"><p class="tag section">${p.label}</p>
        ${
          here.length
            ? `<ul class="br-folders">${here
                .map((f) => `<li><a class="tap" href="${folderHref(f)}"><b>${esc(f.folder || 'No folder')}</b><span class="sub">${f.count || ''}</span></a></li>`)
                .join('')}</ul>`
            : `<p class="line sub">${p.line}.</p>`
        }</div>`;
    }).join('');
  });
  root.querySelector<HTMLInputElement>('#q')!.addEventListener('input', (ev) => {
    query = (ev.target as HTMLInputElement).value;
    void list.paint();
  });
  void list.paint();
  void sync();
  return list.stop;
}

export function brainFolderView(root: HTMLElement, bucket: string, encoded: string): Cleanup {
  let name = encoded;
  try {
    name = decodeURIComponent(encoded);
  } catch {
    /* an odd link: use it as it came */
  }
  const place = placeOf(bucket as Bucket);
  if (!place) {
    location.replace('#/brain/find');
    return () => {};
  }
  const here: Place = { bucket: place.id, folder: name };
  root.innerHTML = shell(
    'find',
    `<p class="tag section">${place.one}</p>
    <h1>${esc(name || 'No folder')}</h1>
    <p class="line sub">${place.line}.</p>
    <div id="folder"></div>
    <button class="link tap" id="change">Rename or move this folder</button>`,
  );
  const list = live(root, '#folder', async () => {
    const notes = (await allNotes()).filter((n) => inPlace(n, here));
    return notes.length ? rows(notes) : '<p class="line sub">Empty. File a note here from the Inbox.</p>';
  });
  root.querySelector('#change')!.addEventListener('click', () => {
    let to: Bucket = here.bucket;
    const host = sheet(
      'Rename or move',
      `<label class="field"><span class="sub">Name</span>
        <input class="dest" id="name" type="text" maxlength="60" value="${esc(name)}"></label>
      <div class="chips" id="where">${PLACES.map(
        (p) => `<button class="chip tap${p.id === to ? ' on' : ''}" type="button" data-bucket="${p.id}">${p.one}</button>`,
      ).join('')}</div>
      <p class="sub">Every note in it goes along.</p>
      <button class="big" id="apply">DONE</button>`,
    );
    host.querySelector('#where')!.addEventListener('click', (ev) => {
      const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-bucket]');
      if (!el) return;
      to = el.dataset.bucket as Bucket;
      for (const c of host.querySelectorAll('#where .chip')) c.classList.toggle('on', c === el);
    });
    host.querySelector('#apply')!.addEventListener('click', async () => {
      const folder = host.querySelector<HTMLInputElement>('#name')!.value.trim();
      if (!folder) return host.querySelector<HTMLInputElement>('#name')!.focus();
      try {
        await moveFolder(here, { bucket: to, folder });
      } catch {
        return toast('Could not move it. Try again.');
      }
      closeSheet(host);
      location.replace(folderHref({ bucket: to, folder }));
    });
  });
  void list.paint();
  return list.stop;
}

/* ---------- one note ---------- */

export function brainNoteView(root: HTMLElement, id: string): Cleanup {
  let stop: Cleanup = () => {};
  let left = false;
  void getNote(id).then((note) => {
    if (left) return;
    if (!note) {
      root.innerHTML = shell('', '<p class="line sub">This note is not on this device. It may have been deleted.</p>');
      return;
    }
    stop = drawNote(root, note);
  });
  return () => {
    left = true;
    stop();
  };
}

function drawNote(root: HTMLElement, first: Note): Cleanup {
  const id = first.id;
  let note = first;
  root.innerHTML = shell(
    note.bucket === 'inbox' ? '' : 'find',
    `<div class="br-note">
      <button class="chip tap" id="place"></button>
      <input class="br-title" id="title" type="text" maxlength="200" placeholder="Title" aria-label="Title">
      <textarea class="br-text" id="text" rows="6" aria-label="Note" placeholder="Write…"></textarea>
      <div id="links"></div>
      <div id="photos"></div>
      ${
        note.study
          ? `<label class="field"><span class="sub">Still unclear. Empty this once you know.</span>
              <textarea class="br-text" id="unclear" rows="1"></textarea></label>`
          : ''
      }
      <label class="field"><span class="sub">Where it came from</span>
        <input class="dest" id="source" type="text" maxlength="200" placeholder="Book, video or page"></label>
      <p class="sub">Written ${new Date(note.created).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}. Changes save as you type.</p>
      <button class="link tap" id="delete">Delete this note</button>
    </div>`,
  );
  const fields = (['title', 'text', 'unclear', 'source'] as const)
    .map((key) => ({ key, el: root.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${key}`) }))
    .filter((f): f is { key: typeof f.key; el: HTMLInputElement | HTMLTextAreaElement } => !!f.el);
  let dropPhotos: Cleanup = () => {};
  let shown = '';

  const paint = (): void => {
    for (const { key, el } of fields) {
      const value = note[key] ?? '';
      if (el.value !== value) {
        const at = el.selectionStart;
        el.value = value;
        if (document.activeElement === el) el.setSelectionRange(at, at);
      }
      if (el instanceof HTMLTextAreaElement) grow(el);
    }
    root.querySelector('#place')!.textContent = placeName(note);
    paintLinks();
    if (shown !== note.photos.join()) {
      shown = note.photos.join();
      dropPhotos();
      const host = root.querySelector<HTMLElement>('#photos')!;
      host.innerHTML = note.photos.map((p) => `<img class="br-photo" data-photo="${p}" alt="">`).join('');
      dropPhotos = showPhotos(host);
    }
  };
  const paintLinks = (): void => {
    root.querySelector('#links')!.innerHTML = links(`${note.text}\n${note.source}`)
      .map((u) => `<a class="br-link tap" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Open ${esc(new URL(u).host)}</a>`)
      .join('');
  };

  let writing = 0;
  const refresh = async (): Promise<void> => {
    const now = await getNote(id);
    // what is being typed is newer than what is stored; the last write calls back here
    if (writing || !root.querySelector('.br-note')) return;
    if (now) {
      note = now;
      paint();
    }
  };
  const write = async (patch: Partial<Note>): Promise<void> => {
    note = { ...note, ...patch };
    writing++;
    try {
      await editNote(id, patch);
    } catch {
      toast('Could not save this change. Copy your text before you leave.');
    } finally {
      writing--;
    }
  };
  for (const { key, el } of fields)
    el.addEventListener('input', () => {
      if (el instanceof HTMLTextAreaElement) grow(el);
      void write({ [key]: el.value });
      if (key === 'text' || key === 'source') paintLinks();
    });

  root.querySelector('#place')!.addEventListener('click', () => void fileSheet(id, () => void refresh()));
  const del = root.querySelector<HTMLButtonElement>('#delete')!;
  del.addEventListener('click', async () => {
    if (!del.dataset.sure) {
      del.dataset.sure = '1';
      del.textContent = 'Tap again to delete it for good';
      setTimeout(() => {
        delete del.dataset.sure;
        del.textContent = 'Delete this note';
      }, 4000);
      return;
    }
    try {
      await deleteNote(id);
    } catch {
      return toast('Could not delete it. Try again.');
    }
    toast('Deleted');
    location.replace(note.bucket === 'inbox' ? '#/brain' : folderHref(note));
  });

  paint();
  const off = onNews(() => void refresh());
  return () => {
    off();
    dropPhotos();
  };
}
