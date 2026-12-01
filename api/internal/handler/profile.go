package handler

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"

	"github.com/dipa/project-hub/api/internal/middleware"
)

const maxAvatarBytes = 250 * 1024

// Divisi yang bisa dipilih Admin. Ubah di sini kalau struktur kantor berubah.
var divisions = []string{"PM", "UI/UX Design", "Frontend", "Backend", "Mobile", "QA", "Business"}

var roleTitle = map[string]string{
	"admin": "Administrator", "pm": "Project Manager", "fed": "Front End Developer", "bd": "Business Development",
	"gd": "Graphic Designer", "mg": "Motion Graphic", "3d": "3D Artist", "uiux": "UI/UX Designer",
	"hr": "Human Resources", "sosmed": "Social Media", "bod": "Board of Directors",
}

type Profile struct {
	ID         string  `json:"id"`
	UID        string  `json:"uid"`
	Name       string  `json:"name"`
	Email      string  `json:"email"`
	Role       string  `json:"role"`
	RoleTitle  string  `json:"roleTitle"`
	Initials   string  `json:"initials"`
	BirthDate  *string `json:"birthDate"` // YYYY-MM-DD
	EmployeeID *string `json:"employeeId"`
	Grade      *string `json:"grade"`
	Division   *string `json:"division"`
	AvatarURL  *string `json:"avatarUrl"`
	// Pilihan divisi untuk dropdown (Admin).
	Divisions []string `json:"divisions"`
}

func (h *Handler) loadProfile(c *fiber.Ctx, userID int64) (*Profile, error) {
	p := &Profile{Divisions: divisions}
	var avatarAt *time.Time
	err := h.db.QueryRow(c.UserContext(), `
		SELECT uid::text, uid::text, name, email, role, to_char(birth_date, 'YYYY-MM-DD'),
		       employee_id, grade, division, CASE WHEN avatar IS NULL THEN NULL ELSE updated_at END
		FROM users WHERE id = $1`, userID,
	).Scan(&p.ID, &p.UID, &p.Name, &p.Email, &p.Role, &p.BirthDate, &p.EmployeeID, &p.Grade, &p.Division, &avatarAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fiber.NewError(fiber.StatusNotFound, "User tidak ditemukan")
	}
	if err != nil {
		return nil, err
	}
	p.Initials = initials(p.Name)
	p.RoleTitle = roleTitle[p.Role]
	if avatarAt != nil {
		// ?v= supaya browser memuat ulang setelah foto diganti.
		u := fmt.Sprintf("/api/v1/users/%s/avatar?v=%d", p.ID, avatarAt.Unix())
		p.AvatarURL = &u
	}
	return p, nil
}

// GET /me/profile
func (h *Handler) GetMyProfile(c *fiber.Ctx) error {
	p, err := h.loadProfile(c, middleware.UserID(c))
	if err != nil {
		return err
	}
	return c.JSON(p)
}

type profileInput struct {
	Name      *string `json:"name"`
	BirthDate *string `json:"birthDate"` // "" = hapus
	// Hanya Admin. User biasa yang mengirim field ini ditolak 403, bukan diabaikan diam-diam.
	EmployeeID *string `json:"employeeId"`
	Grade      *string `json:"grade"`
	Division   *string `json:"division"`
}

// PATCH /me/profile — user mengubah nama & tanggal lahir sendiri.
// Admin juga bisa mengubah ID Pegawai, Grade, Divisi miliknya sendiri lewat sini.
func (h *Handler) UpdateMyProfile(c *fiber.Ctx) error {
	return h.updateProfile(c, middleware.UserID(c))
}

// PATCH /admin/users/:id/profile — Admin mengubah profil user lain.
func (h *Handler) AdminUpdateProfile(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	id, err := h.paramID(c, "id", entUser)
	if err != nil {
		return err
	}
	return h.updateProfile(c, id)
}

func (h *Handler) updateProfile(c *fiber.Ctx, userID int64) error {
	var in profileInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	admin := middleware.IsAdmin(c)
	if !admin && (in.EmployeeID != nil || in.Grade != nil || in.Division != nil) {
		return fiber.NewError(fiber.StatusForbidden, "ID Pegawai, Grade, dan Divisi hanya dapat diubah oleh admin")
	}

	if in.Name != nil {
		*in.Name = strings.TrimSpace(*in.Name)
		if *in.Name == "" {
			return fiber.NewError(fiber.StatusBadRequest, "Nama lengkap wajib diisi")
		}
		if len([]rune(*in.Name)) > 100 {
			return fiber.NewError(fiber.StatusBadRequest, "Nama lengkap maksimal 100 karakter")
		}
	}
	// Tanggal lahir: "" = hapus, nil = tidak diubah.
	setBirth, clearBirth := false, false
	if in.BirthDate != nil {
		if *in.BirthDate == "" {
			clearBirth = true
		} else {
			d, err := time.Parse("2006-01-02", *in.BirthDate)
			if err != nil || d.After(time.Now()) || d.Year() < 1900 {
				return fiber.NewError(fiber.StatusBadRequest, "Tanggal lahir tidak valid")
			}
			setBirth = true
		}
	}
	trimOrNil := func(p *string) *string {
		if p == nil {
			return nil
		}
		v := strings.TrimSpace(*p)
		return &v
	}
	in.EmployeeID, in.Grade, in.Division = trimOrNil(in.EmployeeID), trimOrNil(in.Grade), trimOrNil(in.Division)
	if in.Division != nil && *in.Division != "" && !contains(divisions, *in.Division) {
		return fiber.NewError(fiber.StatusBadRequest, "Divisi tidak dikenal")
	}

	// $5 harus NULL (bukan "") kalau tidak dipakai: Postgres tetap mem-parse ""::date dan error.
	var birth *string
	if setBirth {
		birth = in.BirthDate
	}
	// Untuk kolom admin: nil = tidak diubah, "" = kosongkan.
	_, err := h.db.Exec(c.UserContext(), `
		UPDATE users SET
		  name        = COALESCE($2, name),
		  birth_date  = CASE WHEN $4 THEN NULL WHEN $3 THEN $5::date ELSE birth_date END,
		  employee_id = CASE WHEN $6::text IS NULL THEN employee_id ELSE NULLIF($6, '') END,
		  grade       = CASE WHEN $7::text IS NULL THEN grade ELSE NULLIF($7, '') END,
		  division    = CASE WHEN $8::text IS NULL THEN division ELSE NULLIF($8, '') END,
		  updated_at  = now()
		WHERE id = $1`,
		userID, in.Name, setBirth, clearBirth, birth, in.EmployeeID, in.Grade, in.Division)
	if err != nil {
		if strings.Contains(err.Error(), "users_employee_id_key") {
			return fiber.NewError(fiber.StatusConflict, "ID Pegawai sudah dipakai user lain")
		}
		return err
	}
	p, err := h.loadProfile(c, userID)
	if err != nil {
		return err
	}
	return c.JSON(p)
}

