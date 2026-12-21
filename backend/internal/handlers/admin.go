package handlers

import (
	"database/sql"
	"errors"
	"net"
	"net/mail"
	"regexp"
	"strings"
	"verge/internal/auth"
	"verge/internal/db"
	"verge/internal/mailer"
)

var digits = regexp.MustCompile("^[0-9]{1,64}$")
var label = regexp.MustCompile("^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$")

func domain(s string) bool {
	parts := strings.Split(s, ".")
	if len(s) > 253 || len(parts) < 2 || digits.MatchString(parts[len(parts)-1]) {
		return false
	}
	for _, p := range parts {
		if !label.MatchString(p) {
			return false
		}
	}
	return true
}
func (x *request) settings() {
	if x.r.Method == "GET" {
		x.ok(x.cfg)
		return
	}
	var in struct {
		Domain string  `json:"company_email_domain"`
		Host   string  `json:"smtp_host"`
		Port   int     `json:"smtp_port"`
		From   string  `json:"smtp_from"`
		User   *string `json:"smtp_user"`
		Pass   *string `json:"smtp_pass"`
	}
	m := x.cfg
	in.Host = m.Host
	in.Port = m.Port
	in.From = m.From
	in.Domain = m.Domain
	if !x.decode(&in) {
		return
	}
	addr, e := mail.ParseAddress(in.From)
	if !domain(in.Domain) || (!domain(in.Host) && !label.MatchString(in.Host) && net.ParseIP(in.Host) == nil) || in.Port < 1 || in.Port > 65535 || e != nil || addr.Address != in.From || strings.ContainsAny(in.From, "\r\n") {
		x.bad()
		return
	}
	if m.Host != in.Host || m.Port != in.Port {
		m.User = ""
		m.Pass = ""
	}
	m.Domain = in.Domain
	m.Host = in.Host
	m.Port = in.Port
	m.From = in.From
	if in.User != nil {
		m.User = *in.User
	}
	if in.Pass != nil {
		m.Pass = *in.Pass
	}
	if !x.failed(x.Configure(m)) {
		x.ok(m)
	}
}
func (x *request) users() {
	r := x.r
	if r.Method == "GET" {
		all, e := x.Users()
		if x.failed(e) {
			return
		}
		q := strings.ToLower(r.URL.Query().Get("q"))
		role := r.URL.Query().Get("role")
		out := []db.User{}
		for _, u := range all {
			if (role == "" || role == u.Role) && strings.Contains(strings.ToLower(u.Account+" "+u.Name+" "+u.Email), q) {
				out = append(out, u)
			}
		}
		x.ok(M{"users": out})
		return
	}
	create := x.path == "/admin/users"
	id := r.PathValue("account")
	var in struct{ Account, Name, Role string }
	if create || r.Method == "PUT" {
		if !x.decode(&in) {
			return
		}
		if create {
			id = in.Account
		} else if in.Account != "" {
			x.bad()
			return
		}
		in.Name = strings.TrimSpace(in.Name)
		if len(in.Name) > 256 || in.Name == "" || strings.ContainsAny(in.Name, "\r\n") || (in.Role != "dev" && in.Role != "lead") {
			x.bad()
			return
		}
	}
	if !digits.MatchString(id) {
		x.bad()
		return
	}
	u, e := x.User(id)
	if create {
		if e == nil {
			x.fail(409, "ACCOUNT_EXISTS", "Account already exists.")
			return
		}
		if !errors.Is(e, sql.ErrNoRows) && x.failed(e) {
			return
		}
		u = db.User{Account: id, Name: in.Name, Role: in.Role, Created: db.Now(), Email: id + "@" + x.cfg.Domain}
	} else if x.failed(e) {
		return
	}
	switch r.Method {
	case "DELETE":
		if !x.failed(x.Delete(id)) {
			x.ok(M{"ok": true})
		}
	case "PUT":
		u.Name = in.Name
		u.Role = in.Role
		if !x.failed(x.Save(u)) {
			x.ok(M{"user": u})
		}
	case "POST":
		p := auth.Random(8)
		u.Hash, e = auth.Hash(p)
		u.Must = true
		u.Epoch = auth.Random(24)
		if x.failed(e) || x.failed(x.Save(u)) {
			return
		}
		subject := "Your VERGE password has been reset"
		if create {
			subject = "Welcome to VERGE"
		}
		x.mail.Send(mailer.Message{Config: x.cfg, To: []string{u.Email}, Subject: subject, Detail: "Your employee account is " + id + ". Please obtain your temporary password from your administrator through a secure channel and change it at first sign-in."})
		if create {
			respond(x.w, 201, M{"user": u, "initial_password": p})
		} else {
			x.ok(M{"account": id, "temporary_password": p})
		}
	}
}
