package llamacpp

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"

	"aurago/internal/onnxrt"
)

const svgCUDARelease = "https://github.com/NairoDorian/llama.cpp/releases/download/limn-engine-d7fe2c6/"

var svgCUDALibraries = onnxrt.AssetSpec{
	ID: "svg-win-cuda-12.9-libs", Kind: onnxrt.AssetZip,
	URL:  svgCUDARelease + "cudart-llama-bin-win-cuda-12.9-x64.zip",
	Size: 549_539_448, SHA256: "5a0804970759c117e3694450141449b2373832944fd3442a9570bd99090ebc56",
}

var svgCUDAEngines = map[string]struct {
	size   int64
	digest string
}{
	"maxwell":      {37026468, "7fe4f76465e0e30a6442470af0074f49a79cc1a5e28a9429448b4dbf994a8025"},
	"pascal":       {37105325, "0f0344acaea74cdc44a2068730ca657481a2316ce364a90a5b461591954e1866"},
	"volta":        {31524121, "ec062c309cf4f79738ff12be2f8f3238f4b6de78dec058f13b324883ef8e1e80"},
	"turing":       {36551201, "dfe9d4082f8704ec660c670af0fd7114b20bd8cef36a0697764d2d91b77d1ca3"},
	"ampere":       {57849110, "a654b1c7dc425dfa37843c9d0b424b1728dc7a0fc161c913ab1693971f4e8b5a"},
	"ada-hopper":   {58375413, "684994ba7cee4985b5eb4f330f69ab9825130c012b1d62f2175ed14d0a8a37ca"},
	"blackwell-dc": {65607077, "5be1ca40b8ad831cbfadef5ea6718caa25f5d8674e55296a254a5c173e8b62d8"},
	"blackwell":    {38672601, "f379d672b4848b38e8249c3a75df1f14cf935b3f0dc0e4e359b8fd88e63676a0"},
}

var svgCUDAFamilies = map[string]string{
	"5.0": "maxwell", "5.2": "maxwell", "6.0": "pascal", "6.1": "pascal", "7.0": "volta",
	"7.5": "turing", "8.0": "ampere", "8.6": "ampere", "8.9": "ada-hopper", "9.0": "ada-hopper",
	"10.0": "blackwell-dc", "10.3": "blackwell-dc", "12.0": "blackwell",
}

func svgCUDAEngine(family string) onnxrt.AssetSpec {
	pin := svgCUDAEngines[family]
	return onnxrt.AssetSpec{
		ID: "svg-win-cuda-12.9-" + family, Kind: onnxrt.AssetZip,
		URL:  svgCUDARelease + "llama-limn-engine-d7fe2c6-bin-win-cuda-12.9-" + family + "-x64.zip",
		Size: pin.size, SHA256: pin.digest,
	}
}

func windowsSVGCUDA() bool { return runtime.GOOS == "windows" && runtime.GOARCH == "amd64" }

func svgCUDAAvailable(dataDir string) bool {
	if !windowsSVGCUDA() || dataDir == "" {
		return false
	}
	root := svgRuntimeCache(dataDir)
	if _, err := os.Stat(filepath.Join(onnxrt.RuntimeDir(root, svgCUDALibraries), ".complete.json")); err != nil {
		return false
	}
	for family := range svgCUDAEngines {
		if _, err := os.Stat(filepath.Join(onnxrt.RuntimeDir(root, svgCUDAEngine(family)), ".complete.json")); err == nil {
			return true
		}
	}
	return false
}

func pickSVGCUDADevice(output string) (uuid, family string) {
	var bestFree int
	for _, line := range strings.Split(output, "\n") {
		fields := strings.Split(line, ",")
		if len(fields) != 4 {
			continue
		}
		id := strings.TrimSpace(fields[0])
		candidate := svgCUDAFamilies[strings.TrimSpace(fields[1])]
		total, totalErr := strconv.Atoi(strings.TrimSpace(fields[2]))
		free, freeErr := strconv.Atoi(strings.TrimSpace(fields[3]))
		if !strings.HasPrefix(id, "GPU-") || candidate == "" || totalErr != nil || freeErr != nil ||
			total < SVGMinimumVRAMMiB || free < SVGMinimumFreeMiB || free > total || free <= bestFree {
			continue
		}
		uuid, family, bestFree = id, candidate, free
	}
	return uuid, family
}

func svgCUDAExecutable(ctx context.Context, dataDir string, progress func(onnxrt.DownloadStatus)) (SVGRuntime, error) {
	if !windowsSVGCUDA() || dataDir == "" {
		return SVGRuntime{}, ErrPreparedRuntime
	}
	// Preserve an explicit host device mask. The family-specific packages need
	// a single device matched to the CUDA architecture in that package.
	if _, masked := os.LookupEnv("CUDA_VISIBLE_DEVICES"); masked {
		return SVGRuntime{}, ErrPreparedRuntime
	}
	output, err := shortCommand(ctx, "nvidia-smi", "--query-gpu=uuid,compute_cap,memory.total,memory.free", "--format=csv,noheader,nounits")
	if err != nil {
		return SVGRuntime{}, ErrPreparedRuntime
	}
	uuid, family := pickSVGCUDADevice(output)
	if family == "" {
		return SVGRuntime{}, ErrPreparedRuntime
	}
	engineDir, err := openSVGAsset(ctx, dataDir, svgCUDAEngine(family), progress)
	if err != nil {
		return SVGRuntime{}, err
	}
	libraryDir, err := openSVGAsset(ctx, dataDir, svgCUDALibraries, progress)
	if err != nil {
		return SVGRuntime{}, err
	}
	server, err := FindServer(engineDir)
	if err != nil {
		return SVGRuntime{}, ErrSVGPackageInvalid
	}
	return SVGRuntime{Path: server, LibraryDir: libraryDir, CUDADevice: uuid}, nil
}
