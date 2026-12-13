package route

import "unicode/utf8"

// textLength counts code points, as zod's string min and max do, and as the
// varchar(2000) column does.
func textLength(s string) int {
	return utf8.RuneCountInString(s)
}
