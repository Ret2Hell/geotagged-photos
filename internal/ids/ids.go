// Package ids validates ids the way zod's z.uuid() does, and makes new ones
// like Node's crypto.randomUUID().
package ids

import (
	"crypto/rand"
	"fmt"
	"regexp"
)

// RFC 9562 UUIDs of versions 1 to 8, plus the nil and max UUIDs.
var uuid = regexp.MustCompile(`^(?i:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$`)

func Valid(id string) bool {
	return uuid.MatchString(id)
}

// New returns a random version 4 UUID. The standard library's uuid package
// needs Go 1.27; go.mod allows Go 1.25.
func New() string {
	var b [16]byte
	rand.Read(b[:])
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}
