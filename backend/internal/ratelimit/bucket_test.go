package ratelimit

import (
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestConcurrent(t *testing.T) {
	var b Bucket
	var n atomic.Int32
	var w sync.WaitGroup
	for i := 0; i < 100; i++ {
		w.Add(1)
		go func() {
			defer w.Done()
			if b.Allow("x") {
				n.Add(1)
			}
		}()
	}
	w.Wait()
	if n.Load() != 10 || !b.Allow("y") {
		t.Fatal(n.Load())
	}
	b.entries["x"] = entry{last: time.Now().Add(-7 * time.Second)}
	if !b.Allow("x") || b.Allow("x") {
		t.Fatal("refill")
	}
}
