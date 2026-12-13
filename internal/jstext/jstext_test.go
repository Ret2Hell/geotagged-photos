package jstext

import "testing"

func TestTrim(t *testing.T) {
	for _, tc := range []struct{ in, want string }{
		{"  a b  ", "a b"},
		{string(rune(0xfeff)) + "a" + string(rune(0x3000)), "a"},
		{string(rune(0x85)) + "a", string(rune(0x85)) + "a"},
		{"\t\n", ""},
	} {
		if got := Trim(tc.in); got != tc.want {
			t.Errorf("Trim(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestLength(t *testing.T) {
	for _, tc := range []struct {
		in   string
		want int
	}{
		{"", 0},
		{"abc", 3},
		{"é", 1},
		{"😀", 2},
		{"a😀b", 4},
	} {
		if got := Length(tc.in); got != tc.want {
			t.Errorf("Length(%q) = %d, want %d", tc.in, got, tc.want)
		}
	}
}
