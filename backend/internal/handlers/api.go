package handlers

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"path"
	"slices"
	"strings"
	"sync"
	"verge/internal/auth"
	"verge/internal/config"
	"verge/internal/db"
	"verge/internal/gitengine"
	"verge/internal/mailer"
	"verge/internal/ratelimit"
)

type M = map[string]any
type API struct {
	db.Repository
	git     gitengine.Engine
	mail    mailer.Sender
	key     auth.Key
	origins []string
	limit   ratelimit.Bucket
	mu      sync.RWMutex
	mux     *http.ServeMux
	dummy   string
}
type request struct {
	*API
	w    http.ResponseWriter
	r    *http.Request
	user db.User
	cfg  config.Settings
	path string
}

func New(c config.Config, d db.Repository, g gitengine.Engine, m mailer.Sender) (*API, error) {
	dummy, e := auth.Hash(auth.Random(12))
	if e != nil {
		return nil, e
	}
	a := &API{Repository: d, git: g, mail: m, key: auth.Key(c.Secret), origins: c.Origins, mux: http.NewServeMux(), dummy: dummy}
	if e = a.recoverRef(); e != nil {
		return nil, e
	}
	for _, route := range []string{"POST /auth/login",
		"POST /auth/change-password",
		"GET /auth/me",
		"GET /admin/settings",
		"PUT /admin/settings",
		"GET /admin/users",
		"POST /admin/users",
		"PUT /admin/users/{account}",
		"DELETE /admin/users/{account}",
		"POST /admin/users/{account}/reset-password",
		"GET /settings/passcode",
		"PUT /settings/passcode",
		"GET /changes",
		"POST /changes",
		"GET /changes/{id}",
		"POST /changes/{id}/comments",
		"POST /changes/{id}/comments/{comment}/resolve",
		"POST /changes/{id}/comments/{comment}/apply",
		"POST /changes/{id}/direct-edit",
		"POST /changes/{id}/reject",
		"POST /changes/{id}/approve-merge"} {
		method, path, _ := strings.Cut(route, " ")
		a.mux.HandleFunc(method+" /api/v1"+path, func(w http.ResponseWriter, r *http.Request) {
			x := &request{API: a, w: w, r: r, path: path}
			x.handle()
		})
	}
	return a, nil
}
func (a *API) recoverRef() error {
	v, e := a.Pending()
	if e != nil || v.Path == "" {
		return e
	}
	if e = a.git.Publish(v); e != nil {
		return e
	}
	return a.Done()
}
func respond(w http.ResponseWriter, status int, v any) {
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
func (x *request) fail(status int, code, msg string) {
	respond(x.w, status, M{"error": M{"code": code, "message": msg}})
}
func (x *request) bad()     { x.fail(400, "INVALID_REQUEST", "Invalid request fields.") }
func (x *request) deny()    { x.fail(403, "FORBIDDEN", "Access denied.") }
func (x *request) ok(v any) { respond(x.w, 200, v) }
func (x *request) failed(e error) bool {
	if e == nil {
		return false
	}
	switch {
	case errors.Is(e, sql.ErrNoRows):
		x.fail(404, "NOT_FOUND", "Resource not found.")
	case errors.Is(e, gitengine.Conflict):
		x.fail(409, "GIT_CONFLICT", "Check the branch, file paths and current base lines.")
	default:
		log.Printf("VERGE request failed (%T)", e)
		x.fail(500, "INTERNAL_ERROR", "Unable to process request.")
	}
	return true
}
func (x *request) decode(v any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(x.w, x.r.Body, 2<<20))
	dec.DisallowUnknownFields()
	if dec.Decode(v) != nil || dec.Decode(new(any)) != io.EOF {
		x.bad()
		return false
	}
	return true
}
func (a *API) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Content-Type", "application/json")
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Vary", "Origin")
	if origin := r.Header.Get("Origin"); origin != "" && slices.Contains(a.origins, origin) {
		h.Set("Access-Control-Allow-Origin", origin)
		h.Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		h.Set("Access-Control-Allow-Methods", "GET, PUT, POST, DELETE, OPTIONS")
		if r.Method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
	}
	x := request{w: w}
	if _, pattern := a.mux.Handler(r); pattern == "" || r.Method == "HEAD" || strings.Contains(r.URL.EscapedPath(), "%") || path.Clean(r.URL.Path) != r.URL.Path {
		// Even unsupported methods and paths must respect the role boundary.
		if id, epoch, e := a.key.Parse(r.Header.Get("Authorization")); e == nil {
			if u, e := a.User(id); e == nil && u.Epoch == epoch {
				if u.Must {
					x.fail(403, "PASSWORD_CHANGE_REQUIRED", "Change your password first.")
					return
				}
				if !auth.Allowed(u.Role, strings.TrimPrefix(r.URL.Path, "/api/v1"), r.Method) {
					x.deny()
					return
				}
			}
		}
		x.fail(404, "NOT_FOUND", "Resource not found.")
		return
	}
	a.mux.ServeHTTP(w, r)
}
func (x *request) limited(key string) bool {
	if x.limit.Allow(x.path + ":" + key) {
		return false
	}
	x.fail(429, "RATE_LIMITED", "Please try again later.")
	return true
}
func (x *request) handle() {
	r := x.r
	login := x.path == "/auth/login"
	submit := x.path == "/changes" && r.Method == "POST"
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	if login && x.limited("ip:"+ip) {
		return
	}
	// Read bounded bodies before taking the review lock so a slow client cannot hold it.
	if r.Method == "POST" || r.Method == "PUT" {
		body, err := io.ReadAll(http.MaxBytesReader(x.w, r.Body, 2<<20))
		if err != nil {
			x.bad()
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(body))
	}
	if login || r.Method == "GET" {
		x.mu.RLock()
		defer x.mu.RUnlock()
	} else {
		x.mu.Lock()
		defer x.mu.Unlock()
	}
	var e error
	x.cfg, e = x.Settings()
	if x.failed(e) {
		return
	}
	if login {
		x.login()
		return
	}
	id, epoch, e := x.key.Parse(r.Header.Get("Authorization"))
	if e == nil {
		x.user, e = x.User(id)
	}
	if e != nil || x.user.Epoch != epoch {
		x.fail(401, "UNAUTHORIZED", "Please sign in.")
		return
	}
	if x.user.Must && x.path != "/auth/me" && x.path != "/auth/change-password" {
		x.fail(403, "PASSWORD_CHANGE_REQUIRED", "Change your password first.")
		return
	}
	if !auth.Allowed(x.user.Role, x.path, r.Method) {
		x.deny()
		return
	}
	if submit && (x.limited("ip:"+ip) || x.limited("user:"+id)) {
		return
	}
	switch {
	case x.path == "/auth/me":
		x.ok(M{"user": x.user, "company_email_domain": x.cfg.Domain})
	case x.path == "/auth/change-password":
		x.password()
	case x.path == "/admin/settings":
		x.settings()
	case strings.HasPrefix(x.path, "/admin/users"):
		x.users()
	case x.path == "/settings/passcode":
		x.code()
	default:
		if r.Method == "GET" {
			if v, e := x.Pending(); x.failed(e) {
				return
			} else if v.Path != "" {
				x.fail(503, "GIT_PENDING", "Repository update pending.")
				return
			}
		} else if x.failed(x.recoverRef()) {
			return
		}
		x.review()
	}
}
func (x *request) login() {
	var in struct{ Account, Password string }
	if !x.decode(&in) {
		return
	}
	if len(in.Account) > 64 || in.Account == "" {
		x.bad()
		return
	}
	if x.limited("user:" + in.Account) {
		return
	}
	u, e := x.User(in.Account)
	if e != nil {
		u.Hash = x.dummy
	}
	if !auth.Match(u.Hash, in.Password) || e != nil {
		x.fail(401, "INVALID_CREDENTIALS", "Invalid account or password.")
		return
	}
	t, e := x.key.Issue(u.Account, u.Epoch)
	if !x.failed(e) {
		x.ok(M{"token": t, "user": u, "company_email_domain": x.cfg.Domain})
	}
}
func (x *request) password() {
	var in struct {
		Current string `json:"current_password"`
		New     string `json:"new_password"`
	}
	if !x.decode(&in) {
		return
	}
	if !auth.Valid(in.New, false) || in.New == in.Current {
		x.bad()
		return
	}
	if !auth.Match(x.user.Hash, in.Current) {
		x.fail(403, "INVALID_PASSWORD", "Current password is incorrect.")
		return
	}
	h, e := auth.Hash(in.New)
	if x.failed(e) {
		return
	}
	x.user.Hash = h
	x.user.Must = false
	if !x.failed(x.Save(x.user)) {
		x.ok(M{"ok": true, "user": x.user})
	}
}
func (x *request) code() {
	if x.r.Method == "GET" {
		v, e := x.Code()
		if !x.failed(e) {
			x.ok(v)
		}
		return
	}
	var in struct{ Passcode string }
	if !x.decode(&in) {
		return
	}
	if !auth.Valid(in.Passcode, true) {
		x.bad()
		return
	}
	v := db.Code{Value: in.Passcode, Updated: db.Now()}
	if !x.failed(x.SetCode(v)) {
		x.ok(v)
	}
}
