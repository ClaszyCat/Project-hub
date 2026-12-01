package handler

import (
	"context"
	"crypto/rand"
	"errors"
	"math/big"
	"net/mail"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/crypto/bcrypt"

	"github.com/dipa/project-hub/api/internal/middleware"
)

// Kelola user oleh Admin. Tidak ada registrasi publik: akun hanya dibuat Admin dengan
// password sementara yang wajib diganti saat login pertama. User keluar dinonaktifkan,
// bukan dihapus, supaya namanya tetap tampil di MoM & keputusan lama.

// Role global: admin, pm, lalu role per divisi. Daftar sama dengan constraint users_role_check.
var validRoles = map[string]bool{
	"admin": true, "pm": true, "fed": true, "bd": true, "gd": true, "mg": true,
	"3d": true, "uiux": true, "hr": true, "sosmed": true, "bod": true,
}

// Tanpa huruf/angka yang mirip (0/O, 1/l/I) supaya mudah diketik ulang dari chat.
const tempAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"

// tempPassword: 12 karakter acak (crypto/rand), dikelompokkan 4-4-4 agar mudah dibaca.
func tempPassword() (string, error) {
	var b strings.Builder
	for i := 0; i < 12; i++ {
		if i > 0 && i%4 == 0 {
			b.WriteByte('-')
		}
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(tempAlphabet))))
		if err != nil {
			return "", err
		}
		b.WriteByte(tempAlphabet[n.Int64()])
	}
	return b.String(), nil
}

type adminUserInput struct {
	Name  *string `json:"name"`
	Email *string `json:"email"`
	Role  *string `json:"role"`
}

func (in *adminUserInput) normalize() error {
	bad := func(m string) error { return fiber.NewError(fiber.StatusBadRequest, m) }
	if in.Name != nil {
		n := strings.Join(strings.Fields(*in.Name), " ")
		if n == "" {
			return bad("Nama wajib diisi")
		}
		if len([]rune(n)) > 100 {
			return bad("Nama maksimal 100 karakter")
		}
		in.Name = &n
	}
	if in.Email != nil {
		e := strings.ToLower(strings.TrimSpace(*in.Email))
		a, err := mail.ParseAddress(e)
		if err != nil || a.Address != e || !strings.Contains(e[strings.LastIndex(e, "@")+1:], ".") || len(e) > 254 {
			return bad("Format email tidak valid")
		}
		in.Email = &e
	}
	if in.Role != nil && !validRoles[*in.Role] {
		return bad("Role tidak valid")
	}
	return nil
}

func emailTaken(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505"
}

func requireAdmin(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	return nil
}

// POST /admin/users  {name, email, role} -> {user, tempPassword}
func (h *Handler) AdminCreateUser(c *fiber.Ctx) error {
	if err := requireAdmin(c); err != nil {
		return err
	}
	var in adminUserInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	if in.Name == nil || in.Email == nil || in.Role == nil {
		return fiber.NewError(fiber.StatusBadRequest, "Nama, email, dan role wajib diisi")
	}
	if err := in.normalize(); err != nil {
		return err
	}
	pw, err := tempPassword()
	if err != nil {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(pw), 10)
	if err != nil {
		return err
	}
	var uid string
	err = h.db.QueryRow(c.UserContext(), `
		INSERT INTO users (name, email, password_hash, role, must_change_password)
		VALUES ($1, $2, $3, $4, true) RETURNING uid::text`,
		*in.Name, *in.Email, string(hash), *in.Role).Scan(&uid)
	if emailTaken(err) {
		return fiber.NewError(fiber.StatusConflict, "Email ini sudah terdaftar")
	}
	if err != nil {
		return err
	}
	u, err := h.queryAdminUser(c, uid)
	if err != nil {
		return err
	}
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"user": u, "tempPassword": pw})
}

// adminTarget: id integer, role, dan status user yang dikelola (404 kalau tidak ada).
func (h *Handler) adminTarget(ctx context.Context, uid string) (id int64, role string, disabled bool, err error) {
	if !isUUID(uid) {
		return 0, "", false, fiber.NewError(fiber.StatusNotFound, "User tidak ditemukan")
	}
	err = h.db.QueryRow(ctx, `SELECT id, role, disabled_at IS NOT NULL FROM users WHERE uid = $1`, uid).
		Scan(&id, &role, &disabled)
	if errors.Is(err, pgx.ErrNoRows) {
		err = fiber.NewError(fiber.StatusNotFound, "User tidak ditemukan")
	}
	return
}

