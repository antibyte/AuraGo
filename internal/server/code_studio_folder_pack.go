package server

import (
	"archive/tar"
	"bufio"
	"context"
	_ "embed"
	"errors"
	"io"
	"mime"
	"net/http"
	pathpkg "path"
	"strings"
	"time"
)

// The download of a folder: a ZIP that is made while the workspace reads the files. Nothing
// of it is ever stored, here or there.

//go:embed code_studio_folder_pack.sh
var codeStudioFolderPackScript string

var errCodeStudioPackBroken = &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "download_failed", Message: "The folder could not be read."}

// downloadCodeStudioFolder answers GET /api/code-studio/download for what is no file. If it
// is no folder either, the answer is refusal.
func (h codeStudioHandlers) downloadCodeStudioFolder(w http.ResponseWriter, r *http.Request, b codeStudioFileBackend, path string, refusal error) {
	streams, err := codeStudioStreamsOf(b)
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
	ctx, cancel := context.WithCancel(reading)
	pack := newCodeStudioPack(ctx, b, path, r.URL.Query().Get("git") == "1")
	source := openCodeStudioPack(ctx, streams, pack, refusal)
	defer func() {
		cancel()
		_ = source.Close()
	}()

	records := bufio.NewReaderSize(source, codeStudioRecordLimit)
	entries, first, err := beginCodeStudioPack(records)
	if err != nil {
		switch {
		case r.Context().Err() != nil:
			return
		case reading.Err() != nil:
			err = h.server.codeStudioAccessOf(r, b.Info().ID).interruption()
		}
		writeCodeStudioOpError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": pack.top + ".zip"}))
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	out := &codeStudioPackWriter{w: w, controller: http.NewResponseController(w)}
	_ = out.controller.Flush() // the browser shows a download that is slow to begin
	if err = pack.write(out, entries, first); err == nil {
		err = pack.finish(records)
	}
	if err != nil {
		if r.Context().Err() == nil {
			h.warnCodeStudioFiles("code studio download of a folder ended early", "error", err)
		}
		panic(http.ErrAbortHandler) // a part of the folder must not look like all of it
	}
	_ = out.controller.Flush()
}

// codeStudioPackWriter ends a download whose client takes nothing.
type codeStudioPackWriter struct {
	w          io.Writer
	controller *http.ResponseController
}

func (d *codeStudioPackWriter) Write(p []byte) (int, error) {
	_ = d.controller.SetWriteDeadline(time.Now().Add(codeStudioDownloadStall))
	return d.w.Write(p)
}

// codeStudioPackSource is the output of code_studio_folder_pack.sh. Its last error is why the
// program has failed. Close waits until the program has ended.
type codeStudioPackSource struct {
	*io.PipeReader
	ended chan struct{}
}

func (s codeStudioPackSource) Close() error {
	_ = s.PipeReader.Close()
	<-s.ended
	return nil
}

func openCodeStudioPack(ctx context.Context, b codeStudioStreamBackend, pack *codeStudioPack, refusal error) codeStudioPackSource {
	output, input := io.Pipe()
	source, git := codeStudioPackSource{output, make(chan struct{})}, ""
	if pack.git {
		git = "git"
	}
	go func() {
		defer close(source.ended)
		code, err := b.Stream(ctx, codeStudioStream{Stdout: input, Stderr: &pack.complaints, Long: true, Argv: []string{"sh", "-c",
			codeStudioProgram(codeStudioEnterScript, codeStudioFolderPackScript), "aurago-pack", b.Info().Root, codeStudioRelativePath(pack.folder), git}})
		switch {
		case err != nil || code == 0:
		case code == codeStudioEnterNoWay:
			err = refusal
		case code == codeStudioNoTool:
			err = codeStudioToolMissing("This needs tar and find, which are not both installed in the workspace.")
		default:
			if err = codeStudioEnterError(code); err == nil {
				err = errCodeStudioPackBroken
			}
		}
		_ = input.CloseWithError(err)
	}()
	return source
}

// beginCodeStudioPack reads up to the first entry of the archive. Until then the answer can
// still be an error.
func beginCodeStudioPack(records *bufio.Reader) (*tar.Reader, *tar.Header, error) {
	for { // the shell of a host can say something first
		record, err := readCodeStudioPackRecord(records)
		if err != nil {
			return nil, nil, err
		}
		if strings.HasSuffix(record, "//tar") {
			break
		}
	}
	entries := tar.NewReader(records)
	first, err := entries.Next()
	return entries, first, codeStudioPackError(err)
}

// readCodeStudioPackRecord reads up to the next NUL.
func readCodeStudioPackRecord(records *bufio.Reader) (string, error) {
	record, err := records.ReadSlice(0)
	if err != nil {
		return "", codeStudioPackError(err)
	}
	return string(record[:len(record)-1]), nil
}

// codeStudioPackError stands for an end where there should be more.
func codeStudioPackError(err error) error {
	if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, tar.ErrHeader) || errors.Is(err, bufio.ErrBufferFull) {
		return errCodeStudioPackBroken
	}
	return err
}

// codeStudioPackTop is the folder that the archive has at its top.
func codeStudioPackTop(b codeStudioBackend, path string) string {
	if path == codeStudioWorkspaceRoot {
		path = strings.ReplaceAll(b.Info().Root, `\`, "/")
	}
	if top := pathpkg.Base(path); top != "/" && top != "." {
		return codeStudioZipName(top)
	}
	return "workspace"
}
