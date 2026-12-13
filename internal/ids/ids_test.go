package ids

import (
	"regexp"
	"testing"
)

var v4 = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

func TestNew(t *testing.T) {
	seen := map[string]bool{}
	for range 1000 {
		id := New()
		if !v4.MatchString(id) || !Valid(id) {
			t.Fatalf("New() = %q, want a lowercase version 4 UUID", id)
		}
		if seen[id] {
			t.Fatalf("New() repeated %q", id)
		}
		seen[id] = true
	}
}

func TestValid(t *testing.T) {
	for id, want := range map[string]bool{
		"931a65f3-2bf0-43e2-9fb9-c402963102d7": true,
		"931A65F3-2BF0-43E2-9FB9-C402963102D7": true,
		"00000000-0000-0000-0000-000000000000": true,
		"ffffffff-ffff-ffff-ffff-ffffffffffff": true,
		"931a65f3-2bf0-03e2-9fb9-c402963102d7": false, // version 0
		"931a65f3-2bf0-43e2-7fb9-c402963102d7": false, // wrong variant
		"931a65f32bf043e29fb9c402963102d7":     false,
		"":                                     false,
		"not-a-uuid":                           false,
	} {
		if got := Valid(id); got != want {
			t.Errorf("Valid(%q) = %v, want %v", id, got, want)
		}
	}
}
