package auth

import (
	"crypto/rand"
	"errors"
	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
	"math/big"
	"strings"
	"time"
	"unicode/utf8"
)

func Valid(s string, code bool) bool {
	if code && len(s) != 6 || !code && (utf8.RuneCountInString(s) < 8 || len(s) > 72) {
		return false
	}
	var letter, digit bool
	for _, r := range s {
		switch {
		case r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z':
			letter = true
		case r >= '0' && r <= '9':
			digit = true
		default:
			if code {
				return false
			}
		}
	}
	return letter && digit
}
func Random(n int) string {
	const set = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	b := make([]byte, n)
	for {
		for i := range b {
			x, e := rand.Int(rand.Reader, big.NewInt(int64(len(set))))
			if e != nil {
				panic(e)
			}
			b[i] = set[x.Int64()]
		}
		if Valid(string(b), n == 6) {
			return string(b)
		}
	}
}
func Hash(s string) (string, error) {
	b, e := bcrypt.GenerateFromPassword([]byte(s), bcrypt.DefaultCost)
	return string(b), e
}
func Match(h, s string) bool {
	return len(s) <= 72 && bcrypt.CompareHashAndPassword([]byte(h), []byte(s)) == nil
}

type Key string

func (k Key) Issue(account, epoch string) (string, error) {
	return jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.RegisteredClaims{Subject: account, ID: epoch, ExpiresAt: jwt.NewNumericDate(time.Now().Add(8 * time.Hour))}).SignedString([]byte(k))
}
func (k Key) Parse(header string) (string, string, error) {
	raw, ok := strings.CutPrefix(header, "Bearer ")
	if !ok {
		return "", "", errors.New("missing bearer")
	}
	var c jwt.RegisteredClaims
	_, e := jwt.ParseWithClaims(raw, &c, func(*jwt.Token) (any, error) { return []byte(k), nil }, jwt.WithValidMethods([]string{"HS256"}), jwt.WithExpirationRequired())
	return c.Subject, c.ID, e
}
func Allowed(role, path, method string) bool {
	if strings.HasPrefix(path, "/auth/") {
		return true
	}
	if role == "admin" {
		return strings.HasPrefix(path, "/admin/")
	}
	if strings.HasPrefix(path, "/admin/") {
		return false
	}
	if role == "lead" {
		return true
	}
	return role == "dev" && strings.HasPrefix(path, "/changes") && (method == "GET" || method == "POST" && (path == "/changes" || strings.HasSuffix(path, "/comments")))
}
