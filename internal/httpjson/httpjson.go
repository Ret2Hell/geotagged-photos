package httpjson

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"

	"github.com/Ret2Hell/geotagged-photos/internal/env"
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
	log.Printf("%s: %s", scope, Describe(err))
	Error(w, http.StatusInternalServerError, message)
}

func ISOTime(t time.Time) string {
	return t.UTC().Format("2006-01-02T15:04:05.000Z")
}

// Describe names an error for the logs: the message of a configuration
// error, otherwise only its type, because other messages can carry request
// data.
func Describe(err error) string {
	if errors.Is(err, env.ErrConfig) {
		return err.Error()
	}
	return fmt.Sprintf("%T", err)
}
