// Package ids validates ids the way zod's z.uuid() does: RFC 9562 UUIDs of
// versions 1 to 8, plus the nil and max UUIDs.
package ids

import "regexp"

var uuid = regexp.MustCompile(`^(?i:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$`)

func Valid(id string) bool {
	return uuid.MatchString(id)
}
