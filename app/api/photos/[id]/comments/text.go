package route

import "unicode/utf8"

func textLength(s string) int {
	return utf8.RuneCountInString(s)
}
