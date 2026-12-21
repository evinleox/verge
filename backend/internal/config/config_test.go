package config

import (
	"strings"
	"testing"
)

func TestDelivery(t *testing.T) {
	for _, k := range []string{"ADMIN_INITIAL_PASSWORD", "SMTP_PASS", "SMTP_PORT", "SMTP_HOST", "SMTP_USER"} {
		t.Setenv(k, "")
	}
	t.Setenv("JWT_SECRET", strings.Repeat("x", 32))
	t.Setenv("SMTP_TLS", "true")
	t.Setenv("SMTP_TEST_RECIPIENT", "test@example.org")
	t.Setenv("PUBLIC_URL", "https://review.example.org/app/")
	c := Load()
	if !c.Delivery.TLS || c.Delivery.TestRecipient != "test@example.org" || c.Delivery.PublicURL != "https://review.example.org/app" || c.SMTP.Host != "mailpit" || c.SMTP.Port != 1025 {
		t.Fatal("environment mapping")
	}
}
