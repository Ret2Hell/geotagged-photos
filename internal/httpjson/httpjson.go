package httpjson

import (
	"encoding/json"
	"log"
	"net/http"
	"time"
)

func Write(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	encoder := json.NewEncoder(w)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(body); err != nil {
		log.Printf("[http] Response encoding failed: %T", err)
	}
}

func Error(w http.ResponseWriter, status int, message string) {
	Write(w, status, map[string]string{"error": message})
}

func Fail(w http.ResponseWriter, scope string, err error, message string) {
	log.Printf("%s: %T", scope, err)
	Error(w, http.StatusInternalServerError, message)
}

func ISOTime(t time.Time) string {
	return t.UTC().Format("2006-01-02T15:04:05.000Z")
}
