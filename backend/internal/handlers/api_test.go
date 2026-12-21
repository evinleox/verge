package handlers

import (
	"encoding/json"
	"io"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"verge/internal/auth"
	"verge/internal/config"
	"verge/internal/db"
	"verge/internal/gitengine"
	"verge/internal/mailer"
	"verge/internal/ratelimit"
)

type mailbox []mailer.Message

func (m *mailbox) Send(v mailer.Message) { *m = append(*m, v) }
func TestWorkflow(t *testing.T) {
	root := t.TempDir()
	cfg := config.Config{Path: filepath.Join(root, "test.db"), Root: root, Password: auth.Random(12), Secret: auth.Random(40), SMTP: config.Settings{Domain: "company.com", Host: "mailpit", Port: 1025, From: "no-reply@company.com"}}
	old := os.Stdout
	rd, wr, _ := os.Pipe()
	os.Stdout = wr
	store, e := db.Open(cfg)
	os.Stdout = old
	wr.Close()
	io.Copy(io.Discard, rd)
	rd.Close()
	if e != nil {
		t.Fatal(e)
	}
	defer store.Close()
	g, e := gitengine.Open(root)
	if e != nil {
		t.Fatal(e)
	}
	var box mailbox
	a, e := New(cfg, store, g, &box)
	if e != nil {
		t.Fatal(e)
	}
	call := func(token, method, path string, body M, status int) M {
		t.Helper()
		b, _ := json.Marshal(body)
		r := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(string(b)))
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		a.ServeHTTP(w, r)
		var out M
		if json.Unmarshal(w.Body.Bytes(), &out) != nil || w.Code != status || status >= 400 && out["error"] == nil {
			t.Fatalf("%s %s got %d want %d error %v", method, path, w.Code, status, out["error"])
		}
		return out
	}
	sign := func(id, p string) string {
		t.Helper()
		token := call("", "POST", "/auth/login", M{"account": id, "password": p}, 200)["token"].(string)
		if call(token, "GET", "/auth/me", nil, 200)["user"].(M)["must_change_password"] != true {
			t.Fatal("missing password lock")
		}
		if call(token, "GET", "/changes", nil, 403)["error"].(M)["code"] != "PASSWORD_CHANGE_REQUIRED" {
			t.Fatal("lock")
		}
		call(token, "POST", "/auth/change-password", M{"current_password": p, "new_password": "weak"}, 400)
		call(token, "POST", "/auth/change-password", M{"current_password": p, "new_password": auth.Random(16)}, 200)
		return token
	}
	call("", "GET", "/changes", nil, 401)
	admin := sign("admin", cfg.Password)
	for _, p := range []string{"/changes", "/changes/abc", "/changes/abc/unknown", "/settings/passcode"} {
		call(admin, "GET", p, nil, 403)
	}
	for _, p := range []string{"/changes", "/changes/abc/comments", "/changes/abc/approve-merge"} {
		call(admin, "POST", p, nil, 403)
	}
	call(admin, "PUT", "/settings/passcode", nil, 403)
	call(admin, "DELETE", "/changes/abc", nil, 403)
	users := "/admin/users"
	for _, id := range []string{"", "admin", "-2", "0A", "０１", "1 "} {
		call(admin, "POST", users, M{"account": id, "name": "Test", "role": "lead"}, 400)
	}
	create := func(id, role string) string {
		p := call(admin, "POST", users, M{"account": id, "name": role, "role": role}, 201)["initial_password"].(string)
		if len(p) != 8 || !auth.Valid(p, false) {
			t.Fatal("bad password")
		}
		return sign(id, p)
	}
	lead := create("01", "lead")
	dev := create("02", "dev")
	call(admin, "PUT", "/admin/settings", M{"company_email_domain": "bad domain"}, 400)
	call(admin, "PUT", "/admin/settings", M{"company_email_domain": "example.org"}, 200)
	list := call(admin, "GET", users+"?q=02&role=dev", nil, 200)["users"].([]any)
	if len(list) != 1 || list[0].(M)["email"] != "02@example.org" || len(list[0].(M)) != 6 {
		t.Fatal("invalid listing")
	}
	for _, u := range []string{dev, lead} {
		call(u, "GET", users, nil, 403)
	}
	code := "/settings/passcode"
	call(dev, "GET", code, nil, 403)
	call(dev, "PUT", code, nil, 403)
	for _, p := range []string{"111111", "aaaaaa", "12AB!3", "Ab12345"} {
		call(lead, "PUT", code, M{"passcode": p}, 400)
	}
	pass := auth.Random(6)
	call(lead, "PUT", code, M{"passcode": pass}, 200)
	if call(lead, "GET", code, nil, 200)["passcode"] != pass {
		t.Fatal("passcode")
	}
	submit := M{"title": "review", "target_branch": "main", "files": []M{{"path": "src/a.go", "base_lines": []string{"old"}, "head_lines": []string{"new", "second"}}}}
	if call(dev, "POST", "/changes", submit, 403)["error"].(M)["code"] != "INVALID_PASSCODE" {
		t.Fatal("passcode gate")
	}
	submit["passcode"] = pass
	c := call(dev, "POST", "/changes", submit, 201)["change"].(M)
	if c["additions"] != float64(2) || c["deletions"] != float64(1) {
		t.Fatal("diff")
	}
	id := c["id"].(string)
	path := "/changes/" + id
	git := func(ref string) string {
		t.Helper()
		b, e := exec.Command("git", "--git-dir="+filepath.Join(root, "core-engine.git"), "show", ref+":src/a.go").Output()
		if e != nil {
			t.Fatal(e)
		}
		return strings.TrimSpace(string(b))
	}
	if git("refs/changes/"+id+"/v1") != "new\nsecond" {
		t.Fatal("v1")
	}
	for _, p := range []string{"/approve-merge", "/reject", "/direct-edit", "/comments/1/apply", "/comments/1/resolve"} {
		call(dev, "POST", path+p, nil, 403)
	}
	cm := call(dev, "POST", path+"/comments", M{"file_path": "src/a.go", "line": 1, "body": "fix", "suggestion": "fixed"}, 201)["comment"].(M)
	apply := path + "/comments/" + cm["id"].(string) + "/apply"
	call(lead, "POST", apply, nil, 200)
	call(lead, "POST", apply, nil, 409)
	if git("refs/changes/"+id+"/v2") != "fixed\nsecond" {
		t.Fatal("v2")
	}
	call(lead, "POST", path+"/reject", M{"reason": "needs work"}, 200)
	call(lead, "POST", path+"/approve-merge", nil, 409)
	if exec.Command("git", "--git-dir="+filepath.Join(root, "core-engine.git"), "cat-file", "-e", "main:src/a.go").Run() == nil {
		t.Fatal("premature merge")
	}
	edit := call(lead, "POST", path+"/direct-edit", M{"file_path": "src/a.go", "head_lines": []string{"final"}, "note": "ready"}, 200)["change"].(M)
	if edit["status"] != "pending" || git("refs/changes/"+id+"/v3") != "final" {
		t.Fatal("v3")
	}
	call(lead, "POST", path+"/approve-merge", nil, 200)
	call(lead, "POST", path+"/approve-merge", nil, 409)
	if git("main") != "final" || call(dev, "GET", path, nil, 200)["change"].(M)["status"] != "merged" {
		t.Fatal("merge")
	}
	if len(call(dev, "GET", "/changes?status=merged", nil, 200)["changes"].([]any)) != 1 {
		t.Fatal("filter")
	}
	a.limit = ratelimit.Bucket{}
	for i := 0; i < 10; i++ {
		call(dev, "POST", "/changes", nil, 403)
	}
	call(dev, "POST", "/changes", nil, 429)
	reset := call(admin, "POST", users+"/02/reset-password", nil, 200)
	if len(reset["temporary_password"].(string)) != 8 {
		t.Fatal("reset")
	}
	call(dev, "GET", "/auth/me", nil, 401)
	if len(box) != 9 || box[2].ChangeID != id || box[2].To[0] != "01@example.org" || box[2].CC[0] != "02@example.org" || box[7].CC[0] != "01@example.org" {
		t.Fatal("notifications", len(box))
	}
	call(admin, "PUT", users+"/02", M{"role": "lead", "name": "New"}, 200)
	call(admin, "DELETE", users+"/02", nil, 200)
	for i := 0; i < 10; i++ {
		call("", "POST", "/auth/login", nil, 400)
	}
	call("", "POST", "/auth/login", M{"account": "11"}, 429)
}
