package config

import (
	"crypto/rand"
	"encoding/hex"
	"log"
	"net/mail"
	"net/url"
	"os"
	"strconv"
	"strings"
)

type Settings struct {
	Domain     string `json:"company_email_domain"`
	Host       string `json:"smtp_host"`
	Port       int    `json:"smtp_port"`
	From       string `json:"smtp_from"`
	User, Pass string `json:"-"`
	Configured bool   `json:"smtp_configured"`
}
type Delivery struct {
	TestRecipient, PublicURL string
	TLS                      bool
}
type Config struct {
	Delivery                           Delivery
	Port, Path, Root, Secret, Password string
	Origins                            []string
	SMTP                               Settings
}

func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
func Load() Config {
	key := os.Getenv("JWT_SECRET")
	if key == "" || key == "change-me-in-production-verge-secret" {
		var b [32]byte
		if _, err := rand.Read(b[:]); err != nil {
			panic(err)
		}
		key = hex.EncodeToString(b[:])
		log.Print("Using ephemeral JWT key. Set JWT_SECRET to preserve sessions across restarts.")
	} else if len(key) < 32 {
		log.Fatal("JWT_SECRET requires 32 or more bytes")
	}
	port, e := strconv.Atoi(env("SMTP_PORT", "1025"))
	if e != nil || port < 1 || port > 65535 {
		log.Fatal("invalid SMTP_PORT")
	}
	target := strings.TrimSpace(os.Getenv("SMTP_TEST_RECIPIENT"))
	if target != "" {
		addr, err := mail.ParseAddress(target)
		if err != nil || addr.Address != target || strings.ContainsAny(target, "\r\n") {
			log.Fatal("invalid SMTP_TEST_RECIPIENT")
		}
	}
	public := strings.TrimRight(env("PUBLIC_URL", "http://localhost:3000"), "/")
	u, err := url.Parse(public)
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Scheme != "https" && u.Scheme != "http") {
		log.Fatal("invalid PUBLIC_URL")
	}
	secure, err := strconv.ParseBool(env("SMTP_TLS", "false"))
	if err != nil {
		log.Fatal("invalid SMTP_TLS")
	}
	c := Config{
		Delivery: Delivery{TestRecipient: target, PublicURL: public, TLS: secure},
		Port:     env("PORT", "8080"), Path: env("DB_PATH", "/data/verge.db"), Root: env("GIT_REPO_ROOT", "/data/repos"),
		Secret: key, Password: os.Getenv("ADMIN_INITIAL_PASSWORD"),
		Origins: strings.Split(env("CORS_ORIGINS", "http://localhost:3000,http://localhost:5173"), ","),
		SMTP: Settings{Domain: "company.com", Host: env("SMTP_HOST", "mailpit"), Port: port,
			From: env("SMTP_FROM", "no-reply@company.com"), User: os.Getenv("SMTP_USER"), Pass: os.Getenv("SMTP_PASS"), Configured: true},
	}
	for _, k := range []string{"JWT_SECRET", "ADMIN_INITIAL_PASSWORD", "SMTP_PASS"} {
		os.Unsetenv(k)
	}
	return c
}
