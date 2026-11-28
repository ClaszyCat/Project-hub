// Package migrations berisi file SQL goose yang di-embed ke binary API.
// Buat migrasi baru: make migration name=nama_migrasi
package migrations

import "embed"

//go:embed *.sql
var FS embed.FS
