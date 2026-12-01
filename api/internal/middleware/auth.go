package middleware

import (
	"context"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
)

const CookieName = "ph_session"

// Claims disimpan di JWT (cookie httpOnly).
type Claims struct {
	UserID int64  `json:"uid"`
	Role   string `json:"role"` // admin | pm | staf (role global)
	// SessionVersion harus sama dengan users.session_version (naik saat password diganti/di-reset).
	SessionVersion int `json:"sv"`
	jwt.RegisteredClaims
}

// SessionUser: status terbaru user dari database, dicek di setiap request.
type SessionUser struct {
	Role           string
	Disabled       bool
	SessionVersion int
}

// LookupUser mengambil status user (diisi oleh package handler saat start).
// Kalau nil, hanya JWT yang dicek.
var LookupUser func(ctx context.Context, uid int64) (SessionUser, bool, error)

// Auth memastikan request punya sesi yang valid, user masih aktif, dan sesi dibuat
// versinya sama dengan versi sesi terakhir (password belum diganti/di-reset sejak login). Role diambil dari database, bukan JWT,
// supaya perubahan role oleh Admin langsung berlaku.
func Auth(secret string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		token := c.Cookies(CookieName)
		if token == "" {
			return fiber.NewError(fiber.StatusUnauthorized, "Silakan login terlebih dahulu")
		}
		claims := &Claims{}
		_, err := jwt.ParseWithClaims(token, claims, func(t *jwt.Token) (any, error) {
			return []byte(secret), nil
		}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}))
		if err != nil {
			return fiber.NewError(fiber.StatusUnauthorized, "Sesi tidak valid, silakan login ulang")
		}
		role := claims.Role
		if LookupUser != nil {
			u, ok, err := LookupUser(c.UserContext(), claims.UserID)
			if err != nil {
				return err
			}
			if !ok || u.Disabled {
				return fiber.NewError(fiber.StatusUnauthorized, "Akun tidak aktif. Hubungi Admin.")
			}
			if claims.SessionVersion != u.SessionVersion {
				return fiber.NewError(fiber.StatusUnauthorized, "Password sudah diganti, silakan login ulang")
			}
			role = u.Role
		}
		c.Locals("uid", claims.UserID)
		c.Locals("role", role)
		return c.Next()
	}
}

func UserID(c *fiber.Ctx) int64 {
	v, _ := c.Locals("uid").(int64)
	return v
}

func Role(c *fiber.Ctx) string {
	v, _ := c.Locals("role").(string)
	return v
}

func IsAdmin(c *fiber.Ctx) bool { return Role(c) == "admin" }

// SeesAllProjects: Admin, PM, dan BOD bisa membaca semua proyek tanpa jadi anggota.
// Role divisi lain (FED, UI/UX, GD, ...) hanya melihat proyek tempat dia di-assign.
func SeesAllProjects(c *fiber.Ctx) bool {
	switch Role(c) {
	case "admin", "pm", "bod":
		return true
	}
	return false
}
