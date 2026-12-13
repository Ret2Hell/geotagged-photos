package httpjson

import (
	"errors"
	"fmt"
	"testing"

	"github.com/Ret2Hell/geotagged-photos/internal/env"
)

func TestDescribe(t *testing.T) {
	config := fmt.Errorf("%w: AWS_REGION is required", env.ErrConfig)
	if got := Describe(config); got != "invalid configuration: AWS_REGION is required" {
		t.Errorf("config error = %q", got)
	}
	if got := Describe(errors.New("body: secret@example.com")); got != "*errors.errorString" {
		t.Errorf("other error = %q", got)
	}
}
