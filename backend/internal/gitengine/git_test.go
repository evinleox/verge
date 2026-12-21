package gitengine

import (
	"errors"
	"testing"
	"verge/internal/db"
)

func TestParallelReviews(t *testing.T) {
	root := t.TempDir()
	g, e := Open(root)
	if e != nil {
		t.Fatal(e)
	}
	makeChange := func(id, path string) db.Change {
		c := db.Change{ID: id, Version: 1, Branch: "main", Status: "pending", Files: []db.File{{Path: path, Head: []string{id}}}}
		v, e := g.Patch(&c)
		if e != nil {
			t.Fatal(e)
		}
		if e = g.Publish(v); e != nil {
			t.Fatal(e)
		}
		if c.Add != 1 {
			t.Fatal("invalid diff")
		}
		return c
	}
	a := makeChange("a", "one")
	b := makeChange("b", "two")
	c := makeChange("c", "one")
	for _, ch := range []db.Change{a, b} {
		v, e := g.Merge(ch)
		if e != nil {
			t.Fatal(e)
		}
		if e = g.Publish(v); e != nil {
			t.Fatal(e)
		}
		if e = g.Publish(v); e != nil {
			t.Fatal(e)
		}
	}
	if _, e = g.Merge(c); !errors.Is(e, Conflict) {
		t.Fatal("conflict not blocked", e)
	}
	g, e = Open(root)
	if e != nil {
		t.Fatal(e)
	}
	for path, want := range map[string]string{"one": "a", "two": "b"} {
		if got, e := g.run("", "show", "main:"+path); e != nil || got != want {
			t.Fatal(path, e, got)
		}
	}
}