// PUT /me/avatar — body mentah gambar (PNG/JPG, maks 250KB). Jenis dicek dari isi file, bukan header.
func (h *Handler) UploadAvatar(c *fiber.Ctx) error {
	body := c.Body()
	if len(body) == 0 {
		return fiber.NewError(fiber.StatusBadRequest, "File kosong")
	}
	if len(body) > maxAvatarBytes {
		return fiber.NewError(fiber.StatusRequestEntityTooLarge, "Ukuran foto maksimal 250KB")
	}
	ct := http.DetectContentType(body)
	if ct != "image/png" && ct != "image/jpeg" {
		return fiber.NewError(fiber.StatusUnsupportedMediaType, "Foto harus PNG atau JPG")
	}
	uid := middleware.UserID(c)
	if _, err := h.db.Exec(c.UserContext(),
		`UPDATE users SET avatar = $2, avatar_type = $3, updated_at = now() WHERE id = $1`, uid, body, ct); err != nil {
		return err
	}
	p, err := h.loadProfile(c, uid)
	if err != nil {
		return err
	}
	return c.JSON(p)
}

// DELETE /me/avatar
func (h *Handler) DeleteAvatar(c *fiber.Ctx) error {
	uid := middleware.UserID(c)
	if _, err := h.db.Exec(c.UserContext(),
		`UPDATE users SET avatar = NULL, avatar_type = NULL, updated_at = now() WHERE id = $1`, uid); err != nil {
		return err
	}
	p, err := h.loadProfile(c, uid)
	if err != nil {
		return err
	}
	return c.JSON(p)
}

// GET /users/:id/avatar — semua user yang login boleh melihat foto rekan kerja.
func (h *Handler) GetAvatar(c *fiber.Ctx) error {
	uid := c.Params("id")
	if !isUUID(uid) {
		return fiber.NewError(fiber.StatusNotFound, "Foto tidak ada")
	}
	var img []byte
	var ct *string
	err := h.db.QueryRow(c.UserContext(), `SELECT avatar, avatar_type FROM users WHERE uid = $1`, uid).Scan(&img, &ct)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (img == nil || ct == nil)) {
		return fiber.NewError(fiber.StatusNotFound, "Foto tidak ada")
	}
	if err != nil {
		return err
	}
	c.Set(fiber.HeaderContentType, *ct)
	c.Set(fiber.HeaderCacheControl, "private, max-age=86400") // URL berisi ?v=, aman di-cache
	c.Set("X-Content-Type-Options", "nosniff")
	c.Set(fiber.HeaderContentLength, strconv.Itoa(len(img)))
	return c.SendStream(io.NopCloser(bytes.NewReader(img)), len(img))
}

type passwordInput struct {
	Current string `json:"currentPassword"`
	New     string `json:"newPassword"`
}

// PUT /me/password — tab Keamanan.
func (h *Handler) ChangePassword(c *fiber.Ctx) error {
	var in passwordInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	if len(in.New) < 8 {
		return fiber.NewError(fiber.StatusBadRequest, "Password baru minimal 8 karakter")
	}
	if len(in.New) > 72 { // batas bcrypt
		return fiber.NewError(fiber.StatusBadRequest, "Password baru maksimal 72 karakter")
	}
	ctx := c.UserContext()
	uid := middleware.UserID(c)
	var hash string
	if err := h.db.QueryRow(ctx, `SELECT password_hash FROM users WHERE id = $1`, uid).Scan(&hash); err != nil {
		return err
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Current)) != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Password saat ini salah")
	}
	if in.Current == in.New {
		return fiber.NewError(fiber.StatusBadRequest, "Password baru harus berbeda dari yang lama")
	}
	newHash, err := bcrypt.GenerateFromPassword([]byte(in.New), 10)
	if err != nil {
		return err
	}
	if _, err := h.db.Exec(ctx, `
		UPDATE users SET password_hash = $2, must_change_password = false, password_changed_at = now(),
		       session_version = session_version + 1, updated_at = now()
		WHERE id = $1`, uid, string(newHash)); err != nil {
		return err
	}
	// Sesi lain (perangkat lain) ikut putus; sesi ini diperbarui supaya tetap login.
	return h.issueSession(c, uid)
}

func contains(xs []string, s string) bool {
	for _, x := range xs {
		if x == s {
			return true
		}
	}
	return false
}
