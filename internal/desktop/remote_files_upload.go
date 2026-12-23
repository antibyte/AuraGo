package desktop

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"os"
	"path"
	"strings"
	"time"

	"aurago/internal/security"
)

const (
	maxSFTPUploadBytes int64 = 50 << 20
	// maxUploadFieldBytes limits one text field of the upload form.
	maxUploadFieldBytes = 8 << 10
)

// remoteUploadStallTimeout is how long an upload may wait for the next bytes.
// The body is read at the speed of the remote host, so the server's overall
// read timeout would cut off large files.
var remoteUploadStallTimeout = 5 * time.Minute

// uploadFields are the text fields that steer an upload. All of them have to
// precede the file part for the file to be streamed.
var uploadFields = map[string]bool{"device_id": true, "remote_path": true, "root": true, "overwrite": true}

var errInvalidMultipart = errors.New("invalid multipart form")

// uploadBody keeps the read deadline ahead of an upload that is being read.
type uploadBody struct {
	io.ReadCloser
	ctx        context.Context
	controller *http.ResponseController
	done       bool
}

func (b *uploadBody) extend() {
	// A cancelled context (server shutdown) keeps the deadline set for it.
	if !b.done && b.ctx.Err() == nil {
		// Not supported by test recorders; the server's writers all unwrap.
		_ = b.controller.SetReadDeadline(time.Now().Add(remoteUploadStallTimeout))
	}
}

func (b *uploadBody) Read(p []byte) (int, error) {
	b.extend()
	n, err := b.ReadCloser.Read(p)
	if err != nil {
		b.done = true
	}
	return n, err
}

// formSource marks what goes wrong while reading the upload, so that it is not
// taken for a failure of the remote host.
type formSource struct{ r io.Reader }

func (s formSource) Read(p []byte) (int, error) {
	n, err := s.r.Read(p)
	if err != nil && err != io.EOF {
		err = fmt.Errorf("%w: %w", errInvalidMultipart, err)
	}
	return n, err
}

// uploadForm is a parsed upload request up to and including its file.
type uploadForm struct {
	reader   *multipart.Reader
	fields   map[string][]string
	filename string
	file     io.Reader // nil when the form carries no file
	streamed bool      // file is still being received
	spool    *os.File
}

func (f *uploadForm) value(name string) string {
	if values := f.fields[name]; len(values) > 0 {
		return values[0]
	}
	return ""
}

func (f *uploadForm) close() {
	if f.spool != nil {
		_ = f.spool.Close()
		_ = os.Remove(f.spool.Name())
	}
}

// parse reads the form. The file part is handed out as a stream when the fields
// needed for it are known by then, otherwise it is spooled to a temporary file.
func (f *uploadForm) parse() error {
	for {
		part, err := f.reader.NextPart()
		// Not errors.Is: a truncated body is reported as a wrapped EOF.
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return fmt.Errorf("%w: %w", errInvalidMultipart, err)
		}
		name := part.FormName()
		switch {
		case name == "file" && part.FileName() != "" && f.file == nil:
			f.filename = part.FileName()
			if strings.TrimSpace(f.value("device_id")) != "" && f.value("remote_path") != "" {
				f.file, f.streamed = part, true
				return nil
			}
			if err := f.spoolPart(part); err != nil {
				return err
			}
		case uploadFields[name] && part.FileName() == "":
			data, err := io.ReadAll(io.LimitReader(part, maxUploadFieldBytes+1))
			if err != nil {
				return fmt.Errorf("%w: %w", errInvalidMultipart, err)
			}
			if len(data) > maxUploadFieldBytes {
				return fmt.Errorf("%w: field %s is too long", errInvalidMultipart, name)
			}
			f.fields[name] = append(f.fields[name], string(data))
		}
	}
}

func (f *uploadForm) spoolPart(part io.Reader) error {
	spool, err := os.CreateTemp("", "aurago-sftp-upload-*")
	if err != nil {
		return fmt.Errorf("spool upload: %w", err)
	}
	f.spool = spool
	if _, err := io.Copy(spool, part); err != nil {
		return fmt.Errorf("spool upload: %w", err)
	}
	if _, err := spool.Seek(0, io.SeekStart); err != nil {
		return fmt.Errorf("spool upload: %w", err)
	}
	f.file = spool
	return nil
}

