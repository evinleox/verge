package auth

import (
	"strings"
	"testing"
)

func TestRules(t *testing.T) {
	for _, s := range []string{"abcdef", "123456", "A1234", "A123456", "a1234!", "中123", "１２ab34"} {
		if Valid(s, true) {
			t.Errorf("allowed %q", s)
		}
	}
	for _, n := range []int{6, 8, 12} {
		for i := 0; i < 100; i++ {
			p := Random(n)
			if len(p) != n || !Valid(p, n == 6) {
				t.Fatal("invalid random value")
			}
		}
	}
	for _, p := range []string{"short1", "abcdefgh", "12345678", strings.Repeat("A1", 37)} {
		if Valid(p, false) {
			t.Fatal("weak password accepted")
		}
	}
	k := Key(Random(40))
	token, e := k.Issue("01", "session")
	if e != nil {
		t.Fatal(e)
	}
	id, s, e := k.Parse("Bearer " + token)
	if e != nil || id != "01" || s != "session" {
		t.Fatal("bad claims")
	}
	if _, _, e = Key(Random(40)).Parse("Bearer " + token); e == nil {
		t.Fatal("accepted wrong key")
	}
}
