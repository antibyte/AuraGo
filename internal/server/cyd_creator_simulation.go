package server

import (
	"bufio"
	"bytes"
	"compress/zlib"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/cydcreator"
	"aurago/internal/dockerutil"
)

// The compiler image supplies a versioned simulator. Each execution gets
// a fresh container without the build cache, project, mounts or engine socket.
type cydSimulator struct {
	enabled      func(interactive bool) bool
	builder      *cydDockerBuilder
	allowNetwork func() bool
}

func (b *cydDockerBuilder) simulationSpec(image string, interactive bool) map[string]any {
	spec := b.containerSpec(image)
	host := spec["HostConfig"].(map[string]any)
	delete(host, "Mounts")
	host["Tmpfs"] = map[string]string{"/tmp": "rw,noexec,nosuid,nodev,size=64m,mode=1777"}
	host["AutoRemove"] = true
	host["PidsLimit"] = 64
	host["LogConfig"] = map[string]any{"Type": "none"}
	spec["WorkingDir"] = "/tmp"
	// The hard limit also removes orphans when AuraGo itself is killed.
	ttl := "200"
	if interactive {
		ttl = "1230"
	}
	spec["Cmd"] = []string{"sleep", ttl}
	spec["Labels"] = dockerutil.ManagedLabels(cydBuilderOwner, "cyd-creator", "simulator", b.fingerprint(image))
	return spec
}

var errSimProtocol = errors.New("invalid simulator response")

// The RGB panels can otherwise queue a megabyte of JSON per frame in Docker
// exec. Only the trusted board dimensions determine the decompression limit.
func unpackCYDFrame(packed []byte, size int) ([]byte, error) {
	src := bytes.NewReader(packed)
	z, err := zlib.NewReader(src)
	if err != nil {
		return nil, errSimProtocol
	}
	defer z.Close()
	pixels, err := io.ReadAll(io.LimitReader(z, int64(size)+1))
	if err != nil || len(pixels) != size || src.Len() != 0 {
		return nil, errSimProtocol
	}
	return pixels, nil
}

