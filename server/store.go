package main

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

const schema = `
CREATE TABLE IF NOT EXISTS note (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS note_rev ON note (rev);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`

// Store keeps every note in one SQLite file and photos as files beside it.
// Each accepted change takes the next revision, so a device can ask for
// everything after the last revision it saw.
type Store struct {
	db  *sql.DB
	dir string
	// epoch names this database. A device that sees a new one sends everything
	// it has, which is how a lost database is refilled from the phone.
	epoch string
}

// Change is an edit made on a device, on top of revision Base.
type Change struct {
	Base int64           `json:"base"`
	Note json.RawMessage `json:"note"`
}

type Revised struct {
	Rev  int64           `json:"rev"`
	Note json.RawMessage `json:"note"`
}

type SyncResult struct {
	Epoch string `json:"epoch"`
	Rev   int64  `json:"rev"`
	// Saved holds the new revision of each change that was accepted.
	Saved map[string]int64 `json:"saved"`
	// Notes are the ones this device does not have yet.
	Notes []Revised `json:"notes"`
}

func Open(dir string) (*Store, error) {
	if err := os.MkdirAll(filepath.Join(dir, "photos"), 0o700); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", "file:"+filepath.Join(dir, "brain.db")+
		"?_pragma=journal_mode(WAL)&_pragma=synchronous(FULL)&_pragma=busy_timeout(5000)")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, err
	}
	s := &Store{db: db, dir: dir}
	if _, err := db.Exec(`INSERT OR IGNORE INTO meta VALUES ('epoch', ?)`, rand.Text()); err != nil {
		db.Close()
		return nil, err
	}
	if err := db.QueryRow(`SELECT value FROM meta WHERE key = 'epoch'`).Scan(&s.epoch); err != nil {
		db.Close()
		return nil, err
	}
	return s, nil
}

func (s *Store) Close() error { return s.db.Close() }

// Sync applies a device's changes, then returns what it is missing since the
// revision it last saw. Sending the same changes twice is harmless.
func (s *Store) Sync(since int64, changes []Change) (SyncResult, error) {
	res := SyncResult{Epoch: s.epoch, Saved: map[string]int64{}, Notes: []Revised{}}
	tx, err := s.db.Begin()
	if err != nil {
		return res, err
	}
	defer tx.Rollback()

	if err := tx.QueryRow(`SELECT coalesce(max(rev), 0) FROM note`).Scan(&res.Rev); err != nil {
		return res, err
	}
	put := func(id string, body json.RawMessage) error {
		res.Rev++
		_, err := tx.Exec(`INSERT INTO note VALUES (?, ?, ?)
			ON CONFLICT (id) DO UPDATE SET rev = excluded.rev, body = excluded.body`, id, res.Rev, string(body))
		return err
	}

	var refused []string
	var dropped []string
	for _, c := range changes {
		note, err := parseNote(c.Note)
		if err != nil {
			return res, &badRequest{err}
		}
		rev, body, err := current(tx, note.ID)
		if err != nil {
			return res, err
		}
		var was Note
		if body != nil {
			if was, err = parseNote(body); err != nil {
				return res, err
			}
		}
		switch {
		case body != nil && sameNote(body, c.Note):
			res.Saved[note.ID] = rev
		case body == nil || rev <= c.Base || was.Deleted:
			// a new note, an edit on top of the latest, or an edit that outlives a delete
			if err := put(note.ID, c.Note); err != nil {
				return res, err
			}
			res.Saved[note.ID] = res.Rev
			for _, p := range was.Photos {
				if !slices.Contains(note.Photos, p) {
					dropped = append(dropped, p)
				}
			}
		case note.Deleted:
			// edited elsewhere since: the edit wins
			refused = append(refused, note.ID)
		default:
			refused = append(refused, note.ID)
			if err := keepBoth(tx, note, c.Note, put); err != nil {
				return res, err
			}
		}
	}

	rows, err := tx.Query(`SELECT id, rev, body FROM note WHERE rev > ? OR id IN (SELECT value FROM json_each(?)) ORDER BY rev`,
		since, toJSON(refused))
	if err != nil {
		return res, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, body string
		var r Revised
		if err := rows.Scan(&id, &r.Rev, &body); err != nil {
			return res, err
		}
		if res.Saved[id] == r.Rev {
			continue // the device just sent it
		}
		r.Note = json.RawMessage(body)
		res.Notes = append(res.Notes, r)
	}
	if err := rows.Err(); err != nil {
		return res, err
	}
	rows.Close()

	unused, err := unusedPhotos(tx, dropped)
	if err != nil {
		return res, err
	}
	if err := tx.Commit(); err != nil {
		return res, err
	}
	for _, p := range unused {
		os.Remove(s.photoPath(p))
	}
	return res, nil
}

