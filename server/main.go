// The second brain's server: keeps notes and photos for Milo and lets the
// phone and the laptop share them. It is reached only through Milo's own web
// address, inside the tailnet.
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"io"
	"log"
	"net/http"
	"time"
)

const (
	maxSync  = 16 << 20
	maxPhoto = 8 << 20
)

func main() {
	addr := flag.String("addr", ":8080", "address to listen on")
	dir := flag.String("data", "/data", "folder for the database, photos and backups")
	flag.Parse()

	store, err := Open(*dir)
	if err != nil {
		log.Fatal(err)
	}
	defer store.Close()
	go backups(store)

	srv := &http.Server{Addr: *addr, Handler: handler(store), ReadTimeout: time.Minute, WriteTimeout: time.Minute}
	log.Printf("brain on %s, data in %s", *addr, *dir)
	log.Fatal(srv.ListenAndServe())
}

func backups(s *Store) {
	for {
		if err := s.Backup(time.Now(), 14); err != nil {
			log.Printf("backup: %v", err)
		}
		time.Sleep(time.Hour)
	}
}

func handler(s *Store) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/brain/health", func(w http.ResponseWriter, _ *http.Request) {
		io.WriteString(w, "ok")
	})
	mux.HandleFunc("POST /api/brain/sync", s.handleSync)
	mux.HandleFunc("PUT /api/brain/photos/{id}", s.handlePutPhoto)
	mux.HandleFunc("GET /api/brain/photos/{id}", s.handleGetPhoto)
	return mux
}

func (s *Store) handleSync(w http.ResponseWriter, r *http.Request) {
	// another website cannot send this type without asking first, and is never told yes
	if r.Header.Get("Content-Type") != "application/json" {
		http.Error(w, "send JSON", http.StatusUnsupportedMediaType)
		return
	}
	var in struct {
		Since   int64    `json:"since"`
		Changes []Change `json:"changes"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxSync)).Decode(&in); err != nil {
		http.Error(w, "bad JSON", http.StatusBadRequest)
		return
	}
	res, err := s.Sync(in.Since, in.Changes)
	var bad *badRequest
	if errors.As(err, &bad) {
		http.Error(w, bad.Error(), http.StatusBadRequest)
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(res)
}

func (s *Store) handlePutPhoto(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !idPattern.MatchString(id) {
		http.Error(w, "bad photo id", http.StatusBadRequest)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxPhoto))
	if err != nil {
		http.Error(w, "photo too big", http.StatusRequestEntityTooLarge)
		return
	}
	if !bytes.HasPrefix(body, []byte("\xff\xd8\xff")) {
		http.Error(w, "send a JPEG", http.StatusUnsupportedMediaType)
		return
	}
	if err := s.SavePhoto(id, body); err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Store) handleGetPhoto(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !idPattern.MatchString(id) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	http.ServeFile(w, r, s.photoPath(id))
}

func fail(w http.ResponseWriter, err error) {
	log.Print(err)
	http.Error(w, "something went wrong", http.StatusInternalServerError)
}
