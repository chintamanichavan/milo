package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func open(t *testing.T) *Store {
	t.Helper()
	s, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

func note(id, text string, more ...string) json.RawMessage {
	extra := ""
	if len(more) > 0 {
		extra = "," + strings.Join(more, ",")
	}
	return json.RawMessage(fmt.Sprintf(`{"id":%q,"title":"","text":%q,"updated":1%s}`, id, text, extra))
}

func sync(t *testing.T, s *Store, since int64, changes ...Change) SyncResult {
	t.Helper()
	res, err := s.Sync(since, changes)
	if err != nil {
		t.Fatal(err)
	}
	return res
}

func texts(res SyncResult) string {
	var out []string
	for _, r := range res.Notes {
		var n struct{ Title, Text string }
		json.Unmarshal(r.Note, &n)
		out = append(out, strings.TrimSpace(n.Title+" "+n.Text))
	}
	return strings.Join(out, "|")
}

const a = "n-aaaaaaaa"

func TestANoteReachesTheOtherDevice(t *testing.T) {
	s := open(t)
	sent := sync(t, s, 0, Change{0, note(a, "hello")})
	if sent.Saved[a] != 1 || len(sent.Notes) != 0 {
		t.Fatalf("sender got %+v", sent)
	}
	got := sync(t, s, 0)
	if texts(got) != "hello" {
		t.Fatalf("other device got %q", texts(got))
	}
	if again := sync(t, s, got.Rev); len(again.Notes) != 0 {
		t.Fatalf("nothing is new, got %q", texts(again))
	}
}

func TestARetryChangesNothing(t *testing.T) {
	s := open(t)
	first := sync(t, s, 0, Change{0, note(a, "hello")})
	again := sync(t, s, 0, Change{0, note(a, "hello")})
	if again.Rev != first.Rev || again.Saved[a] != 1 {
		t.Fatalf("retry gave %+v", again)
	}
}

func TestClashingEditsAreBothKept(t *testing.T) {
	s := open(t)
	sync(t, s, 0, Change{0, note(a, "start")})
	sync(t, s, 1, Change{1, note(a, "from the phone")})
	clash := Change{1, note(a, "from the laptop")}
	res := sync(t, s, 1, clash)
	if _, ok := res.Saved[a]; ok {
		t.Fatal("the late edit must not replace the first")
	}
	want := "from the phone|(other copy) from the laptop"
	if texts(res) != want {
		t.Fatalf("got %q, want %q", texts(res), want)
	}
	if retry := sync(t, s, res.Rev, clash); retry.Rev != res.Rev {
		t.Fatal("a retry made a second copy")
	}
}

func TestAnEditOutlivesADelete(t *testing.T) {
	s := open(t)
	sync(t, s, 0, Change{0, note(a, "start")})
	sync(t, s, 1, Change{1, note(a, "edited")})
	res := sync(t, s, 2, Change{1, note(a, "", `"deleted":true`)})
	if texts(res) != "edited" {
		t.Fatalf("a stale delete won: %q", texts(res))
	}
	sync(t, s, 2, Change{2, note(a, "", `"deleted":true`)})
	back := sync(t, s, 3, Change{2, note(a, "edited again")})
	if back.Saved[a] != 4 {
		t.Fatalf("a stale edit was lost to a delete: %+v", back)
	}
}

func TestFieldsTheServerDoesNotKnowSurvive(t *testing.T) {
	s := open(t)
	sync(t, s, 0, Change{0, note(a, "x", `"summary":"short"`)})
	if got := string(sync(t, s, 0).Notes[0].Note); !strings.Contains(got, `"summary":"short"`) {
		t.Fatalf("got %s", got)
	}
}

func TestBadIDsAreRefusedAndNothingIsHalfSaved(t *testing.T) {
	s := open(t)
	_, err := s.Sync(0, []Change{{0, note(a, "fine")}, {0, note("../../etc", "bad")}})
	if err == nil {
		t.Fatal("accepted a bad id")
	}
	if res := sync(t, s, 0); len(res.Notes) != 0 {
		t.Fatal("half of a refused batch was saved")
	}
}

func TestPhotosGoWhenNoNoteUsesThem(t *testing.T) {
	s := open(t)
	const p = "p-12345678"
	if err := s.SavePhoto(p, []byte("\xff\xd8\xff")); err != nil {
		t.Fatal(err)
	}
	const b = "n-bbbbbbbb"
	with := `"photos":["` + p + `"]`
	sync(t, s, 0, Change{0, note(a, "one", with)}, Change{0, note(b, "two", with)})
	sync(t, s, 2, Change{1, note(a, "", `"deleted":true`)})
	if _, err := os.Stat(s.photoPath(p)); err != nil {
		t.Fatal("a photo another note uses was removed")
	}
	sync(t, s, 3, Change{2, note(b, "", `"deleted":true`)})
	if _, err := os.Stat(s.photoPath(p)); err == nil {
		t.Fatal("an unused photo was left behind")
	}
}

func TestReopeningKeepsNotesAndEpoch(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	epoch := sync(t, s, 0, Change{0, note(a, "still here")}).Epoch
	s.Close()
	if s, err = Open(dir); err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if res := sync(t, s, 0); texts(res) != "still here" || res.Epoch != epoch {
		t.Fatalf("got %+v", res)
	}
}

func TestBackupsOpenAndOldOnesGo(t *testing.T) {
	s := open(t)
	sync(t, s, 0, Change{0, note(a, "safe")})
	day := time.Date(2026, 12, 20, 9, 0, 0, 0, time.UTC)
	for i := range 4 {
		if err := s.Backup(day.AddDate(0, 0, i), 2); err != nil {
			t.Fatal(err)
		}
	}
	files, _ := filepath.Glob(filepath.Join(s.dir, "backups", "*"))
	if len(files) != 2 || !strings.HasSuffix(files[1], "brain-2026-12-23.db") {
		t.Fatalf("kept %v", files)
	}
	dir := t.TempDir()
	data, _ := os.ReadFile(files[1])
	os.WriteFile(filepath.Join(dir, "brain.db"), data, 0o600)
	restored, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer restored.Close()
	if got := texts(sync(t, restored, 0)); got != "safe" {
		t.Fatalf("restored %q", got)
	}
}

func TestHTTP(t *testing.T) {
	h := handler(open(t))
	call := func(method, path, kind, body string) int {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("Content-Type", kind)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	jpeg := "\xff\xd8\xff and the rest"
	for _, c := range []struct {
		method, path, kind, body string
		want                     int
	}{
		{"POST", "/api/brain/sync", "application/json", `{"since":0}`, http.StatusOK},
		{"POST", "/api/brain/sync", "text/plain", `{"since":0}`, http.StatusUnsupportedMediaType},
		{"POST", "/api/brain/sync", "application/json", `{`, http.StatusBadRequest},
		{"PUT", "/api/brain/photos/p-12345678", "image/jpeg", jpeg, http.StatusNoContent},
		{"GET", "/api/brain/photos/p-12345678", "", "", http.StatusOK},
		{"GET", "/api/brain/photos/p-87654321", "", "", http.StatusNotFound},
		{"PUT", "/api/brain/photos/p-12345678", "image/jpeg", "<html>", http.StatusUnsupportedMediaType},
		{"PUT", "/api/brain/photos/..%2Fescape", "image/jpeg", jpeg, http.StatusBadRequest},
	} {
		if got := call(c.method, c.path, c.kind, c.body); got != c.want {
			t.Errorf("%s %s: got %d, want %d", c.method, c.path, got, c.want)
		}
	}
}
