package server

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"aurago/internal/dockerutil"
)

// codeStudioEngine reaches the Docker Engine for processes AuraGo has started: it looks
// at them, resizes and ends them. Unlike tools.DockerRequestContext it does not ask the
// runtime permissions. A switch to read-only or a disabled Docker integration revokes
// the runs, and ending them must still be possible then. Creating a process always asks.
type codeStudioEngine struct{ client *dockerutil.Client }

func newCodeStudioEngine(host string) *codeStudioEngine {
	return &codeStudioEngine{client: dockerutil.NewClient(host, 30*time.Second)}
}

func (e *codeStudioEngine) close() { e.client.CloseIdleConnections() }

// openExec starts an exec and returns its raw stream. A cancelled ctx aborts the start,
// also when the engine does not answer.
func (e *codeStudioEngine) openExec(ctx context.Context, execID string, tty bool) (*bufferedDockerRawConn, error) {
	version, err := e.client.APIVersion(ctx)
	if err != nil {
		return nil, err
	}
	conn, err := e.client.Dial(ctx)
	if err != nil {
		return nil, fmt.Errorf("connect to Docker engine: %w", err)
	}
	stop := context.AfterFunc(ctx, func() { _ = conn.Close() })
	defer stop()
	fail := func(err error) (*bufferedDockerRawConn, error) { _ = conn.Close(); return nil, err }
	body := fmt.Sprintf(`{"Detach":false,"Tty":%t}`, tty)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://localhost/v"+version+"/exec/"+url.PathEscape(execID)+"/start", strings.NewReader(body))
	if err != nil {
		return fail(fmt.Errorf("build docker exec start request: %w", err))
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Connection", "Upgrade")
	req.Header.Set("Upgrade", "tcp")
	if err := req.Write(conn); err != nil {
		return fail(fmt.Errorf("send docker exec start request: %w", err))
	}
	reader := bufio.NewReaderSize(conn, 32<<10)
	resp, err := http.ReadResponse(reader, req)
	if err != nil {
		return fail(fmt.Errorf("read docker exec start response: %w", err))
	}
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusSwitchingProtocols {
		detail, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fail(fmt.Errorf("docker exec start failed: HTTP %d %s", resp.StatusCode, strings.TrimSpace(string(detail))))
	}
	return &bufferedDockerRawConn{Conn: conn, reader: reader}, nil
}

func (e *codeStudioEngine) endProcesses(ctx context.Context, containerID string, request codeStudioEndRequest) (codeStudioLeft, error) {
	var created struct {
		ID string `json:"Id"`
	}
	payload := map[string]interface{}{"AttachStdout": true, "AttachStderr": true, "Cmd": request.argv(), "Tty": false, "User": "developer"}
	if _, err := e.client.DoJSON(ctx, http.MethodPost, "containers/"+url.PathEscape(containerID)+"/exec", payload, &created); err != nil {
		return codeStudioLeft{}, fmt.Errorf("create the end of code studio processes: %w", err)
	}
	stream, err := e.openExec(ctx, created.ID, false)
	if err != nil {
		return codeStudioLeft{}, err
	}
	defer stream.Close()
	stop := context.AfterFunc(ctx, func() { _ = stream.Close() })
	defer stop()
	output, err := readCodeStudioExecFrames(stream, 4096)
	if ctx.Err() != nil {
		return codeStudioLeft{}, fmt.Errorf("end code studio processes: %w", ctx.Err())
	}
	left, ok := parseCodeStudioEndGroup(output)
	if !ok {
		return codeStudioLeft{}, fmt.Errorf("end code studio processes: unexpected output %q (%v)", output, err)
	}
	return left, nil
}

type codeStudioExecState struct {
	Running  bool `json:"Running"`
	ExitCode *int `json:"ExitCode"`
}

func (e *codeStudioEngine) exec(ctx context.Context, execID string) (codeStudioExecState, int, error) {
	var state codeStudioExecState
	status, err := e.client.DoJSON(ctx, http.MethodGet, "exec/"+url.PathEscape(execID)+"/json", nil, &state)
	return state, status, err
}

type codeStudioContainerState struct {
	Running   bool   `json:"Running"`
	StartedAt string `json:"StartedAt"`
}

// container returns the state of a container; one that is gone does not run.
func (e *codeStudioEngine) container(ctx context.Context, containerID string) (codeStudioContainerState, error) {
	var inspect struct {
		State codeStudioContainerState `json:"State"`
	}
	status, err := e.client.DoJSON(ctx, http.MethodGet, "containers/"+url.PathEscape(containerID)+"/json", nil, &inspect)
	if status == http.StatusNotFound {
		return codeStudioContainerState{}, nil
	}
	return inspect.State, err
}
