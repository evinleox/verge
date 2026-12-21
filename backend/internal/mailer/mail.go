package mailer

import (
	"bytes"
	"crypto/tls"
	"fmt"
	"html"
	"log"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"strconv"
	"strings"
	"sync"
	"time"
	"verge/internal/config"
)

type Message struct {
	Delivery        config.Delivery
	ChangeID        string
	Config          config.Settings
	To, CC          []string
	Subject, Detail string
}
type Sender interface{ Send(Message) }
type Queue struct {
	delivery config.Delivery
	jobs     chan Message
	wg       sync.WaitGroup
}

func New(d config.Delivery) *Queue {
	q := &Queue{delivery: d, jobs: make(chan Message, 128)}
	q.wg.Add(1)
	go func() {
		defer q.wg.Done()
		for m := range q.jobs {
			for attempt := 1; attempt <= 3; attempt++ {
				if Deliver(m) == nil {
					break
				}
				log.Printf("SMTP delivery failed (attempt %d)", attempt)
				if attempt < 3 {
					time.Sleep(time.Second)
				}
			}
		}
	}()
	return q
}
func (q *Queue) Send(m Message) { m.Delivery = q.delivery; q.jobs <- m }
func (q *Queue) Close()         { close(q.jobs); q.wg.Wait() }
func (m Message) Body() ([]byte, error) {
	var b bytes.Buffer
	prefix := ""
	to := strings.Join(m.To, ", ")
	if target := m.Delivery.TestRecipient; target != "" {
		prefix = "[TEST -> " + to + "] "
		m.Detail += "\n\nIntended recipient: " + to
		if len(m.CC) > 0 {
			m.Detail += "\nIntended CC: " + strings.Join(m.CC, ", ")
		}
		m.To = []string{target}
		m.CC = nil
	}
	w := multipart.NewWriter(&b)
	fmt.Fprintf(&b, "From: VERGE <%s>\r\nTo: %s\r\n", m.Config.From, strings.Join(m.To, ", "))
	if len(m.CC) > 0 {
		fmt.Fprintf(&b, "Cc: %s\r\n", strings.Join(m.CC, ", "))
	}
	fmt.Fprintf(&b, "Date: %s\r\nSubject: %s[VERGE] %s\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=%q\r\n\r\n", time.Now().Format(time.RFC1123Z), prefix, m.Subject, w.Boundary())
	plain := "Dear colleague,\n\n" + m.Subject + "\n" + m.Detail + "\n\nPlease sign in to VERGE to review the details. If this activity is unexpected, please contact your administrator.\n\nKind regards,\nVERGE Code Review"
	link := m.Delivery.PublicURL
	label := "Open VERGE"
	if m.ChangeID != "" {
		link += "/changes/" + m.ChangeID
		label = "Review change"
	}
	rich := "<html><body><p>" + strings.ReplaceAll(html.EscapeString(plain), "\n", "<br>") + "</p><p><a href=\"" + html.EscapeString(link) + "\">" + label + "</a></p></body></html>"
	plain += "\n\n" + label + ": " + link
	for i, body := range []string{plain, rich} {
		p, e := w.CreatePart(textproto.MIMEHeader{"Content-Type": {[]string{"text/plain", "text/html"}[i] + "; charset=UTF-8"}, "Content-Transfer-Encoding": {"quoted-printable"}})
		if e != nil {
			return nil, e
		}
		enc := quotedprintable.NewWriter(p)
		if _, e = enc.Write([]byte(body)); e != nil {
			return nil, e
		}
		if e = enc.Close(); e != nil {
			return nil, e
		}
	}
	if e := w.Close(); e != nil {
		return nil, e
	}
	return b.Bytes(), nil
}
func Deliver(m Message) error {
	c := m.Config
	dest := net.JoinHostPort(c.Host, strconv.Itoa(c.Port))
	conn, e := net.DialTimeout("tcp", dest, 5*time.Second)
	if e != nil {
		return e
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(12 * time.Second))
	implicit := m.Delivery.TLS && c.Port == 465
	if implicit {
		conn = tls.Client(conn, &tls.Config{ServerName: c.Host, MinVersion: tls.VersionTLS12})
	}
	client, e := smtp.NewClient(conn, c.Host)
	if e != nil {
		return e
	}
	defer client.Close()
	if !implicit && m.Delivery.TLS {
		if e = client.StartTLS(&tls.Config{ServerName: c.Host, MinVersion: tls.VersionTLS12}); e != nil {
			return e
		}
	}
	if c.User != "" {
		if e = client.Auth(smtp.PlainAuth("", c.User, c.Pass, c.Host)); e != nil {
			return e
		}
	}
	from, e := mail.ParseAddress(c.From)
	if e != nil {
		return e
	}
	if e = client.Mail(from.Address); e != nil {
		return e
	}
	recipients := append(append([]string{}, m.To...), m.CC...)
	if target := m.Delivery.TestRecipient; target != "" {
		recipients = []string{target}
	}
	for _, addr := range recipients {
		if e = client.Rcpt(addr); e != nil {
			return e
		}
	}
	body, e := m.Body()
	if e != nil {
		return e
	}
	w, e := client.Data()
	if e != nil {
		return e
	}
	if _, e = w.Write(body); e != nil {
		return e
	}
	if e = w.Close(); e != nil {
		return e
	}
	client.Quit()
	return nil
}