// finish reads the rest of a streamed upload before the file is committed: the
// body must be complete, and no steering field may arrive too late.
func (f *uploadForm) finish() error {
	if !f.streamed {
		return nil
	}
	for {
		part, err := f.reader.NextPart()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return fmt.Errorf("%w: %w", errInvalidMultipart, err)
		}
		if name := part.FormName(); uploadFields[name] {
			return newFileAccessError(http.StatusBadRequest, "",
				fmt.Sprintf("the %s field must come before the file field", name))
		}
	}
}

func writeUploadError(w http.ResponseWriter, err error) {
	var tooLarge *http.MaxBytesError
	var fe *fileAccessError
	switch {
	case errors.As(err, &tooLarge):
		writeRemoteFSError(w, newFileAccessError(http.StatusRequestEntityTooLarge, codeUploadTooLarge, "upload exceeds the 50 MiB limit"))
	case errors.As(err, &fe) && fe.Code == "":
		jsonSFTPError(w, fe.Msg, fe.Status)
	case errors.Is(err, errInvalidMultipart):
		jsonSFTPError(w, errInvalidMultipart.Error(), http.StatusBadRequest)
	default:
		writeRemoteOpError(w, "upload", err)
	}
}

// HandleSFTPUpload returns a handler that uploads a file to the remote host. The
// body is passed on while it arrives, and the answer is sent only when the file
// is in place.
func HandleSFTPUpload(inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger, opts ...RemoteFilesOptions) http.HandlerFunc {
	deps := newRemoteFilesDeps(inventoryDB, vault, logger, opts)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonSFTPError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		body := &uploadBody{ReadCloser: r.Body, ctx: r.Context(), controller: http.NewResponseController(w)}
		body.extend()
		// An error answer sent while the browser is still sending arrives there
		// as a broken connection, so the rest of the body is read first.
		drain := func() { _, _ = io.Copy(io.Discard, io.LimitReader(body, maxSFTPUploadBytes)) }
		fail := func(err error) {
			drain()
			writeUploadError(w, err)
		}
		refuse := func(msg string) {
			drain()
			jsonSFTPError(w, msg, http.StatusBadRequest)
		}
		if r.ContentLength > maxSFTPUploadBytes {
			fail(&http.MaxBytesError{Limit: maxSFTPUploadBytes})
			return
		}
		r.Body = http.MaxBytesReader(w, body, maxSFTPUploadBytes)
		reader, err := r.MultipartReader()
		if err != nil {
			refuse(errInvalidMultipart.Error())
			return
		}
		form := &uploadForm{reader: reader, fields: map[string][]string{}}
		defer form.close()
		if err := form.parse(); err != nil {
			fail(err)
			return
		}

		deviceID := ""
		if len(form.fields["device_id"]) == 1 {
			deviceID = strings.TrimSpace(form.value("device_id"))
		}
		if guarded := strings.TrimSpace(r.URL.Query().Get("device_id")); guarded != "" && guarded != deviceID {
			drain()
			validateSFTPDeviceID(w, r, deviceID, false)
			return
		}
		remotePath := r.URL.Query().Get("remote_path")
		if remotePath == "" {
			remotePath = form.value("remote_path")
		}
		if deviceID == "" || remotePath == "" {
			refuse("missing device_id or remote_path")
			return
		}
		if form.file == nil {
			refuse("missing file field")
			return
		}
		filesystem, err := parseRemoteRoot(form.value("root"))
		if err != nil {
			fail(err)
			return
		}
		// A missing overwrite replaces, as uploads always did.
		overwrite := form.value("overwrite")
		if overwrite != "" && overwrite != "true" && overwrite != "false" {
			refuse("overwrite must be true or false")
			return
		}
		if strings.HasSuffix(remotePath, "/") || strings.HasSuffix(remotePath, "\\") {
			remotePath = remotePath + path.Base(strings.ReplaceAll(form.filename, "\\", "/"))
		}
		remotePath, err = normalizeSFTPRemotePath(remotePath, filesystem)
		if err != nil {
			refuse(err.Error())
			return
		}

		reqDeps := deps
		reqDeps.filesystem = filesystem
		fsys, err := remoteFSOpener(r, deviceID, reqDeps)
		if err != nil {
			drain()
			writeRemoteFSError(w, err)
			return
		}
		defer fsys.Close()

		write := remoteWrite{noReplace: overwrite == "false", beforeCommit: form.finish}
		if err := writeRemoteFileSafely(r.Context(), fsys, remotePath, formSource{form.file}, write); err != nil {
			fail(err)
			return
		}

		jsonOK(w, map[string]interface{}{"ok": true, "path": remotePath})
	}
}
