// Package jstext measures and trims strings the way the TypeScript code and
// its zod schemas did, where JavaScript's rules differ from Go's.
package jstext

import "strings"

// Trim trims like JavaScript's String#trim, whose whitespace differs from Go's
// unicode.IsSpace: it includes U+FEFF and excludes U+0085.
func Trim(s string) string {
	return strings.TrimFunc(s, isWhitespace)
}

func isWhitespace(r rune) bool {
	switch r {
	case 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680,
		0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff:
		return true
	}
	return r >= 0x2000 && r <= 0x200a
}

// Length counts UTF-16 code units, like String#length.
func Length(s string) int {
	n := 0
	for _, r := range s {
		if r > 0xffff {
			n += 2
		} else {
			n++
		}
	}
	return n
}
