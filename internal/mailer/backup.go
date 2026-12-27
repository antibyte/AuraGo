package mailer

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"io"
	"os"
)

// BackupAttachments follows the frozen index. Files are immutable after publication.
// Concurrent reclamation either leaves a readable handle or aborts the entire archive.
func BackupAttachments(ctx context.Context, db *sql.DB, dataDir string, create func(string, int64) (io.Writer, error)) error {
	var present bool
	if err := db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='mailer_blobs')").Scan(&present); err != nil || !present {
		return err
	}
	rows, err := db.QueryContext(ctx, "SELECT id,size,digest FROM mailer_blobs")
	if err != nil {
		return err
	}
	defer rows.Close()
	root, err := os.OpenRoot(dataDir)
	if err != nil {
		return err
	}
	defer root.Close()
	for rows.Next() {
		var id, digest string
		var size int64
		if err := rows.Scan(&id, &size, &digest); err != nil {
			return err
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		if !validBlobID(id) {
			return ErrInvalid
		}
		name := id + ".blob"
		path := "mailer/blobs/" + name
		info, err := root.Lstat(path)
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() || info.Size() != size {
			return errors.New("invalid mail attachment file")
		}
		w, err := create(name, size)
		if err != nil {
			return err
		}
		f, err := root.Open(path)
		if err != nil {
			return err
		}
		hash := sha256.New()
		n, err := io.Copy(io.MultiWriter(w, hash), io.LimitReader(f, size+1))
		if err = errors.Join(err, f.Close()); err != nil {
			return err
		}
		if n != size || hex.EncodeToString(hash.Sum(nil)) != digest {
			return errors.New("mail attachment checksum mismatch")
		}
	}
	return rows.Err()
}
