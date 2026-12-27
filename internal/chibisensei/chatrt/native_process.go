package chatrt

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"aurago/internal/llamacpp"
	"aurago/internal/security"
)

// Health polling; variables so tests can shorten them.
var (
	healthInterval = 250 * time.Millisecond
	healthLimit    = 3 * time.Minute
	stopWait       = 10 * time.Second
	// healthGrace is how long a 200 from /health must keep the child alive before it counts: a port taken by a
	// stranger answers 200 while our child dies of the bind error a moment later.
	healthGrace = 300 * time.Millisecond
)

// nativeProcess is one running llama-server child.
type nativeProcess struct {
	handle  *llamacpp.Child
	baseURL string
	key     string
	client  *http.Client
	logs    *llamacpp.LogBuffer
	backend string
	gpu     bool
	once    sync.Once
	stopErr error
}

func newStartupLog() *startupLog { return &startupLog{LogBuffer: llamacpp.NewLogBuffer(64 << 10)} }

// Retain early offload evidence even if health polling floods the tail.
type startupLog struct {
	*llamacpp.LogBuffer
	mu    sync.Mutex
	head  []byte
	ready bool
}

func (b *startupLog) Write(p []byte) (int, error) {
	b.mu.Lock()
	if !b.ready {
		b.head = append(b.head, p[:min(len(p), (256<<10)-len(b.head))]...)
	}
	b.mu.Unlock()
	return b.LogBuffer.Write(p)
}
func (b *startupLog) verified(backend string) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	logs := string(b.head) + "\n" + b.String()
	b.ready = true
	b.head = nil
	return llamacpp.GPUVerified(backend, logs)
}

func healthy(resp *http.Response) bool {
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 4097))
	var result struct{ Status string }
	return err == nil && len(data) <= 4096 && json.Unmarshal(data, &result) == nil && result.Status == "ok"
}

// startServer starts one child on a fresh loopback port and waits until it is healthy. bindFailure is true when
// the child died because its port was taken, so the caller may retry once with a new port.
func startServer(ctx context.Context, server string, roots []string, key string, spec LaunchSpec) (proc *nativeProcess, bindFailure bool, err error) {
	port, err := llamacpp.LoopbackPort()
	if err != nil {
		return nil, false, err
	}
	cmd := newServerCommand(server, roots, key, serverArgs(spec, port))
	logs := newStartupLog()
	cmd.Stdout, cmd.Stderr = logs, logs
	handle, err := llamacpp.StartChild(cmd)
	if err != nil {
		detail := logs.String()
		return nil, strings.Contains(strings.ToLower(detail), "bind") || strings.Contains(strings.ToLower(detail), "address already in use"), fmt.Errorf("start llama-server: %s: %s", security.Scrub(err.Error()), truncateTail(security.Scrub(detail), 2000))
	}
	p := &nativeProcess{
		handle:  handle,
		baseURL: "http://127.0.0.1:" + strconv.Itoa(port),
		key:     key,
		client:  newLoopbackClient(),
		logs:    logs.LogBuffer,
		backend: spec.Backend,
	}
	if err := waitHealthy(ctx, handle.Done(), p.baseURL, logs.String); err != nil {
		_ = p.Stop()
		lower := strings.ToLower(logs.String())
		exited := errors.Is(err, errProcessExited)
		return nil, exited && (strings.Contains(lower, "bind") || strings.Contains(lower, "address already in use")), err
	}
	p.gpu = logs.verified(spec.Backend)
	return p, false, nil
}

// waitHealthy polls the public /health endpoint (no key): 200 with status ok is ready, 503 means the model still loads. It
// ends when done closes, ctx ends or healthLimit passes. Errors carry the scrubbed log tail, never the key.
func waitHealthy(ctx context.Context, done <-chan struct{}, baseURL string, logTail func() string) error {
	client := newLoopbackClient()
	defer client.CloseIdleConnections()
	deadline := time.NewTimer(healthLimit)
	defer deadline.Stop()
	tick := time.NewTicker(healthInterval)
	defer tick.Stop()
	tail := func() string {
		if logTail == nil {
			return ""
		}
		return truncateTail(security.Scrub(logTail()), 2000)
	}
	for {
		select {
		case <-done:
			return fmt.Errorf("llama-server exited: %w: %s", errProcessExited, tail())
		case <-ctx.Done():
			return ctx.Err()
		case <-deadline.C:
			return fmt.Errorf("llama-server did not become healthy within %s: %s", healthLimit, tail())
		case <-tick.C:
			reqCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
			req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, baseURL+"/health", nil)
			if err != nil {
				cancel()
				return fmt.Errorf("build health request: %w", err)
			}
			resp, err := client.Do(req)
			ok := err == nil && healthy(resp)
			cancel()
			if ok {
				// The answer only counts when this child is alive after it (F4): otherwise a stranger on the
				// port answered, and the key must never go there.
				grace := time.NewTimer(healthGrace)
				select {
				case <-done:
					grace.Stop()
					return fmt.Errorf("llama-server exited: %w: %s", errProcessExited, tail())
				case <-ctx.Done():
					grace.Stop()
					return ctx.Err()
				case <-grace.C:
					return nil
				}
			}
		}
	}
}

func truncateTail(s string, limit int) string {
	if len(s) > limit {
		start := len(s) - limit
		for start < len(s) && !utf8.RuneStart(s[start]) {
			start++
		}
		return "..." + s[start:]
	}
	return s
}

func (p *nativeProcess) Chat(ctx context.Context, req ChatRequest, onDelta func(string)) (ChatStats, error) {
	select {
	case <-p.handle.Done():
		return ChatStats{}, errProcessExited
	default:
	}
	stats, err := streamChat(ctx, p.client, p.baseURL, p.key, req, onDelta)
	if err != nil {
		select {
		case <-p.handle.Done():
			return ChatStats{}, fmt.Errorf("%w: %v", errProcessExited, err)
		default:
		}
	}
	return stats, err
}

func (p *nativeProcess) GPUVerified() bool     { return p.gpu }
func (p *nativeProcess) Done() <-chan struct{} { return p.handle.Done() }

// Stop kills the child by its handle and waits for it. It is idempotent.
func (p *nativeProcess) Stop() error {
	p.once.Do(func() {
		_ = p.handle.Kill()
		select {
		case <-p.handle.Done():
		case <-time.After(stopWait):
			p.stopErr = fmt.Errorf("llama-server did not exit within %s", stopWait)
		}
		p.client.CloseIdleConnections()
	})
	return p.stopErr
}

// logTail returns the scrubbed tail of the child's log (tests and diagnostics).
func (p *nativeProcess) logTail() string { return truncateTail(security.Scrub(p.logs.String()), 2000) }