// activeAdmins: jumlah Admin aktif (dikunci supaya dua perubahan bersamaan tidak menghabiskan Admin).
func activeAdmins(ctx context.Context, tx pgx.Tx) (int, error) {
	var n int
	err := tx.QueryRow(ctx, `
		SELECT count(*) FROM (SELECT id FROM users WHERE role = 'admin' AND disabled_at IS NULL FOR UPDATE) a`).Scan(&n)
	return n, err
}

// PATCH /admin/users/:id  {name?, email?, role?, active?}
func (h *Handler) AdminUpdateUser(c *fiber.Ctx) error {
	if err := requireAdmin(c); err != nil {
		return err
	}
	var in struct {
		adminUserInput
		Active *bool `json:"active"`
	}
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	if err := in.normalize(); err != nil {
		return err
	}
	ctx := c.UserContext()
	uid := c.Params("id")
	id, role, disabled, err := h.adminTarget(ctx, uid)
	if err != nil {
		return err
	}
	self := id == middleware.UserID(c)
	demote := in.Role != nil && role == "admin" && *in.Role != "admin"
	deactivate := in.Active != nil && !*in.Active && !disabled
	if self && deactivate {
		return fiber.NewError(fiber.StatusBadRequest, "Tidak bisa menonaktifkan akun sendiri")
	}
	if self && demote {
		return fiber.NewError(fiber.StatusBadRequest, "Tidak bisa menurunkan role akun sendiri")
	}

	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		if role == "admin" && !disabled && (demote || deactivate) {
			n, err := activeAdmins(ctx, tx)
			if err != nil {
				return err
			}
			if n <= 1 {
				return fiber.NewError(fiber.StatusBadRequest, "Harus ada minimal satu Admin aktif")
			}
		}
		_, err := tx.Exec(ctx, `
			UPDATE users SET
			  name        = COALESCE($2, name),
			  email       = COALESCE($3, email),
			  role        = COALESCE($4, role),
			  disabled_at = CASE WHEN $5::boolean IS NULL THEN disabled_at
			                     WHEN $5 THEN NULL
			                     ELSE COALESCE(disabled_at, now()) END,
			  updated_at  = now()
			WHERE id = $1`, id, in.Name, in.Email, in.Role, in.Active)
		return err
	})
	if emailTaken(err) {
		return fiber.NewError(fiber.StatusConflict, "Email ini sudah dipakai user lain")
	}
	if err != nil {
		return err
	}
	u, err := h.queryAdminUser(c, uid)
	if err != nil {
		return err
	}
	return c.JSON(fiber.Map{"user": u})
}

// POST /admin/users/:id/reset-password -> {tempPassword}. Sesi user itu langsung putus.
func (h *Handler) AdminResetPassword(c *fiber.Ctx) error {
	if err := requireAdmin(c); err != nil {
		return err
	}
	ctx := c.UserContext()
	id, _, _, err := h.adminTarget(ctx, c.Params("id"))
	if err != nil {
		return err
	}
	if id == middleware.UserID(c) {
		return fiber.NewError(fiber.StatusBadRequest, "Untuk akun sendiri, ganti password di Pengaturan Profil")
	}
	pw, err := tempPassword()
	if err != nil {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(pw), 10)
	if err != nil {
		return err
	}
	if _, err := h.db.Exec(ctx, `
		UPDATE users SET password_hash = $2, must_change_password = true, password_changed_at = now(),
		       session_version = session_version + 1, updated_at = now()
		WHERE id = $1`, id, string(hash)); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"tempPassword": pw})
}

// queryAdminUser: satu baris user dalam bentuk yang sama dengan GET /admin/users.
func (h *Handler) queryAdminUser(c *fiber.Ctx, uid string) (*AdminUser, error) {
	list, err := h.listAdminUsers(c.UserContext(), uid)
	if err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return nil, fiber.NewError(fiber.StatusNotFound, "User tidak ditemukan")
	}
	return &list[0], nil
}
