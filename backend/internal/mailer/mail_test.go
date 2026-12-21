package mailer

import (
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net"
	"net/mail"
	"net/textproto"
	"strings"
	"testing"
	"time"
	"verge/internal/config"
)

func TestSMTP(t *testing.T) {
	for _, recipient := range []string{"", "capture@example.org"} {
		t.Run("route_"+recipient, func(t *testing.T) {
			l, e := net.Listen("tcp", "127.0.0.1:0")
			if e != nil {
				t.Fatal(e)
			}
			defer l.Close()
			done := make(chan error, 1)
			go func() {
				done <- func() error {
					c, e := l.Accept()
					if e != nil {
						return e
					}
					defer c.Close()
					c.SetDeadline(time.Now().Add(5 * time.Second))
					p := textproto.NewConn(c)
					p.PrintfLine("220 localhost")
					cmds := []string{"EHLO ", "MAIL FROM:<no-reply@company.com>"}
					if recipient == "" {
						cmds = append(cmds, "RCPT TO:<1@company.com>", "RCPT TO:<2@company.com>")
					} else {
						cmds = append(cmds, "RCPT TO:<"+recipient+">")
					}
					for _, want := range append(cmds, "DATA") {
						s, e := p.ReadLine()
						if e != nil || !strings.HasPrefix(s, want) {
							return fmt.Errorf("expected %s, got %s", want, s)
						}
						if want == "DATA" {
							p.PrintfLine("354 continue")
						} else {
							p.PrintfLine("250 OK")
						}
					}
					b, e := p.ReadDotBytes()
					if e != nil {
						return e
					}
					p.PrintfLine("250 OK")
					p.ReadLine()
					p.PrintfLine("221 bye")
					msg, e := mail.ReadMessage(strings.NewReader(string(b)))
					if e != nil {
						return e
					}
					if recipient != "" {
						if msg.Header.Get("To") != recipient || msg.Header.Get("Cc") != "" || msg.Header.Get("Subject") != "[TEST -> 1@company.com] [VERGE] Review" {
							return fmt.Errorf("test headers")
						}
					} else if msg.Header.Get("Cc") != "2@company.com" || msg.Header.Get("Subject") != "[VERGE] Review" {
						return fmt.Errorf("production headers")
					}
					kind, params, e := mime.ParseMediaType(msg.Header.Get("Content-Type"))
					if e != nil || kind != "multipart/alternative" {
						return fmt.Errorf("invalid MIME")
					}
					r := multipart.NewReader(msg.Body, params["boundary"])
					for _, format := range []string{"text/plain", "text/html"} {
						part, e := r.NextPart()
						if e != nil {
							return e
						}
						body, e := io.ReadAll(part)
						if e != nil {
							return e
						}
						s := string(body)
						if !strings.HasPrefix(part.Header.Get("Content-Type"), format) || !strings.Contains(s, "https://review.example.org/verge/changes/123") {
							return fmt.Errorf("missing link in %s", format)
						}
						if format == "text/html" && (!strings.Contains(s, "&lt;example&gt;") || !strings.Contains(s, "<a href=")) {
							return fmt.Errorf("unsafe or missing markup")
						}
						if recipient != "" && (!strings.Contains(s, "1@company.com") || !strings.Contains(s, "2@company.com")) {
							return fmt.Errorf("missing original recipients")
						}
					}
					return nil
				}()
			}()
			m := Message{Config: config.Settings{Host: "127.0.0.1", Port: l.Addr().(*net.TCPAddr).Port, From: "no-reply@company.com"}, To: []string{"1@company.com"}, CC: []string{"2@company.com"}, Subject: "Review", Detail: "<example>", ChangeID: "123"}
			q := New(config.Delivery{PublicURL: "https://review.example.org/verge", TestRecipient: recipient})
			q.Send(m)
			q.Close()
			if e = <-done; e != nil {
				t.Fatal(e)
			}
		})
	}
}
