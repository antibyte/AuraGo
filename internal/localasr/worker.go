package localasr

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"

	"aurago/internal/onnxrt"
	"github.com/ebitengine/purego"
)

const WorkerFlag = "--local-asr-worker"
const sampleRate = 16000
const maxFrame = 60 * sampleRate * 2

func libraryFile(lib string) string {
	switch runtime.GOOS {
	case "windows":
		return lib + ".dll"
	case "darwin":
		return "lib" + lib + ".1.dylib"
	default:
		return "lib" + lib + ".so.1"
	}
}

type nativeAPI struct {
	backend    func(string)
	open       func(string, string, *[12]int32) uintptr
	close      func(uintptr)
	mode       func(uintptr, string) int32
	transcribe func(uintptr, *float32, int32, string) uintptr
	count      func(uintptr) int32
	text       func(uintptr, int32) string
	free       func(uintptr)
}

func bind(lib *onnxrt.Library, symbols map[string]any) error {
	for name, fn := range symbols {
		addr, err := lib.Lookup(name)
		if err != nil {
			return err
		}
		purego.RegisterFunc(fn, addr)
	}
	return nil
}

// RunWorker dispatches only pinned native code. The child has no listener,
// credentials, model selection URLs or writable transcript files.
func RunWorker(args []string, in io.Reader, out, diagnostic io.Writer) int {
	if len(args) != 4 {
		return 2
	}
	root, backend := args[0], args[1]
	threads, e := strconv.Atoi(args[2])
	if e != nil || threads < 1 || threads > 64 || !filepath.IsAbs(root) || !dirOK(root) {
		return 2
	}
	switch backend {
	case "cpu", "vulkan", "metal":
	default:
		return 2
	}
	key := runtimeKey(backend)
	dir := runtimeDir(root, key)
	if !verified(dir, packages[key]) {
		return 3
	}
	if restrictLoader(dir) != nil {
		return 4
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if args[3] == "devices" && backend == "vulkan" {
		lib, err := onnxrt.OpenLibrary(filepath.Join(dir, libraryFile("ggml")))
		if err != nil {
			return 4
		}
		var count func() uintptr
		if bind(lib, map[string]any{"ggml_backend_dev_count": &count}) != nil {
			return 4
		}
		// The pinned ggml enumerator reports visible Vulkan IDs and UMA to stderr.
		fmt.Fprintln(out, count())
		return 0
	}
	if args[3] != "clean" && args[3] != "verbatim" {
		return 2
	}
	if !valid(modelPath(root), pin{Size: model.Size, SHA256: model.SHA256}) {
		return 3
	}
	lib, err := onnxrt.OpenLibrary(filepath.Join(dir, libraryFile("crispasr")))
	if err != nil {
		fmt.Fprintln(diagnostic, "library load failed")
		return 4
	}
	var a nativeAPI
	if err := bind(lib, map[string]any{
		"crispasr_set_gpu_backend":             &a.backend,
		"crispasr_session_open_with_params":    &a.open,
		"crispasr_session_set_transcript_mode": &a.mode,
		"crispasr_session_close":               &a.close,
		"crispasr_session_transcribe_lang":     &a.transcribe,
		"crispasr_session_result_n_segments":   &a.count,
		"crispasr_session_result_segment_text": &a.text,
		"crispasr_session_result_free":         &a.free,
	}); err != nil {
		fmt.Fprintln(diagnostic, "session ABI mismatch")
		return 4
	}
	// crispasr_open_params_v1 with ABI 2 and six reserved words.
	opts := [12]int32{2, int32(threads), 0, 1, 1, -1}
	if backend != "cpu" {
		opts[2] = 1
		a.backend(backend)
	}
	session := a.open(modelPath(root), "cohere_v2", &opts)
	if session == 0 {
		return 5
	}
	defer a.close(session)
	if a.mode(session, args[3]) != 0 {
		return 5
	}
	enc := json.NewEncoder(out)
	if enc.Encode("ready") != nil {
		return 6
	}
	r := bufio.NewReader(in)
	for {
		var hdr [6]byte
		if _, err := io.ReadFull(r, hdr[:]); err == io.EOF {
			return 0
		} else if err != nil {
			return 6
		}
		n := binary.LittleEndian.Uint32(hdr[:4])
		if n == 0 || n > maxFrame || n%2 != 0 {
			return 6
		}
		lang := string(hdr[4:])
		if lang == "\x00\x00" {
			lang = "auto"
		}
		buf := make([]byte, n)
		if _, err := io.ReadFull(r, buf); err != nil {
			return 6
		}
		samples := make([]float32, n/2)
		for i := range samples {
			samples[i] = float32(int16(binary.LittleEndian.Uint16(buf[2*i:]))) / 32768
		}
		result := a.transcribe(session, &samples[0], int32(len(samples)), lang)
		runtime.KeepAlive(samples)
		if result == 0 {
			return 7
		}
		var words []string
		for i, count := int32(0), a.count(result); i < count; i++ {
			words = append(words, a.text(result, i))
		}
		a.free(result)
		if enc.Encode(strings.TrimSpace(strings.Join(words, " "))) != nil {
			return 6
		}
	}
}
