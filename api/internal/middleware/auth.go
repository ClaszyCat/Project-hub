package middleware

import (
	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
)

const CookieName = "ph_session"

// Claims disimpan di JWT (cookie httpOnly).
type Claims struct {
	UserID int64  `json:"uid"`
	Role   string `json:"role"` // admin | pm | staf (role global)
	jwt.RegisteredClaims
}

// Auth memastikan request punya sesi yang valid.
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
		c.Locals("uid", claims.UserID)
		c.Locals("role", claims.Role)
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