func (sim *cydSimulator) Run(ctx context.Context, q cydcreator.SimulationRequest, input <-chan cydcreator.SimulatorInput, emit func(cydcreator.SimulatorEvent) error) error {
	b := sim.builder
	if sim.enabled != nil {
		if !sim.enabled(q.Interactive) {
			return cydcreator.ErrSimulationUnsupported
		}
		watched, cancel := context.WithCancel(ctx)
		defer cancel()
		ctx = watched
		go func() {
			ticker := time.NewTicker(time.Second)
			defer ticker.Stop()
			for {
				select {
				case <-watched.Done():
					return
				case <-ticker.C:
					if !sim.enabled(q.Interactive) || b.dockerGate(watched) != "" || q.Target != "" && (sim.allowNetwork == nil || !sim.allowNetwork()) {
						cancel()
						return
					}
				}
			}
		}()
	}
	if b.dockerGate(ctx) != "" {
		return errors.New("Docker unavailable")
	}
	if q.Target != "" && (!q.Interactive || sim.allowNetwork == nil || !sim.allowNetwork() || !cydTargetAllowed(q.Target)) {
		return errCYDTarget
	}
	image, err := b.verifiedImage(ctx)
	if err != nil {
		return err
	}
	data, status, err := b.request(ctx, http.MethodPost, "/containers/create", b.simulationSpec(image, q.Interactive))
	if err != nil {
		return fmt.Errorf("create simulator: %w", err)
	}
	var ctr struct{ ID string }
	if status != http.StatusCreated || json.Unmarshal(data, &ctr) != nil || ctr.ID == "" {
		return fmt.Errorf("create simulator: HTTP %d", status)
	}
	defer b.discardContainer(ctr.ID)
	if err = b.startContainer(ctx, ctr.ID); err != nil {
		return err
	}
	// Older trusted images can still build. Report an explicit compatibility
	// warning instead of falsely classifying an absent runner as an app fault.
	const runner = `if test ! -f /opt/cyd-sim/run.py; then echo '{"type":"unsupported"}'; cat >/dev/null; else exec python3 -B /opt/cyd-sim/run.py; fi`
	data, status, err = b.request(ctx, http.MethodPost, "/containers/"+url.PathEscape(ctr.ID)+"/exec", map[string]any{
		"AttachStdin": true, "AttachStdout": true, "AttachStderr": true, "WorkingDir": "/tmp", "User": cydBuilderUser, "Cmd": []string{"/bin/sh", "-c", runner},
	})
	var exec struct{ ID string }
	if err != nil || status != http.StatusCreated || json.Unmarshal(data, &exec) != nil || exec.ID == "" {
		return fmt.Errorf("open simulator: HTTP %d", status)
	}
	stream, err := openCodeStudioExecStdinStream(ctx, b.docker, exec.ID)
	if err != nil {
		return fmt.Errorf("attach simulator: %w", err)
	}
	defer stream.Close()
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	stop := context.AfterFunc(ctx, func() { _ = stream.Close() })
	defer stop()
	rd, wr := io.Pipe()
	defer rd.Close()
	go func() { _ = wr.CloseWithError(demuxDockerStream(stream, wr, io.Discard)) }()
	var mu sync.Mutex
	send := func(value any) error {
		mu.Lock()
		defer mu.Unlock()
		return json.NewEncoder(stream).Encode(value)
	}
	var panel atomic.Pointer[cydPanel]
	ready := make(chan struct{})
	go func() {
		if send(map[string]any{"revision": cydcreator.SimRevision, "size": len(q.Image), "board": q.Board.ID, "interactive": q.Interactive, "setup": q.Setup, "target": q.Target}) != nil {
			cancel()
			return
		}
		if _, err := stream.Write(q.Image); err != nil {
			cancel()
			return
		}
		close(ready)
		for {
			select {
			case <-ctx.Done():
				return
			case event, ok := <-input:
				if !ok {
					cancel()
					return
				}
				event, ok = panel.Load().touch(event)
				if !ok {
					continue
				}
				if send(event) != nil {
					cancel()
					return
				}
			}
		}
	}()
	relay := cydSimRelay{target: q.Target, enabled: sim.allowNetwork, send: send}
	defer func() { cancel(); _ = stream.Close(); relay.close() }()
	scanner := bufio.NewScanner(rd)
	scanner.Buffer(make([]byte, 8192), 1100000)
	complete := false
	for scanner.Scan() {
		var ev cydcreator.SimulatorEvent
		if json.Unmarshal(scanner.Bytes(), &ev) != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			return errSimProtocol
		}
		switch ev.Type {
		case "unsupported":
			return cydcreator.ErrSimulationUnsupported
		case "frame", "frame_zlib":
			w, h := q.Board.Display.Width, q.Board.Display.Height
			if !q.Interactive || !((ev.Width == w && ev.Height == h) || (ev.Width == h && ev.Height == w)) {
				return errSimProtocol
			}
			if ev.Type == "frame_zlib" {
				ev.Pixels, err = unpackCYDFrame(ev.Pixels, w*h*2)
				if err != nil {
					return err
				}
				ev.Type = "frame"
			}
			if len(ev.Pixels) != w*h*2 {
				return errSimProtocol
			}
			if !panel.Load().frame(&ev) {
				continue
			}
		case "serial":
			if len(ev.Text) > 16384 {
				return errSimProtocol
			}
			if q.Interactive && panel.Load() == nil {
				if p := cydPanelFromBoot(q.Board, ev.Text); p != nil {
					panel.Store(p)
				} else if strings.Contains(ev.Text, "][I] boot complete,") {
					return cydcreator.ErrSimulationUnsupported
				}
			}
		case "complete":
			complete = true
		case "limitation":
		case "connect", "data", "disconnect":
			select {
			case <-ready:
			case <-ctx.Done():
				return ctx.Err()
			}
			if err = relay.handle(ctx, ev); err != nil {
				return err
			}
			continue
		default:
			return errSimProtocol
		}
		if err = emit(ev); err != nil {
			return err
		}
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err = scanner.Err(); err != nil {
		return fmt.Errorf("read simulator: %w", err)
	}
	if !complete {
		return io.ErrUnexpectedEOF
	}
	return nil
}
