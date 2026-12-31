package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"strings"
	"time"

	"aurago/internal/fileutil"
)

// Time limits of backup transfers. The listener allows 30 s for reading a whole request, too short for an upload.
const (
	backupUploadIdleWindow     = 60 * time.Second
	backupUploadMaxWindow      = 2 * time.Hour
	backupImportProcessWindow  = 30 * time.Minute // staging and answering after the upload
	backupBuildWindow          = 4 * time.Hour    // nothing is written while the archive is built
	backupImportMaxParts       = 1000
	backupImportMaxPasswordLen = 64 << 10
)

func writeBackupBusy(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusConflict)
	_ = json.NewEncoder(w).Encode(map[string]string{
		"error":   "backup_busy",
		"message": "Es läuft bereits ein Backup oder ein Import. Warte, bis er fertig ist.",
	})
}

// setBackupWriteWindow replaces the listener's write deadline for this response. Writers without deadlines
// (http.ErrNotSupported, for example test recorders) keep their own.
func setBackupWriteWindow(w http.ResponseWriter, window time.Duration) {
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(window))
}

// backupUpload is the streamed import form. file is nil when no file was sent.
type backupUpload struct {
	file     *os.File
	filename string
	size     int64
	password string
}

var errBackupUploadStore = errors.New("store backup upload")

// backupUploadReader renews the read deadline before each read, so it limits idle time, bounded by end.
type backupUploadReader struct {
	io.ReadCloser
	controller *http.ResponseController
	idle       time.Duration
	end        time.Time
}

func (r backupUploadReader) Read(p []byte) (int, error) {
	deadline := time.Now().Add(r.idle)
	if deadline.After(r.end) {
		deadline = r.end
	}
	if err := r.controller.SetReadDeadline(deadline); err != nil && !errors.Is(err, http.ErrNotSupported) {
		return 0, fmt.Errorf("extend upload read deadline: %w", err)
	}
	return r.ReadCloser.Read(p)
}

// receiveBackupUpload streams the multipart import form; the "file" part goes into dir because the password may
// follow it. The caller closes upload.file.
func (s *Server) receiveBackupUpload(w http.ResponseWriter, r *http.Request, dir string) (upload backupUpload, err error) {
	idle, maxWindow := backupUploadIdleWindow, backupUploadMaxWindow
	if s.backup.uploadIdle > 0 {
		idle = s.backup.uploadIdle
	}
	if s.backup.uploadMax > 0 {
		maxWindow = s.backup.uploadMax
	}
	controller := http.NewResponseController(w)
	setBackupWriteWindow(w, maxWindow+backupImportProcessWindow)
	r.Body = backupUploadReader{
		ReadCloser: http.MaxBytesReader(w, r.Body, agoMaxUploadSize),
		controller: controller, idle: idle, end: time.Now().Add(maxWindow),
	}
	defer func() {
		if err != nil && upload.file != nil {
			upload.file.Close()
			upload.file = nil
		}
	}()
	form, err := r.MultipartReader()
	if err != nil {
		return upload, err
	}
	havePassword := false
	for parts := 0; ; parts++ {
		part, err := form.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			return upload, err
		}
		if parts >= backupImportMaxParts {
			return upload, multipart.ErrMessageTooLarge
		}
		switch {
		case part.FormName() == "file" && part.FileName() != "" && upload.file == nil:
			upload.filename = part.FileName()
			if err := storeBackupUpload(&upload, part, dir); err != nil {
				return upload, err
			}
		case part.FormName() == "password" && part.FileName() == "" && !havePassword:
			value, err := io.ReadAll(io.LimitReader(part, backupImportMaxPasswordLen+1))
			if err != nil {
				return upload, err
			}
			if len(value) > backupImportMaxPasswordLen {
				return upload, multipart.ErrMessageTooLarge
			}
			upload.password, havePassword = string(value), true
		}
	}
	// Reading to the end lets the server drop the read deadline and watch the connection again.
	if _, err := io.Copy(io.Discard, r.Body); err != nil {
		return upload, err
	}
	_ = controller.SetReadDeadline(time.Time{})
	return upload, nil
}

// storeBackupUpload writes the file part to disk. A file without the .ago extension is only drained; the handler
// rejects it once the form has been received.
func storeBackupUpload(upload *backupUpload, part io.Reader, dir string) error {
	file, err := os.CreateTemp(dir, "upload-*.ago")
	if err != nil {
		return fmt.Errorf("%w: %w", errBackupUploadStore, err)
	}
	upload.file = file
	if err := fileutil.RestrictToOwner(file.Name()); err != nil {
		return fmt.Errorf("%w: %w", errBackupUploadStore, err)
	}
	if !strings.HasSuffix(strings.ToLower(upload.filename), ".ago") {
		_, err := io.Copy(io.Discard, part)
		return err
	}
	// Separate read and write errors: a full disk is not a broken upload.
	buffer := make([]byte, 128<<10)
	for {
		n, readErr := part.Read(buffer)
		if n > 0 {
			if _, err := file.Write(buffer[:n]); err != nil {
				return fmt.Errorf("%w: %w", errBackupUploadStore, err)
			}
			upload.size += int64(n)
		}
		if readErr == io.EOF {
			return nil
		}
		if readErr != nil {
			return readErr
		}
	}
}
