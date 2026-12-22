package server

import (
	"bufio"
	"context"
	"errors"
	"io"
	"mime"
	"net/http"
	pathpkg "path"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/pkg/sftp"
)

// codeStudioDownloadStall ends a download whose client takes nothing for this long.
const codeStudioDownloadStall = 10 * time.Minute

// codeStudioDownload is a file that is open for reading.
type codeStudioDownload struct {
	Path    string // the physical path, below /workspace
	Size    int64
	Content io.Reader
	Close   func() error
}

// handleDownload is GET /api/code-studio/download?path=: a file of any size.
func (h codeStudioHandlers) handleDownload(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	path, err := sanitizeCodeStudioPath(r.URL.Query().Get("path"))
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	files, err := codeStudioFilesOf(b)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	file, err := files.OpenDownload(r.Context(), path)
	if err != nil {
		writeCodeStudioProbeError(w, err)
		return
	}
	defer func() {
		if err := file.Close(); err != nil {
			h.warnCodeStudioFiles("code studio download could not be closed", "error", err)
		}
	}()
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": pathpkg.Base(file.Path)}))
	w.Header().Set("Content-Length", strconv.FormatInt(file.Size, 10))
	w.WriteHeader(http.StatusOK)
	out := &codeStudioDownloadWriter{w: w, controller: http.NewResponseController(w), left: file.Size}
	_, err = io.Copy(out, file.Content)
	if out.left > 0 {
		if r.Context().Err() == nil {
			h.warnCodeStudioFiles("code studio download ended early", "missing_bytes", out.left, "error", err)
		}
		panic(http.ErrAbortHandler) // a part of the file must not look like all of it
	}
	_ = out.controller.Flush() // closing the file can take a moment
}

var errCodeStudioDownloadComplete = errors.New("the announced size has been sent")

// codeStudioDownloadWriter passes on the announced size and not a byte more, because the
// file can grow meanwhile.
type codeStudioDownloadWriter struct {
	w          io.Writer
	controller *http.ResponseController
	left       int64
}

func (d *codeStudioDownloadWriter) Write(p []byte) (int, error) {
	if int64(len(p)) <= d.left {
		return d.send(p)
	}
	n, err := d.send(p[:d.left])
	if err == nil {
		err = errCodeStudioDownloadComplete
	}
	return n, err
}

func (d *codeStudioDownloadWriter) send(p []byte) (int, error) {
	_ = d.controller.SetWriteDeadline(time.Now().Add(codeStudioDownloadStall))
	n, err := d.w.Write(p)
	d.left -= int64(n)
	return n, err
}

// OpenDownload lets the path script write the file to its output: first what a probe
// prints, then the content. The lease keeps the container from its idle stop.
func (b *codeStudioLocalBackend) OpenDownload(ctx context.Context, vpath string) (*codeStudioDownload, error) {
	ctx, release, err := b.holdProcesses(ctx)
	if err != nil {
		return nil, err
	}
	process, err := b.StartProcess(ctx, codeStudioPathCommand("stream", vpath), "")
	if err != nil {
		release()
		return nil, err
	}
	end := sync.OnceValue(process.Close)
	context.AfterFunc(ctx, func() { _ = end() }) // so that a read that waits returns
	complaint := make(chan string, 1)
	go func() {
		text, _ := io.ReadAll(io.LimitReader(process.Stderr(), 4096))
		complaint <- string(text)
		_, _ = io.Copy(io.Discard, process.Stderr())
	}()
	content := bufio.NewReaderSize(process, 64<<10)
	head, err := content.ReadSlice(0)
	var probe codeStudioFileProbe
	if err == nil {
		probe, err = parseCodeStudioProbe(string(head))
	} else if errors.Is(err, io.EOF) {
		err = codeStudioProbeRejection{message: strings.TrimSpace(<-complaint)}
	} else {
		err = &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "download_failed", Message: "The file could not be read.", Err: err}
	}
	closeAll := func() error { defer release(); return end() }
	if err != nil {
		_ = closeAll()
		return nil, err
	}
	return &codeStudioDownload{Path: probe.Path, Size: probe.Size, Content: content, Close: closeAll}, nil
}

// OpenDownload opens the file over SFTP. The probe comes first because opening a named
// pipe or a device could wait forever.
func (b *codeStudioSSHBackend) OpenDownload(ctx context.Context, vpath string) (*codeStudioDownload, error) {
	probe, err := b.Probe(ctx, vpath)
	if err != nil {
		return nil, err
	}
	target, err := b.remote(probe.Path)
	if err != nil {
		return nil, err
	}
	var file *codeStudioDownload
	err = b.sftpDo(ctx, true, func(c *codeStudioSSHConn) error {
		f, err := c.sftp.Open(target)
		if err != nil {
			return codeStudioSFTPError(err, vpath)
		}
		info, err := f.Stat()
		if err != nil {
			_ = f.Close()
			return codeStudioSFTPError(err, vpath)
		}
		file = &codeStudioDownload{Path: probe.Path, Size: info.Size(), Content: codeStudioSFTPStream{f, c}, Close: f.Close}
		return nil
	})
	return file, err
}

// codeStudioSFTPStream reads ahead with several requests at once, as sftp.File does for
// io.Copy, and keeps the connection from counting as idle.
type codeStudioSFTPStream struct {
	*sftp.File
	conn *codeStudioSSHConn
}

func (s codeStudioSFTPStream) WriteTo(w io.Writer) (int64, error) {
	return s.File.WriteTo(codeStudioTouchWriter{w, s.conn})
}

type codeStudioTouchWriter struct {
	io.Writer
	conn *codeStudioSSHConn
}

func (t codeStudioTouchWriter) Write(p []byte) (int, error) {
	t.conn.touch()
	return t.Writer.Write(p)
}
