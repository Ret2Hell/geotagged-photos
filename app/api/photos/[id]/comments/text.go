package route

import (
	"strings"
	"unicode/utf8"
)

// trimJS trims like JavaScript's String#trim, whose whitespace differs from
// Go's unicode.IsSpace: it includes U+FEFF and excludes U+0085.
func trimJS(s string) string {
	return strings.TrimFunc(s, isJSWhitespace)
}

func isJSWhitespace(r rune) bool {
	switch r {
	case 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680,
		0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff:
		return true
	}
	return r >= 0x2000 && r <= 0x200a
}

// textLength counts code points, as zod's string min and max do, and as the
// varchar(2000) column does.
func textLength(s string) int {
	return utf8.RuneCountInString(s)
}
