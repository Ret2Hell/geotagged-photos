// Package httpjson writes the JSON responses shared by the Go route handlers.
package httpjson

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
)

func Write(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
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
