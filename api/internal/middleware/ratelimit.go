package middleware

import (
	"sync"
	"time"

	"github.com/gofiber/fiber/v2"
)

// RateLimit: maks n request per jendela waktu per IP (c.IP() mengikuti ProxyHeader kalau diset).
// Disimpan di memori; cukup untuk satu server. Dipakai di login supaya password tidak bisa ditebak beruntun.
func RateLimit(n int, window time.Duration, msg string) fiber.Handler {
	type bucket struct {
		start time.Time
		count int
	}
	var mu sync.Mutex
	hits := map[string]*bucket{}
	lastSweep := time.Now()
	return func(c *fiber.Ctx) error {
		now := time.Now()
		ip := c.IP()
		mu.Lock()
		// Bersihkan entri kedaluwarsa sesekali supaya map tidak membesar terus.
		if now.Sub(lastSweep) > window {
			for k, b := range hits {
				if now.Sub(b.start) > window {
					delete(hits, k)
				}
			}
			lastSweep = now
		}
		b := hits[ip]
		if b == nil || now.Sub(b.start) > window {
			b = &bucket{start: now}
			hits[ip] = b
		}
		b.count++
		over := b.count > n
		mu.Unlock()
		if over {
			return fiber.NewError(fiber.StatusTooManyRequests, msg)
		}
		return c.Next()
	}
}
