package gitengine

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"verge/internal/db"
)

type Engine struct{ dir, index string }

var Conflict = errors.New("conflicting or stale Git content")

func (g Engine) run(input string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", args...)
	cmd.Dir = g.dir
	cmd.Env = append(os.Environ(), "GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL="+os.DevNull, "GIT_LITERAL_PATHSPECS=1", "GIT_AUTHOR_NAME=VERGE", "GIT_AUTHOR_EMAIL=verge@localhost", "GIT_COMMITTER_NAME=VERGE", "GIT_COMMITTER_EMAIL=verge@localhost")
	if g.index != "" {
		cmd.Env = append(cmd.Env, "GIT_INDEX_FILE="+g.index)
	}
	cmd.Stdin = strings.NewReader(input)
	b, e := cmd.Output()
	if e != nil {
		return "", fmt.Errorf("git %s: %w", args[0], e)
	}
	return strings.TrimSpace(string(b)), nil
}
func Open(root string) (Engine, error) {
	dir, e := filepath.Abs(filepath.Join(root, "core-engine.git"))
	g := Engine{dir: dir}
	if e != nil {
		return g, e
	}
	if e = os.MkdirAll(dir, 0700); e != nil {
		return g, e
	}
	if _, e = g.run("", "init", "--bare", "--initial-branch=main"); e != nil {
		return g, e
	}
	if _, e = g.run("", "rev-parse", "--verify", "refs/heads/main"); e == nil {
		return g, nil
	}
	tree, e := g.run("", "mktree")
	if e != nil {
		return g, e
	}
	id, e := g.run("Initialize VERGE\n", "commit-tree", tree)
	if e != nil {
		return g, e
	}
	return g, g.Publish(db.Ref{Path: "refs/heads/main", New: id})
}
func (g Engine) Publish(v db.Ref) error {
	if v.Path == "" {
		return nil
	}
	if cur, e := g.run("", "rev-parse", "--verify", v.Path); e == nil && cur == v.New {
		return nil
	}
	_, e := g.run("", "update-ref", v.Path, v.New, v.Old)
	return e
}
func patch(c db.Change, n int) string { return fmt.Sprintf("refs/changes/%s/v%d", c.ID, n) }
func (g Engine) target(c db.Change) (string, string, error) {
	ref := "refs/heads/" + c.Branch
	if strings.HasPrefix(c.Branch, "-") || len(c.Branch) > 200 {
		return "", "", Conflict
	}
	if _, e := g.run("", "check-ref-format", ref); e != nil {
		return "", "", Conflict
	}
	id, e := g.run("", "rev-parse", "--verify", ref)
	if e != nil {
		return "", "", Conflict
	}
	return ref, id, nil
}
func (g Engine) blob(lines []string) (string, error) {
	for _, s := range lines {
		if strings.ContainsAny(s, "\x00\r\n") {
			return "", Conflict
		}
	}
	data := strings.Join(lines, "\n")
	if len(lines) > 0 {
		data += "\n"
	}
	return g.run(data, "hash-object", "-w", "--stdin")
}
func (g Engine) Patch(c *db.Change) (db.Ref, error) {
	var v db.Ref
	_, parent, e := g.target(*c)
	if e != nil {
		return v, e
	}
	if c.Version > 1 {
		parent = patch(*c, c.Version-1)
	}
	dir, e := os.MkdirTemp("", "verge")
	if e != nil {
		return v, e
	}
	defer os.RemoveAll(dir)
	g.index = filepath.Join(dir, "index")
	if _, e = g.run("", "read-tree", parent); e != nil {
		return v, e
	}
	c.Add = 0
	c.Del = 0
	seen := map[string]bool{}
	for i := range c.Files {
		f := &c.Files[i]
		p := f.Path
		if seen[p] || len(p) > 512 || strings.ContainsAny(p, "\\:\r\n\t\x00") || strings.HasPrefix(p, "-") {
			return v, Conflict
		}
		seen[p] = true
		for _, part := range strings.Split(p, "/") {
			if part == "" || part == "." || part == ".." || strings.EqualFold(part, ".git") {
				return v, Conflict
			}
		}
		base, e := g.blob(f.Base)
		if e != nil {
			return v, e
		}
		head, e := g.blob(f.Head)
		if e != nil {
			return v, e
		}
		if c.Version == 1 {
			entry, e := g.run("", "ls-tree", parent, "--", p)
			if e != nil {
				return v, e
			}
			if entry != "" && !strings.HasPrefix(entry, "100644 blob "+base+"\t") {
				return v, Conflict
			}
		}
		stats, e := g.run("", "diff", "--numstat", base, head)
		if e != nil {
			return v, e
		}
		f.Add, f.Del = 0, 0
		if stats != "" {
			fields := strings.Fields(stats)
			if len(fields) < 2 {
				return v, Conflict
			}
			f.Add, e = strconv.Atoi(fields[0])
			if e != nil {
				return v, e
			}
			f.Del, e = strconv.Atoi(fields[1])
			if e != nil {
				return v, e
			}
		}
		c.Add += f.Add
		c.Del += f.Del
		if _, e = g.run("", "update-index", "--add", "--cacheinfo", "100644", head, p); e != nil {
			return v, Conflict
		}
	}
	tree, e := g.run("", "write-tree")
	if e != nil {
		return v, e
	}
	v.Path = patch(*c, c.Version)
	v.New, e = g.run(v.Path+" "+c.Title+"\n", "commit-tree", tree, "-p", parent)
	return v, e
}
func (g Engine) Merge(c db.Change) (db.Ref, error) {
	var v db.Ref
	if c.Status != "pending" {
		return v, Conflict
	}
	ref, old, e := g.target(c)
	if e != nil {
		return v, e
	}
	head, e := g.run("", "rev-parse", "--verify", patch(c, c.Version))
	if e != nil {
		return v, e
	}
	v = db.Ref{Path: ref, Old: old, New: head}
	base, e := g.run("", "merge-base", old, head)
	if e != nil {
		return v, e
	}
	if base == old {
		return v, nil
	}
	tree, e := g.run("", "merge-tree", "--write-tree", old, head)
	if e != nil {
		return v, Conflict
	}
	v.New, e = g.run("Squash "+c.ID+" "+c.Title+"\n", "commit-tree", tree, "-p", old)
	return v, e
}
