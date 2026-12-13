// Package httpjson writes the JSON responses shared by the Go route handlers.
package httpjson

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"time"
)

func Write(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	// Like JSON.stringify: no HTML escaping, which would turn every & in a
	// signed URL into \u0026.
	encoder := json.NewEncoder(w)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(body); err != nil {
		log.Printf("[http] Response encoding failed: %T", err)
	}
}

func Error(w http.ResponseWriter, status int, message string) {
	Write(w, status, map[string]string{"error": message})
}

// Fail logs the error's type, never its message, which can contain request
// data, then sends a 500 with a message for the user.
func Fail(w http.ResponseWriter, scope string, err error, message string) {
	log.Printf("%s: %s", scope, fmt.Sprintf("%T", err))
	Error(w, http.StatusInternalServerError, message)
}

// ISOTime formats a time like JavaScript's Date#toISOString, which the
// TypeScript routes sent and the clients' schemas accept.
func ISOTime(t time.Time) string {
	return t.UTC().Format("2006-01-02T15:04:05.000Z")
}
