package wbapp

import (
	"context"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"runtime/debug"
	"slices"
	"time"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

const workerFlag = "--wasbas-action-worker-v1"

type execution struct {
	Image []byte
	Info  Info
	Input string
	Check bool
}
type frame struct {
	Job  *Request
	Done *Reply
}

var workers = make(chan struct{}, 4)

// Both the standalone binary and the IDE run the same interpreter helper.
// It accepts one bounded image via stdin. Only the parent owns credentials,
// storage roots and grants. There is no listener or general command facility.
func init() {
	if len(os.Args) == 2 && os.Args[1] == workerFlag {
		debug.SetMemoryLimit(96 << 20)
		debug.SetMaxStack(4 << 20)
		if runWorker(os.Stdin, os.Stdout) != nil {
			os.Exit(1)
		}
		os.Exit(0)
	}
}
func runWorker(in io.Reader, out io.Writer) error {
	dec := json.NewDecoder(io.LimitReader(in, 20<<20))
	enc := json.NewEncoder(out)
	var job execution
	if dec.Decode(&job) != nil {
		return denied
	}
	m, e := ir.DecodeImage(job.Image)
	if e != nil {
		return denied
	}
	if ok, _ := safeModule(m); !ok {
		return denied
	}
	if job.Check {
		verified := JSON(true)
		return enc.Encode(frame{Done: &verified})
	}
	response := Fail("action_failed")
	p := &interp.Platform{Mode: job.Info.Mode, User: job.Info.User, Role: job.Info.Role, Input: job.Input}
	p.Can = func(k string) bool { return slices.Contains(job.Info.Capabilities, k) }
	p.Call = func(op string, args []string) (string, string) {
		if op == "server_call" {
			if len(args) == 2 && args[0] == "response" && len(args[1]) <= 65536 && json.Valid([]byte(args[1])) {
				response = Reply{Value: args[1]}
			}
			return "", "reserved"
		}
		var answer Reply
		if enc.Encode(frame{Job: &Request{Op: op, Args: args}}) != nil || dec.Decode(&answer) != nil {
			return "", "cancelled"
		}
		return answer.Value, answer.Error
	}
	result := interp.Run(context.Background(), m, interp.Options{Platform: p, MaxSteps: 1000000, MaxDepth: 128, MaxHeap: 16 << 20, MaxOutput: 4096, Timeout: 15 * time.Second})
	if result.Stop != interp.StopDone {
		response = Fail(string(result.Stop))
	}
	return enc.Encode(frame{Done: &response})
}

func (a Action) Run(ctx context.Context, info Info, payload string, call func(context.Context, Request) Reply) Reply {
	if len(a.Image) == 0 || !a.accepts(payload) {
		return Fail("invalid_input")
	}
	return a.worker(ctx, info, payload, call, false)
}

// Verify checks every private program before opening a listener. Only the
// limited child decodes the graph and runs IR verification. No code executes.
func (a Action) Verify(ctx context.Context) bool {
	result := a.worker(ctx, Info{}, "", nil, true)
	return result.Error == "" && result.Value == "true"
}

func (a Action) worker(ctx context.Context, info Info, payload string, call func(context.Context, Request) Reply, check bool) Reply {
	select {
	case workers <- struct{}{}:
		defer func() { <-workers }()
	default:
		return Fail("busy")
	}
	exe, e := os.Executable()
	if e != nil {
		return Fail("worker_failed")
	}
	ctx, cancel := context.WithTimeout(ctx, 16*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, exe, workerFlag)
	cmd.Env = []string{"GOMAXPROCS=1"}
	if root := os.Getenv("SystemRoot"); root != "" {
		cmd.Env = append(cmd.Env, "SystemRoot="+root)
	}
	cmd.Dir = os.TempDir()
	input, e := cmd.StdinPipe()
	if e != nil {
		return Fail("worker_failed")
	}
	defer input.Close()
	output, e := cmd.StdoutPipe()
	if e != nil {
		return Fail("worker_failed")
	}
	defer output.Close()
	if cmd.Start() != nil {
		return Fail("worker_failed")
	}
	defer func() { cancel(); cmd.Wait() }()
	dec := json.NewDecoder(io.LimitReader(output, 8<<20))
	enc := json.NewEncoder(input)
	var caps []string
	for _, c := range a.Grants {
		if slices.Contains(info.Capabilities, c) {
			caps = append(caps, c)
		}
	}
	info.Capabilities = caps
	if enc.Encode(execution{a.Image, info, payload, check}) != nil {
		return Fail("worker_failed")
	}
	for i := 0; i <= 64; i++ {
		var f frame
		if dec.Decode(&f) != nil || ctx.Err() != nil {
			return Fail("worker_failed")
		}
		if f.Done != nil {
			if f.Done.Error != "" || len(f.Done.Value) > 65536 || !json.Valid([]byte(f.Done.Value)) {
				return Fail("action_failed")
			}
			return *f.Done
		}
		if check || call == nil || f.Job == nil || f.Job.Op == "server_call" || f.Job.Capability() == "" || !slices.Contains(caps, f.Job.Capability()) {
			return Fail("denied")
		}
		if enc.Encode(call(ctx, *f.Job)) != nil {
			return Fail("worker_failed")
		}
	}
	return Fail("limit")
}
