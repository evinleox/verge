package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	_ "modernc.org/sqlite"
	"os"
	"path/filepath"
	"time"
	"verge/internal/auth"
	"verge/internal/config"
)

type User struct {
	Account     string `json:"account"`
	Name        string `json:"name"`
	Role        string `json:"role"`
	Email       string `json:"email"`
	Must        bool   `json:"must_change_password"`
	Created     string `json:"created_at,omitempty"`
	Hash, Epoch string `json:"-"`
}
type Comment struct {
	ID         string  `json:"id"`
	Line       int     `json:"line"`
	Author     string  `json:"author"`
	Role       string  `json:"role"`
	Time       string  `json:"time"`
	Body       string  `json:"body"`
	Suggestion *string `json:"suggestion,omitempty"`
	Resolved   bool    `json:"resolved"`
	Applied    bool    `json:"applied"`
}
type File struct {
	Path     string    `json:"path"`
	Base     []string  `json:"base_lines"`
	Head     []string  `json:"head_lines"`
	Comments []Comment `json:"comments"`
	Add      int       `json:"additions"`
	Del      int       `json:"deletions"`
}
type Event struct {
	Actor  string `json:"actor"`
	Action string `json:"action"`
	Time   string `json:"time"`
	Detail string `json:"detail"`
}
type Change struct {
	ID      string  `json:"id"`
	Author  string  `json:"author_id"`
	Name    string  `json:"author_name"`
	Title   string  `json:"title"`
	Branch  string  `json:"target_branch"`
	Status  string  `json:"status"`
	Version int     `json:"patchset"`
	CI      string  `json:"ci_label"`
	Updated string  `json:"updated_at"`
	Add     int     `json:"additions"`
	Del     int     `json:"deletions"`
	Files   []File  `json:"files,omitempty"`
	Events  []Event `json:"events,omitempty"`
}
type Code struct {
	Value   string `json:"passcode"`
	Updated string `json:"updated_at"`
}
type Ref struct{ Path, Old, New string }
type Repository interface {
	User(string) (User, error)
	Users() ([]User, error)
	Save(User) error
	Delete(string) error
	Settings() (config.Settings, error)
	Configure(config.Settings) error
	Code() (Code, error)
	SetCode(Code) error
	Changes(string) ([]Change, error)
	Change(string) (Change, error)
	Record(Change, Ref) error
	Pending() (Ref, error)
	Done() error
}
type Store struct{ *sql.DB }

