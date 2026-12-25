package server

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"aurago/internal/dockerutil"
	"aurago/internal/tools"
)

// codeStudioExecOutputLimit caps the output one /api/code-studio/exec call returns to the page.
const codeStudioExecOutputLimit = 4 << 20

type codeStudioExecLimitKey struct{}

// withCodeStudioExecLimit lets the commands of ctx return more than
// codeStudioExecOutputLimit, for output that has to be complete.
func withCodeStudioExecLimit(ctx context.Context, bytes int) context.Context {
	return context.WithValue(ctx, codeStudioExecLimitKey{}, bytes)
}

func codeStudioExecLimit(ctx context.Context) int {
	if limit, ok := ctx.Value(codeStudioExecLimitKey{}).(int); ok {
		return limit
	}
	return codeStudioExecOutputLimit
}

// codeStudioStdinExecer runs a command with a payload on its standard input.
// The Docker adapter implements it; handleExec asks for it only when a
// request carries stdin.
type codeStudioStdinExecer interface {
	ExecWithStdin(ctx context.Context, containerID string, cmd []string, stdin []byte, timeout time.Duration) (codeStudioExecResult, error)
}

var _ codeStudioStdinExecer = codeStudioDockerAdapter{}

// capCodeStudioExecOutput cuts output to at most limit bytes without
// splitting a UTF-8 sequence and reports whether it cut anything.
func capCodeStudioExecOutput(output string, limit int) (string, bool) {
	if len(output) <= limit {
		return output, false
	}
	cut := limit
	for cut > 0 && output[cut]&0xC0 == 0x80 {
		cut--
	}
	return output[:cut], true
}

// ExecWithStdin runs cmd like Exec, with stdin attached: the start call is
// upgraded to a raw stream, stdin is written, the write side is closed so the
// process reads EOF, and stdout and stderr are read until the process ends.
// At most codeStudioExecLimit(ctx)+1 bytes are kept; the rest is drained so
// the process can finish and its exit code stays real.
func (a codeStudioDockerAdapter) ExecWithStdin(ctx context.Context, containerID string, cmd []string, stdin []byte, timeout time.Duration) (codeStudioExecResult, error) {
	if timeout <= 0 || timeout > codeStudioMaxExecTime {
		timeout = codeStudioMaxExecTime
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	body, err := json.Marshal(map[string]interface{}{
		"AttachStdin":  true,
		"AttachStdout": true,
		"AttachStderr": true,
		"Cmd":          cmd,
		"Env":          codeStudioContainerEnv(ctx, a.cfg, containerID),
		"Tty":          false,
	})
	if err != nil {
		return codeStudioExecResult{}, fmt.Errorf("encode docker exec: %w", err)
	}
	data, code, err := tools.DockerRequestContext(ctx, a.cfg, http.MethodPost, "/containers/"+url.PathEscape(containerID)+"/exec", string(body))
	if err != nil {
		return codeStudioExecResult{}, err
	}
	if code != http.StatusCreated {
		return codeStudioExecResult{}, fmt.Errorf("docker exec create failed: %s", strings.TrimSpace(string(data)))
	}
	var created struct {
		ID string `json:"Id"`
	}
	if err := json.Unmarshal(data, &created); err != nil {
		return codeStudioExecResult{}, fmt.Errorf("parse docker exec id: %w", err)
	}
	if created.ID == "" {
		return codeStudioExecResult{}, errors.New("docker exec create returned no id")
	}
	stream, err := openCodeStudioExecStdinStream(ctx, a.cfg, created.ID)
	if err != nil {
		return codeStudioExecResult{}, err
	}
	defer stream.Close()
	stop := context.AfterFunc(ctx, func() { _ = stream.Close() })
	defer stop()
	go func() {
		_, _ = stream.Write(stdin)
		if closer, ok := stream.Conn.(interface{ CloseWrite() error }); ok {
			_ = closer.CloseWrite()
		}
	}()
	output, readErr := readCodeStudioExecFrames(stream, codeStudioExecLimit(ctx)+1)
	if readErr != nil && ctx.Err() != nil {
		return codeStudioExecResult{}, fmt.Errorf("code studio exec: %w", ctx.Err())
	}
	return codeStudioExecResult{ExitCode: a.execExitCode(ctx, created.ID), Output: output}, nil
}

// openCodeStudioExecStdinStream starts an exec with stdin attached and no
// TTY, so the output arrives multiplexed. It refuses connections that cannot
// half-close, because the process would never see the end of its input.
func openCodeStudioExecStdinStream(ctx context.Context, cfg tools.DockerConfig, execID string) (*bufferedDockerRawConn, error) {
	version, err := dockerutil.NegotiatedAPIVersion(ctx, cfg.Host)
	if err != nil {
		return nil, err
	}
	conn, err := dockerutil.DialContext(ctx, cfg.Host)
	if err != nil {
		return nil, fmt.Errorf("connect to Docker engine: %w", err)
	}
	if _, ok := conn.(interface{ CloseWrite() error }); !ok {
		_ = conn.Close()
		return nil, errors.New("docker connection cannot close stdin")
	}
	body := []byte(`{"Detach":false,"Tty":false}`)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://localhost/"+version+"/exec/"+url.PathEscape(execID)+"/start", bytes.NewReader(body))
	if err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("build docker exec start request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Connection", "Upgrade")
	req.Header.Set("Upgrade", "tcp")
	req.ContentLength = int64(len(body))
	if err := req.Write(conn); err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("send docker exec start request: %w", err)
	}
	reader := bufio.NewReader(conn)
	resp, err := http.ReadResponse(reader, req)
	if err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("read docker exec start response: %w", err)
	}
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusSwitchingProtocols {
		msg, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		_ = resp.Body.Close()
		_ = conn.Close()
		return nil, fmt.Errorf("docker exec start failed: HTTP %d %s", resp.StatusCode, strings.TrimSpace(string(msg)))
	}
	return &bufferedDockerRawConn{Conn: conn, reader: reader}, nil
}