func current(tx *sql.Tx, id string) (int64, json.RawMessage, error) {
	var rev int64
	var body string
	err := tx.QueryRow(`SELECT rev, body FROM note WHERE id = ?`, id).Scan(&rev, &body)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil, nil
	}
	return rev, json.RawMessage(body), err
}

// keepBoth files the later of two clashing edits as its own note. The id comes
// from what it says, so a retry finds the copy instead of making another.
func keepBoth(tx *sql.Tx, note Note, raw json.RawMessage, put func(string, json.RawMessage) error) error {
	title := strings.TrimSpace(note.Title + " (other copy)")
	sum := sha256.Sum256(raw)
	id := fmt.Sprintf("%.60s-%s", note.ID, hex.EncodeToString(sum[:6]))
	if _, body, err := current(tx, id); err != nil || body != nil {
		return err
	}
	other, err := copyOf(raw, id, title)
	if err != nil {
		return err
	}
	return put(id, other)
}

// unusedPhotos picks out the photos that no note mentions any more.
func unusedPhotos(tx *sql.Tx, ids []string) ([]string, error) {
	var out []string
	for _, id := range ids {
		var used bool
		err := tx.QueryRow(`SELECT EXISTS (SELECT 1 FROM note, json_each(note.body, '$.photos') p WHERE p.value = ?)`, id).Scan(&used)
		if err != nil {
			return nil, err
		}
		if !used {
			out = append(out, id)
		}
	}
	return out, nil
}

func (s *Store) photoPath(id string) string { return filepath.Join(s.dir, "photos", id+".jpg") }

// SavePhoto writes the whole file first and then names it, so a photo is
// either all there or not there.
func (s *Store) SavePhoto(id string, jpeg []byte) error {
	tmp, err := os.CreateTemp(filepath.Join(s.dir, "photos"), "new-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(jpeg)
	if err == nil {
		err = tmp.Sync()
	}
	if err := errors.Join(err, tmp.Close()); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), s.photoPath(id))
}

// Backup copies the database to a file named after the day and keeps the newest few.
func (s *Store) Backup(day time.Time, keep int) error {
	dir := filepath.Join(s.dir, "backups")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	path := filepath.Join(dir, "brain-"+day.Format("2006-01-02")+".db")
	if _, err := os.Stat(path); err == nil {
		return nil
	}
	tmp := path + ".part"
	os.Remove(tmp)
	if _, err := s.db.Exec(`VACUUM INTO ?`, tmp); err != nil {
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		return err
	}
	old, err := filepath.Glob(filepath.Join(dir, "brain-*.db"))
	if err != nil {
		return err
	}
	slices.Sort(old)
	for len(old) > keep {
		os.Remove(old[0])
		old = old[1:]
	}
	return nil
}

func toJSON(v []string) string {
	if v == nil {
		return "[]"
	}
	b, _ := json.Marshal(v)
	return string(b)
}

type badRequest struct{ err error }

func (e *badRequest) Error() string { return e.err.Error() }
