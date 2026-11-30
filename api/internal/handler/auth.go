package handler

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"

	"github.com/dipa/project-hub/api/internal/middleware"
)

type User struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Email     string  `json:"email"`
	Role      string  `json:"role"`
	Initials  string  `json:"initials"`
	AvatarURL *string `json:"avatarUrl,omitempty"`
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

const sessionDuration = 7 * 24 * time.Hour

func (h *Handler) Login(c *fiber.Ctx) error {
	var req loginRequest
	if err := c.BodyParser(&req); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}

	var u User
	var userID int64
	var hash string
	var avatarAt *time.Time
	err := h.db.QueryRow(c.UserContext(),
		`SELECT id, uid::text, name, email, role, password_hash, CASE WHEN avatar IS NULL THEN NULL ELSE updated_at END
		 FROM users WHERE lower(email) = lower($1)`,
		strings.TrimSpace(req.Email),
	).Scan(&userID, &u.ID, &u.Name, &u.Email, &u.Role, &hash, &avatarAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return fiber.NewError(fiber.StatusUnauthorized, "Email atau password salah")
	}
	if err != nil {
		return err
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)) != nil {
		return fiber.NewError(fiber.StatusUnauthorized, "Email atau password salah")
	}
	u.fill(avatarAt)

	now := time.Now()
	exp := now.Add(sessionDuration)
	claims := middleware.Claims{
		UserID: userID,
		Role:   u.Role,
		RegisteredClaims: jwt.RegisteredClaims{
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(exp),
		},
	}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(h.cfg.JWTSecret))
	if err != nil {
		return err
	}

	c.Cookie(&fiber.Cookie{
		Name:     middleware.CookieName,
		Value:    token,
		Path:     "/",
		Expires:  exp,
		HTTPOnly: true,
		Secure:   h.cfg.CookieSecure,
		SameSite: "Lax",
	})
	return c.JSON(u)
}

func (h *Handler) Logout(c *fiber.Ctx) error {
	c.Cookie(&fiber.Cookie{
		Name:     middleware.CookieName,
		Value:    "",
		Path:     "/",
		Expires:  time.Unix(0, 0),
		HTTPOnly: true,
		Secure:   h.cfg.CookieSecure,
		SameSite: "Lax",
	})
	return c.SendStatus(fiber.StatusNoContent)
}

func (h *Handler) Me(c *fiber.Ctx) error {
	var u User
	var avatarAt *time.Time
	err := h.db.QueryRow(c.UserContext(),
		`SELECT uid::text, name, email, role, CASE WHEN avatar IS NULL THEN NULL ELSE updated_at END
		 FROM users WHERE id = $1`, middleware.UserID(c),
	).Scan(&u.ID, &u.Name, &u.Email, &u.Role, &avatarAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return fiber.NewError(fiber.StatusUnauthorized, "Akun tidak ditemukan")
	}
	if err != nil {
		return err
	}
	u.fill(avatarAt)
	return c.JSON(u)
}

// fill melengkapi inisial & URL foto. Dipakai login dan /auth/me supaya bentuk responsnya sama
// (frontend menyimpan respons login sebagai data "me").
func (u *User) fill(avatarAt *time.Time) {
	u.Initials = initials(u.Name)
	if avatarAt != nil {
		url := fmt.Sprintf("/api/v1/users/%s/avatar?v=%d", u.ID, avatarAt.Unix())
		u.AvatarURL = &url
	}
}