func Now() string { return time.Now().UTC().Format(time.RFC3339Nano) }
func Open(c config.Config) (*Store, error) {
	if e := os.MkdirAll(filepath.Dir(c.Path), 0700); e != nil {
		return nil, e
	}
	d, e := sql.Open("sqlite", c.Path)
	if e != nil {
		return nil, e
	}
	d.SetMaxOpenConns(1)
	s := &Store{d}
	if e = s.init(c); e != nil {
		d.Close()
		return nil, e
	}
	return s, nil
}
func (s *Store) init(c config.Config) error {
	_, e := s.Exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,name TEXT NOT NULL,role TEXT CHECK(role IN ('admin','lead','dev')),must_change_password INTEGER,created TEXT,hash TEXT,epoch TEXT);
 CREATE TABLE IF NOT EXISTS org_settings(id INTEGER PRIMARY KEY,company_email_domain TEXT,host TEXT,port INTEGER,sender TEXT,username TEXT,password TEXT);
 CREATE TABLE IF NOT EXISTS codes(id INTEGER PRIMARY KEY,value TEXT,updated TEXT);
 CREATE TABLE IF NOT EXISTS changes(id TEXT PRIMARY KEY,status TEXT,updated TEXT,body BLOB);
 CREATE TABLE IF NOT EXISTS pending(id INTEGER PRIMARY KEY,path TEXT,old TEXT,new TEXT);`)
	if e != nil {
		return e
	}
	m := c.SMTP
	if _, e = s.Exec("INSERT OR IGNORE INTO org_settings VALUES(1,?,?,?,?,?,?)", m.Domain, m.Host, m.Port, m.From, m.User, m.Pass); e != nil {
		return e
	}
	if _, e = s.Exec("INSERT OR IGNORE INTO codes VALUES(1,?,?)", auth.Random(6), Now()); e != nil {
		return e
	}
	if _, e = s.User("admin"); !errors.Is(e, sql.ErrNoRows) {
		return e
	}
	p := c.Password
	if p == "" {
		p = auth.Random(12)
	}
	h, e := auth.Hash(p)
	if e != nil {
		return e
	}
	res, e := s.Exec("INSERT OR IGNORE INTO users VALUES('admin','Administrator','admin',1,?,?,?)", Now(), h, auth.Random(24))
	if e != nil {
		return e
	}
	n, e := res.RowsAffected()
	if n == 1 {
		fmt.Printf("=== VERGE FIRST BOOT | admin password (shown once): %s | Change immediately ===\n", p)
	}
	return e
}
func (s *Store) Settings() (m config.Settings, e error) {
	e = s.QueryRow("SELECT company_email_domain,host,port,sender,username,password FROM org_settings WHERE id=1").Scan(&m.Domain, &m.Host, &m.Port, &m.From, &m.User, &m.Pass)
	m.Configured = m.Host != ""
	return
}
func (s *Store) Configure(m config.Settings) error {
	_, e := s.Exec("UPDATE org_settings SET company_email_domain=?,host=?,port=?,sender=?,username=?,password=? WHERE id=1", m.Domain, m.Host, m.Port, m.From, m.User, m.Pass)
	return e
}
func (s *Store) Code() (v Code, e error) {
	e = s.QueryRow("SELECT value,updated FROM codes WHERE id=1").Scan(&v.Value, &v.Updated)
	return
}
func (s *Store) SetCode(v Code) error {
	_, e := s.Exec("UPDATE codes SET value=?,updated=? WHERE id=1", v.Value, v.Updated)
	return e
}

const users = "SELECT account,name,role,must_change_password,created,hash,epoch,account||'@'||company_email_domain FROM users CROSS JOIN org_settings "

func scan(r interface{ Scan(...any) error }) (u User, e error) {
	e = r.Scan(&u.Account, &u.Name, &u.Role, &u.Must, &u.Created, &u.Hash, &u.Epoch, &u.Email)
	return
}
func (s *Store) User(id string) (User, error) { return scan(s.QueryRow(users+"WHERE account=?", id)) }
func (s *Store) Users() ([]User, error) {
	r, e := s.Query(users + "WHERE role!='admin' ORDER BY account")
	if e != nil {
		return nil, e
	}
	defer r.Close()
	out := []User{}
	for r.Next() {
		u, e := scan(r)
		if e != nil {
			return nil, e
		}
		out = append(out, u)
	}
	return out, r.Err()
}
func (s *Store) Save(u User) error {
	_, e := s.Exec("INSERT INTO users VALUES(?,?,?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET name=excluded.name,role=excluded.role,must_change_password=excluded.must_change_password,hash=excluded.hash,epoch=excluded.epoch", u.Account, u.Name, u.Role, u.Must, u.Created, u.Hash, u.Epoch)
	return e
}
func (s *Store) Delete(id string) error {
	_, e := s.Exec("DELETE FROM users WHERE account=? AND role!='admin'", id)
	return e
}
func (s *Store) Change(id string) (c Change, e error) {
	var b []byte
	if e = s.QueryRow("SELECT body FROM changes WHERE id=?", id).Scan(&b); e == nil {
		e = json.Unmarshal(b, &c)
	}
	return
}
func (s *Store) Changes(status string) ([]Change, error) {
	r, e := s.Query("SELECT body FROM changes WHERE ?='' OR status=? ORDER BY updated DESC", status, status)
	if e != nil {
		return nil, e
	}
	defer r.Close()
	out := []Change{}
	for r.Next() {
		var b []byte
		var c Change
		if e = r.Scan(&b); e != nil {
			return nil, e
		}
		if e = json.Unmarshal(b, &c); e != nil {
			return nil, e
		}
		c.Files = nil
		c.Events = nil
		out = append(out, c)
	}
	return out, r.Err()
}

// Commit the intended ref alongside review state so a crash before update-ref is recoverable.
func (s *Store) Record(c Change, v Ref) error {
	b, e := json.Marshal(c)
	if e != nil {
		return e
	}
	t, e := s.Begin()
	if e != nil {
		return e
	}
	defer t.Rollback()
	if _, e = t.Exec("INSERT OR REPLACE INTO changes VALUES(?,?,?,?)", c.ID, c.Status, c.Updated, b); e != nil {
		return e
	}
	if v.Path != "" {
		if _, e = t.Exec("INSERT INTO pending VALUES(1,?,?,?)", v.Path, v.Old, v.New); e != nil {
			return e
		}
	}
	return t.Commit()
}
func (s *Store) Pending() (v Ref, e error) {
	e = s.QueryRow("SELECT path,old,new FROM pending WHERE id=1").Scan(&v.Path, &v.Old, &v.New)
	if errors.Is(e, sql.ErrNoRows) {
		e = nil
	}
	return
}
func (s *Store) Done() error { _, e := s.Exec("DELETE FROM pending"); return e }
