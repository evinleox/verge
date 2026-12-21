package handlers

import (
	"crypto/subtle"
	"slices"
	"strings"
	"verge/internal/auth"
	"verge/internal/db"
	"verge/internal/mailer"
)

func (x *request) review() {
	r := x.r
	if x.path == "/changes" {
		if r.Method == "POST" {
			x.submit()
			return
		}
		status := r.URL.Query().Get("status")
		if !slices.Contains([]string{"", "pending", "rejected", "merged"}, status) {
			x.bad()
			return
		}
		list, e := x.Changes(status)
		if !x.failed(e) {
			x.ok(M{"changes": list})
		}
		return
	}
	c, e := x.Change(r.PathValue("id"))
	if x.failed(e) {
		return
	}
	if r.Method == "GET" {
		x.ok(M{"change": c})
		return
	}
	if c.Status == "merged" {
		x.fail(409, "ALREADY_MERGED", "This change has already been merged.")
		return
	}
	switch {
	case strings.HasSuffix(x.path, "/comments"):
		x.comment(&c)
	case strings.HasSuffix(x.path, "/resolve"), strings.HasSuffix(x.path, "/apply"):
		x.suggestion(&c)
	case strings.HasSuffix(x.path, "/direct-edit"):
		var in struct {
			Path string   `json:"file_path"`
			Head []string `json:"head_lines"`
			Note string
		}
		if !x.decode(&in) {
			return
		}
		for i, f := range c.Files {
			if f.Path == in.Path && in.Head != nil {
				for j, cm := range f.Comments {
					if cm.Line > len(in.Head) || cm.Line > len(f.Head) || in.Head[cm.Line-1] != f.Head[cm.Line-1] {
						f.Comments[j].Resolved = true
					}
				}
				c.Files[i].Head = in.Head
				x.edit(&c, "Direct edit recorded", in.Note)
				return
			}
		}
		x.bad()
	case strings.HasSuffix(x.path, "/reject"):
		var in struct{ Reason string }
		if !x.decode(&in) {
			return
		}
		if strings.TrimSpace(in.Reason) == "" {
			x.bad()
			return
		}
		c.Status = "rejected"
		x.record(&c, db.Ref{}, "Change rejected", in.Reason, nil)
	case strings.HasSuffix(x.path, "/approve-merge"):
		if c.Status == "rejected" {
			x.fail(409, "CHANGE_REJECTED", "A rejected change must be revised before approval.")
			return
		}
		ref, e := x.git.Merge(c)
		if x.failed(e) {
			return
		}
		c.Status = "merged"
		x.record(&c, ref, "Change approved and merged", c.Branch, nil)
	}
}
func (x *request) submit() {
	var in struct {
		Title    string
		Branch   string `json:"target_branch"`
		Passcode string
		Files    []struct {
			Path string
			Base []string `json:"base_lines"`
			Head []string `json:"head_lines"`
		}
	}
	if !x.decode(&in) {
		return
	}
	code, e := x.Code()
	if x.failed(e) {
		return
	}
	if !auth.Valid(in.Passcode, true) || subtle.ConstantTimeCompare([]byte(code.Value), []byte(in.Passcode)) != 1 {
		x.fail(403, "INVALID_PASSCODE", "The 6-character passcode does not match.")
		return
	}
	if len(in.Files) == 0 || len(in.Files) > 100 || strings.TrimSpace(in.Title) == "" || len(in.Title) > 512 || in.Branch == "" {
		x.bad()
		return
	}
	c := db.Change{ID: auth.Random(16), Author: x.user.Account, Name: x.user.Name, Title: in.Title, Branch: in.Branch, Status: "pending", Version: 1, CI: "Not run"}
	for _, f := range in.Files {
		if f.Base == nil || f.Head == nil {
			x.bad()
			return
		}
		c.Files = append(c.Files, db.File{Path: f.Path, Base: f.Base, Head: f.Head, Comments: []db.Comment{}})
	}
	ref, e := x.git.Patch(&c)
	if !x.failed(e) {
		x.record(&c, ref, "Change submitted", c.Branch, nil)
	}
}
func (x *request) comment(c *db.Change) {
	var in struct {
		Path       string `json:"file_path"`
		Line       int
		Body       string
		Suggestion *string
	}
	if !x.decode(&in) {
		return
	}
	if strings.TrimSpace(in.Body) == "" || in.Suggestion != nil && strings.ContainsAny(*in.Suggestion, "\x00\r\n") {
		x.bad()
		return
	}
	for i, f := range c.Files {
		if in.Path == f.Path && in.Line > 0 && in.Line <= len(f.Head) {
			cm := db.Comment{ID: auth.Random(16), Author: x.user.Name, Role: x.user.Role, Time: db.Now(), Line: in.Line, Body: in.Body, Suggestion: in.Suggestion}
			c.Files[i].Comments = append(f.Comments, cm)
			x.record(c, db.Ref{}, "Inline comment posted", in.Body, &cm)
			return
		}
	}
	x.bad()
}
func (x *request) suggestion(c *db.Change) {
	for i := range c.Files {
		f := &c.Files[i]
		for j := range f.Comments {
			cm := &f.Comments[j]
			if cm.ID != x.r.PathValue("comment") {
				continue
			}
			if strings.HasSuffix(x.path, "/resolve") {
				cm.Resolved = true
				x.record(c, db.Ref{}, "Comment resolved", f.Path, cm)
				return
			}
			if cm.Resolved || cm.Suggestion == nil || cm.Line > len(f.Head) {
				x.fail(409, "INVALID_SUGGESTION", "No active suggestion at this line.")
				return
			}
			f.Head[cm.Line-1] = *cm.Suggestion
			cm.Applied = true
			for k := range f.Comments {
				if f.Comments[k].Line == cm.Line {
					f.Comments[k].Resolved = true
				}
			}
			x.edit(c, "Suggestion applied", f.Path)
			return
		}
	}
	x.fail(404, "NOT_FOUND", "Comment not found.")
}
func (x *request) edit(c *db.Change, subject, note string) {
	c.Version++
	c.Status = "pending"
	ref, e := x.git.Patch(c)
	if !x.failed(e) {
		x.record(c, ref, subject, note, nil)
	}
}
func (x *request) record(c *db.Change, ref db.Ref, subject, detail string, cm *db.Comment) {
	c.Updated = db.Now()
	c.Events = append(c.Events, db.Event{Actor: x.user.Name, Action: subject, Time: c.Updated, Detail: detail})
	creating := subject == "Change submitted"
	m := mailer.Message{ChangeID: c.ID, Config: x.cfg, Subject: subject, Detail: c.ID + " | " + c.Title + "\n" + x.user.Name + " — " + detail, To: []string{c.Author + "@" + x.cfg.Domain}}
	if creating {
		all, e := x.Users()
		if x.failed(e) {
			return
		}
		m.CC = m.To
		m.To = nil
		for _, u := range all {
			if u.Role == "lead" {
				m.To = append(m.To, u.Email)
			}
		}
		if len(m.To) == 0 {
			m.To = m.CC
			m.CC = nil
		}
	} else if subject == "Change rejected" || c.Status == "merged" {
		m.CC = []string{x.user.Email}
	}
	if x.failed(x.Record(*c, ref)) || x.failed(x.recoverRef()) {
		return
	}
	if subject != "Comment resolved" {
		x.mail.Send(m)
	}
	status := 200
	if creating || subject == "Inline comment posted" {
		status = 201
	}
	if cm != nil {
		respond(x.w, status, M{"comment": cm})
	} else {
		respond(x.w, status, M{"change": c})
	}
}