// readCodeStudioExecFrames demultiplexes a non-TTY Docker attach stream
// (8-byte header, then the payload). It keeps at most keep payload bytes and
// discards the rest until the stream ends.
func readCodeStudioExecFrames(r io.Reader, keep int) (string, error) {
	var out bytes.Buffer
	header := make([]byte, 8)
	for {
		if _, err := io.ReadFull(r, header); err != nil {
			if errors.Is(err, io.EOF) {
				return out.String(), nil
			}
			return out.String(), err
		}
		size := int64(binary.BigEndian.Uint32(header[4:8]))
		room := int64(keep - out.Len())
		if room < 0 {
			room = 0
		}
		if room > size {
			room = size
		}
		if room > 0 {
			if _, err := io.CopyN(&out, r, room); err != nil {
				return out.String(), err
			}
		}
		if rest := size - room; rest > 0 {
			if _, err := io.CopyN(io.Discard, r, rest); err != nil {
				return out.String(), err
			}
		}
	}
}

const (
	// A busy Docker can take seconds to notice the end of a command whose output has ended.
	codeStudioExecEndWait = 20 * time.Second
	// Nobody waits for the answer any more, but whether the command goes on still matters.
	codeStudioExecEndGrace = 2 * time.Second
)

// execExitCode waits until Docker reports the exec as finished and returns its exit code,
// or -1 when Docker does not say it in time.
func (a codeStudioDockerAdapter) execExitCode(ctx context.Context, execID string) int {
	waiting, cancel := context.WithTimeout(context.WithoutCancel(ctx), codeStudioExecEndWait)
	defer cancel()
	stop := context.AfterFunc(ctx, func() {
		grace := time.NewTimer(codeStudioExecEndGrace)
		defer grace.Stop()
		select {
		case <-grace.C:
			cancel()
		case <-waiting.Done():
		}
	})
	defer stop()
	pause := 25 * time.Millisecond
	for {
		if code, known := a.execEnd(waiting, execID); known {
			return code
		}
		select {
		case <-time.After(pause):
		case <-waiting.Done():
			return -1
		}
		if pause < 400*time.Millisecond {
			pause *= 2
		}
	}
}

// execEnd is the exit code of the exec; known is false while it runs, and when Docker has
// failed to answer. An exec that Docker does not know any more has -1.
func (a codeStudioDockerAdapter) execEnd(ctx context.Context, execID string) (exitCode int, known bool) {
	data, code, err := tools.DockerRequestContext(ctx, a.cfg, http.MethodGet, "/exec/"+url.PathEscape(execID)+"/json", "")
	if err != nil || code >= http.StatusInternalServerError {
		return -1, false
	}
	var inspect struct {
		Running  bool `json:"Running"`
		ExitCode *int `json:"ExitCode"`
	}
	if code != http.StatusOK || json.Unmarshal(data, &inspect) != nil {
		return -1, true
	}
	if inspect.Running || inspect.ExitCode == nil {
		return -1, false
	}
	return *inspect.ExitCode, true
}
