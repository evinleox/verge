package db

import (
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"verge/internal/auth"
	"verge/internal/config"
)

func TestBootstrap(t *testing.T) {
	c := config.Config{Path: filepath.Join(t.TempDir(), "verge.db"), SMTP: config.Settings{Domain: "company.com"}}
	var hash string
	for i := 0; i < 2; i++ {
		old := os.Stdout
		r, w, e := os.Pipe()
		if e != nil {
			t.Fatal(e)
		}
		os.Stdout = w
		s, e := Open(c)
		os.Stdout = old
		w.Close()
		b, _ := io.ReadAll(r)
		r.Close()
		if e != nil {
			t.Fatal(e)
		}
		u, e := s.User("admin")
		s.Close()
		if e != nil || !u.Must || u.Role != "admin" {
			t.Fatal("admin")
		}
		if i == 0 {
			_, suffix, _ := strings.Cut(string(b), "once): ")
			pass, _, _ := strings.Cut(suffix, " |")
			if len(pass) != 12 || !auth.Match(u.Hash, pass) {
				t.Fatal("bootstrap credential")
			}
			hash = u.Hash
			c.Password = auth.Random(12)
		} else if hash != u.Hash || len(b) != 0 {
			t.Fatal("bootstrap repeated")
		}
	}
}
