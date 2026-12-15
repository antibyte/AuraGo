package localasr

import (
	"bufio"
	"context"
	_ "embed"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/llamacpp"
	"aurago/internal/onnxrt"
)

//go:embed probe.pcm
var sample []byte
var errRuntime = errors.New("runtime_failed")
var errGPU = errors.New("gpu_unavailable")
var errProbe = errors.New("self_test_failed")

type Device struct {
	Backend string `json:"backend"`
	ID      string `json:"id"`
	Name    string `json:"name"`
	Shared  bool   `json:"shared"`
}

var gpuLine = regexp.MustCompile(`ggml_vulkan: ([0-9]+) = ([^\r\n|]+) \| uma: ([01]) \|`)
var vendor = regexp.MustCompile(` \((?:Intel Corporation|NVIDIA|AMD|[A-Za-z0-9_ -]*[Dd]river|radv|anv)\)$`)

func vulkanDevices(log, mask string) []Device {
	var devices []Device
	seen := map[string]bool{}
	for _, v := range gpuLine.FindAllStringSubmatch(log, -1) {
		id := v[1]
		if mask != "" {
			ids := strings.Split(mask, ",")
			i, _ := strconv.Atoi(id)
			if i >= len(ids) {
				continue
			}
			id = strings.TrimSpace(ids[i])
		}
		if seen[id] {
			continue
		}
		seen[id] = true
		devices = append(devices, Device{"vulkan", id, vendor.ReplaceAllString(strings.TrimSpace(v[2]), ""), v[3] == "1"})
	}
	sort.SliceStable(devices, func(i, j int) bool { return !devices[i].Shared && devices[j].Shared })
	return devices
}

func threadCount(c config.LocalASRConfig) int {
	if c.CPUThreads > 0 {
		return c.CPUThreads
	}
	return min(6, runtime.GOMAXPROCS(0))
}

func command(root string, c config.LocalASRConfig, d Device, mode string) (*exec.Cmd, error) {
	exe, err := os.Executable()
	if err != nil {
		return nil, err
	}
	dir := runtimeDir(root, runtimeKey(d.Backend))
	if !filepath.IsAbs(root) || !dirOK(root) || !verified(dir, packages[runtimeKey(d.Backend)]) {
		return nil, errVerify
	}
	threads := strconv.Itoa(threadCount(c))
	cmd := exec.Command(exe, WorkerFlag, root, d.Backend, threads, mode)
	cmd.Dir = dir
	onnxrt.ConfigureWorkerCommand(cmd, dir)
	if d.Backend == "vulkan" && d.ID == "" && os.Getenv("GGML_VK_VISIBLE_DEVICES") != "" {
		cmd.Env = append(cmd.Env, "GGML_VK_VISIBLE_DEVICES="+os.Getenv("GGML_VK_VISIBLE_DEVICES"))
	}
	cmd.Env = append(cmd.Env, "OPENBLAS_NUM_THREADS="+threads, "OMP_NUM_THREADS="+threads)
	if d.Backend == "vulkan" && d.ID != "" {
		cmd.Env = append(cmd.Env, "GGML_VK_VISIBLE_DEVICES="+d.ID)
	}
	return cmd, nil
}
func enumerate(ctx context.Context, root string, c config.LocalASRConfig) []Device {
	cmd, err := command(root, c, Device{Backend: "vulkan"}, "devices")
	if err != nil {
		return nil
	}
	log := llamacpp.NewLogBuffer(32768)
	cmd.Stderr = log
	child, err := llamacpp.StartChild(cmd)
	if err != nil {
		return nil
	}
	select {
	case <-child.Done():
	case <-ctx.Done():
		child.Kill()
		<-child.Done()
		return nil
	}
	return vulkanDevices(log.String(), os.Getenv("GGML_VK_VISIBLE_DEVICES"))
}

type process struct {
	child *llamacpp.Child
	in    io.WriteCloser
	out   *bufio.Reader
}

func (p *process) stop() {
	p.in.Close()
	select {
	case <-p.child.Done():
	case <-time.After(750 * time.Millisecond):
		p.child.Kill()
		<-p.child.Done()
	}
}

func (p *process) exchange(ctx context.Context, pcm []byte, language string) (string, error) {
	var text string
	done := make(chan error, 1)
	go func() {
		if pcm != nil {
			var header [6]byte
			binary.LittleEndian.PutUint32(header[:4], uint32(len(pcm)))
			if language != "auto" {
				copy(header[4:], language)
			}
			if _, err := p.in.Write(header[:]); err != nil {
				done <- errRuntime
				return
			}
			if _, err := p.in.Write(pcm); err != nil {
				done <- errRuntime
				return
			}
		}
		line, err := p.out.ReadSlice('\n')
		if err != nil || json.Unmarshal(line, &text) != nil {
			done <- errRuntime
			return
		}
		done <- nil
	}()
	select {
	case <-ctx.Done():
		p.child.Kill()
		<-done
		return "", ctx.Err()
	case err := <-done:
		return text, err
	}
}
func (p *process) alive() bool {
	select {
	case <-p.child.Done():
		return false
	default:
		return true
	}
}

func startProcess(ctx context.Context, root string, c config.LocalASRConfig, d Device) (*process, error) {
	cmd, err := command(root, c, d, c.TranscriptMode)
	if err != nil {
		return nil, err
	}
	in, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		in.Close()
		return nil, err
	}
	log := llamacpp.NewLogBuffer(32768)
	cmd.Stderr = log
	child, err := llamacpp.StartChild(cmd)
	if err != nil {
		in.Close()
		out.Close()
		return nil, err
	}
	p := &process{child: child, in: in, out: bufio.NewReaderSize(out, 128<<10)}
	ready, err := p.exchange(ctx, nil, "")
	if err != nil || ready != "ready" {
		p.stop()
		return nil, errRuntime
	}
	// Never accept a silent CPU fallback in a GPU session. Read the actual
	// encoder backend, not just Vulkan's initial enumeration.
	expected := "backend " + map[string]string{"vulkan": "vulkan", "metal": "metal", "cpu": "cpu"}[d.Backend]
	transcript, err := p.exchange(ctx, sample, "en")
	confirmed := false
	for _, line := range strings.Split(strings.ToLower(log.String()), "\n") {
		if strings.Contains(line, "encoder ") && strings.Contains(line, ", "+expected) {
			confirmed = true
			break
		}
	}
	if !confirmed {
		p.stop()
		return nil, errGPU
	}
	if d.Backend == "vulkan" {
		devices := vulkanDevices(log.String(), "")
		if len(devices) != 1 || devices[0].Name != d.Name {
			p.stop()
			return nil, errGPU
		}
	}
	transcript = strings.ToLower(transcript)
	if err != nil || !(strings.Contains(transcript, "fox") || strings.Contains(transcript, "dog")) {
		p.stop()
		return nil, errProbe
	}
	return p, nil
}
