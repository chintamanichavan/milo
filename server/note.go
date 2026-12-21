package main

import (
	"encoding/json"
	"errors"
	"reflect"
	"regexp"
)

// Note holds the few fields the server reads. The rest of a note belongs to
// the app and is kept exactly as it arrived.
type Note struct {
	ID      string   `json:"id"`
	Title   string   `json:"title"`
	Photos  []string `json:"photos"`
	Deleted bool     `json:"deleted"`
}

var idPattern = regexp.MustCompile(`^[a-z0-9-]{8,80}$`)

func parseNote(raw json.RawMessage) (Note, error) {
	var n Note
	if err := json.Unmarshal(raw, &n); err != nil {
		return n, err
	}
	if !idPattern.MatchString(n.ID) {
		return n, errors.New("bad note id")
	}
	for _, p := range n.Photos {
		if !idPattern.MatchString(p) {
			return n, errors.New("bad photo id")
		}
	}
	return n, nil
}

// sameNote reports whether two versions say the same thing, whenever they were saved.
func sameNote(a, b json.RawMessage) bool {
	var x, y map[string]any
	if json.Unmarshal(a, &x) != nil || json.Unmarshal(b, &y) != nil {
		return false
	}
	delete(x, "updated")
	delete(y, "updated")
	return reflect.DeepEqual(x, y)
}

// copyOf is the same note under another id, so neither of two edits is lost.
func copyOf(raw json.RawMessage, id, title string) (json.RawMessage, error) {
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	m["id"], m["title"] = id, title
	return json.Marshal(m)
}
