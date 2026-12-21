package ratelimit

import (
	"sync"
	"time"
)

type entry struct {
	last   time.Time
	tokens float64
}
type Bucket struct {
	mu      sync.Mutex
	entries map[string]entry
	next    time.Time
}

func (b *Bucket) Allow(key string) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	now := time.Now()
	if b.entries == nil {
		b.entries = make(map[string]entry)
	}
	if now.After(b.next) {
		for k, v := range b.entries {
			if now.Sub(v.last) > time.Minute {
				delete(b.entries, k)
			}
		}
		b.next = now.Add(time.Minute)
	}
	v, ok := b.entries[key]
	if !ok && len(b.entries) >= 50000 {
		return false
	}
	v.tokens = min(10, v.tokens+now.Sub(v.last).Seconds()/6)
	v.last = now
	allowed := v.tokens >= 1
	if allowed {
		v.tokens--
	}
	b.entries[key] = v
	return allowed
}
