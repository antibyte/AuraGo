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

// handleDownload is GET /api/code-studio/download?path=&git=: a file of any size, or a folder
// as a ZIP.
func (h codeStudioHandlers) handleDownload(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		refuseCodeStudioMethod(w)
		return
	}
	path, ok := codeStudioPath(w, r.URL.Query().Get("path"))
	if !ok {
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
	reading, done, err := h.beginCodeStudioReading(r, b)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	defer done()
	file, err := files.OpenDownload(reading, path)
	if err != nil && codeStudioAnswerTo(err).Code == "not_a_file" {
		h.downloadCodeStudioFolder(reading, w, r, files, path, err)
		return
	}
	if err != nil {
		if reading.Err() != nil {
			err = codeStudioReadingEnded(reading)
		}
		writeCodeStudioOpError(w, err)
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
	body := newCodeStudioLongAnswer(reading, w, codeStudioDownloadStall)
	defer body.stop()
	out := &codeStudioDownloadWriter{to: body, left: file.Size}
	_, err = io.Copy(out, file.Content)
	if out.left > 0 {
		if r.Context().Err() == nil {
			h.warnCodeStudioFiles("code studio download ended early", "missing_bytes", out.left, "error", err)
		}
		panic(http.ErrAbortHandler) // a part of the file must not look like all of it
	}
	_ = body.Flush() // closing the file can take a moment
}

var errCodeStudioDownloadComplete = errors.New("the announced size has been sent")

// codeStudioDownloadWriter passes on the announced size and not a byte more, because the
// file can grow meanwhile.
type codeStudioDownloadWriter struct {
	to   io.Writer
	left int64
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
	n, err := d.to.Write(p)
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
	err = b.sftpDo(ctx, true, func(files codeStudioSFTP) error {
		type opened struct {
			file *sftp.File
			size int64
		}
		f, err := codeStudioSFTPCall(files, func(client *sftp.Client) (opened, error) {
			f, err := client.Open(target)
			if err != nil {
				return opened{}, err
			}
			info, err := f.Stat()
			if err != nil {
				_ = f.Close()
				return opened{}, err
			}
			return opened{f, info.Size()}, nil
		}, func(f opened) { _ = f.file.Close() })
		if err != nil {
			return codeStudioSFTPError(err, vpath)
		}
		stream := &codeStudioSFTPStream{files: files, file: f.file, left: f.size}
		files.c.tunnels.Add(1)
		file = &codeStudioDownload{Path: probe.Path, Size: f.size, Content: stream, Close: stream.close}
		return nil
	})
	return file, err
}

// codeStudioSFTPReadAhead is read with several requests at once, as much as sftp.File does
// for io.Copy.
const codeStudioSFTPReadAhead = 2 << 20

// codeStudioSFTPStream keeps the connection open until it is closed.
type codeStudioSFTPStream struct {
	files codeStudioSFTP
	file  *sftp.File
	left  int64 // expected
	rest  []byte
	err   error
}

// next returns a buffer of its own, because a read whose request has ended goes on.
func (s *codeStudioSFTPStream) next() ([]byte, error) {
	size := max(0, s.left) + 1 // one more byte finds the end of the file at once
	if size > codeStudioSFTPReadAhead {
		size = codeStudioSFTPReadAhead
	}
	s.left -= size
	return codeStudioSFTPCall(s.files, func(*sftp.Client) ([]byte, error) {
		part := make([]byte, size)
		n, err := s.file.Read(part)
		if n > 0 && errors.Is(err, io.EOF) {
			err = nil
		}
		return part[:n], err
	}, nil)
}

func (s *codeStudioSFTPStream) Read(p []byte) (int, error) {
	if len(s.rest) == 0 && s.err == nil {
		s.rest, s.err = s.next()
	}
	n := copy(p, s.rest)
	s.rest = s.rest[n:]
	if n == 0 && len(p) > 0 {
		return 0, s.err
	}
	return n, nil
}

// WriteTo fetches a part while the one before it is on its way to w.
func (s *codeStudioSFTPStream) WriteTo(w io.Writer) (written int64, err error) {
	type part struct {
		data []byte
		err  error
	}
	fetch := func() <-chan part {
		fetched := make(chan part, 1)
		go func() {
			data, err := s.next()
			fetched <- part{data, err}
		}()
		return fetched
	}
	for ahead := fetch(); ; {
		current := <-ahead
		if errors.Is(current.err, io.EOF) {
			return written, nil
		}
		if current.err != nil {
			return written, current.err
		}
		ahead = fetch()
		n, err := w.Write(current.data)
		written += int64(n)
		if err != nil {
			return written, err
		}
	}
}

func (s *codeStudioSFTPStream) close() (err error) {
	defer s.files.c.tunnels.Add(-1)
	result := make(chan error, 1)
	s.files.afterwards(func(files codeStudioSFTP) {
		result <- files.do(func(*sftp.Client) error { return s.file.Close() })
	})
	select {
	case err = <-result:
	default: // the request has ended before the answer
	}
	return err
}
