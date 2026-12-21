import { folders, heading, links, placeFor, preview, search, topics } from './model.ts';
let bad = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : `\n  got ${JSON.stringify(got)}\n want ${JSON.stringify(want)}`);
};
const n = (id, more = {}) => ({ id, title: '', text: '', source: '', photos: [], bucket: 'inbox', folder: '', created: 1, updated: 1, ...more });
const names = (x) => x.map((f) => f.folder);

t('starter areas', names(folders([])), ['Food', 'Lifting', 'Running', 'Study']);
t('the inbox is not a folder', folders([n('a')]).length, 4);
t('one folder however it is typed', folders([n('a', { bucket: 'area', folder: 'Food' }), n('b', { bucket: 'area', folder: 'food ' })]).find((f) => f.folder === 'Food').count, 2);
t('an archived starter does not come back', folders([n('a', { bucket: 'archive', folder: 'Food' })]).filter((f) => f.folder === 'Food').map((f) => f.bucket), ['archive']);

const kafka = n('k', { bucket: 'project', folder: 'Kafka', study: true, created: 5 });
t('a topic uses the folder it has', placeFor('kafka', [kafka]), { bucket: 'project', folder: 'Kafka' });
t('a new topic is an area', placeFor(' Marathi grammar ', [kafka]), { bucket: 'area', folder: 'Marathi grammar' });
t('an archived topic starts fresh', placeFor('Old', [n('o', { bucket: 'archive', folder: 'Old' })]), { bucket: 'area', folder: 'Old' });
t('topics, latest first', topics([n('a', { bucket: 'area', folder: 'Study', study: true, created: 2 }), kafka, n('c', { bucket: 'area', folder: 'Food' })]).map((x) => [x.folder, x.last]), [['Kafka', 5], ['Study', 2]]);

t('heading is the title', heading(n('a', { title: 'T', text: 'x' })), 'T');
t('or the first line', [heading(n('a', { text: '\nfirst\nsecond' })), preview(n('a', { text: '\nfirst\nsecond  line' }))], ['first', 'second line']);
t('or says it is a photo', heading(n('a', { photos: ['p'] })), 'Photo');

t('links lose the full stop', links('See https://a.com/x?y=1. And (https://b.org), https://b.org'), ['https://a.com/x?y=1', 'https://b.org']);
t('only web links', links('javascript:alert(1) file:///etc'), []);

const notes = [
  n('text', { text: 'long day\nbought café beans', updated: 3 }),
  n('title', { title: 'Café list', updated: 1 }),
  n('folder', { text: 'x', bucket: 'area', folder: 'Cafe', updated: 9 }),
  n('open', { text: 'y', unclear: 'why do beans swell' }),
];
t('title, then folder, then text', search(notes, 'cafe').map((x) => x.id), ['title', 'folder', 'text']);
t('every word must be there', search(notes, 'cafe beans').map((x) => x.id), ['text']);
t('open questions are searched', search(notes, 'swell').map((x) => x.id), ['open']);
t('nothing typed, nothing found', search(notes, '  '), []);
console.log(bad ? `${bad} FAILED` : 'brain: all green');
process.exit(bad ? 1 : 0);
