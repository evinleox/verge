package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	"verge/internal/config"
	"verge/internal/db"
	"verge/internal/gitengine"
	"verge/internal/handlers"
	"verge/internal/mailer"
)

func main() {
	if e := run(); e != nil {
		log.Fatal(e)
	}
}
func run() error {
	c := config.Load()
	g, e := gitengine.Open(c.Root)
	if e != nil {
		return e
	}
	d, e := db.Open(c)
	if e != nil {
		return e
	}
	defer d.Close()
	q := mailer.New(c.Delivery)
	defer q.Close()
	api, e := handlers.New(c, d, g, q)
	if e != nil {
		return e
	}
	srv := http.Server{Addr: ":" + c.Port, Handler: api, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 120 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32768}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	done := make(chan error, 1)
	go func() { done <- srv.ListenAndServe() }()
	select {
	case e := <-done:
		if errors.Is(e, http.ErrServerClosed) {
			return nil
		}
		return e
	case <-ctx.Done():
		return srv.Shutdown(context.Background())
	}
}
