package llamacpp

import (
	"context"
	"errors"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"

	"aurago/internal/onnxrt"
)

// Native releases bind their optional packages to the release binary.
var (
	svgRuntimeRelease       string
	svgRuntimeWindowsVulkan string // size:sha256
	svgRuntimeLinuxVulkan   string // size:sha256
)

// Builds without a release archive download the same source revision from the runtime prerelease.
const (
	svgRuntimePrerelease    = "svg-runtime-d7fe2c6-v1"
	svgPrereleaseWindowsPin = "22723590:f7178e178ac9bc72617ee761ded182ae723becdbe1e4471e4eb0a87b45830100"
	svgPrereleaseLinuxPin   = "16768365:080a13651e86a0d056239b1509693fce9e9bd72ea7ff3d93f7b9504798e61564"
)

var svgReleaseTag = regexp.MustCompile(`^v[0-9][0-9A-Za-z._-]*$`)

var (
	ErrSVGPlatform       = errors.New("svg runtime platform unsupported")
	ErrSVGPackageMissing = errors.New("svg runtime package not bound to this build")
	ErrSVGPackageInvalid = errors.New("invalid svg runtime package receipt")
)

// SVGPackageError identifies the pinned component whose download or
// verification failed. Status APIs expose the asset identifier separately.
type SVGPackageError struct {
	Asset string
	Err   error
}

func (e *SVGPackageError) Error() string { return e.Err.Error() }
func (e *SVGPackageError) Unwrap() error { return e.Err }

const (
	SVGMinimumVRAMMiB = 5000 // The driver can reserve part of a 5120 MiB card.
	SVGMinimumFreeMiB = 4500
)

type SVGRuntime struct {
	Path       string
	LibraryDir string
	CUDADevice string
}

func svgVulkanAsset(goos, goarch, release, windows, linux string) (onnxrt.AssetSpec, bool) {
	if goarch != "amd64" || (release != svgRuntimePrerelease && !svgReleaseTag.MatchString(release)) {
		return onnxrt.AssetSpec{}, false
	}
	var pin string
	switch goos {
	case "windows":
		pin = windows
	case "linux":
		pin = linux
	default:
		return onnxrt.AssetSpec{}, false
	}
	length, digest, ok := strings.Cut(pin, ":")
	size, err := strconv.ParseInt(length, 10, 64)
	if !ok || err != nil || len(digest) != 64 {
		return onnxrt.AssetSpec{}, false
	}
	spec := onnxrt.AssetSpec{
		ID: "svg-vulkan-" + digest[:16], Kind: onnxrt.AssetZip,
		URL:  "https://github.com/antibyte/AuraGo/releases/download/" + release + "/svg-runtime-" + goos + "-amd64.zip",
		Size: size, SHA256: digest,
	}
	return spec, onnxrt.ValidateAssetSpec(spec) == nil
}

func installedSVGAsset(backend string) (onnxrt.AssetSpec, bool) {
	if backend != "vulkan" {
		return onnxrt.AssetSpec{}, false
	}
	if spec, ok := svgVulkanAsset(runtime.GOOS, runtime.GOARCH, svgRuntimeRelease, svgRuntimeWindowsVulkan, svgRuntimeLinuxVulkan); ok {
		return spec, true
	}
	return svgVulkanAsset(runtime.GOOS, runtime.GOARCH, svgRuntimePrerelease, svgPrereleaseWindowsPin, svgPrereleaseLinuxPin)
}

func svgRuntimeCache(dataDir string) string {
	return filepath.Join(dataDir, "runtime", "llama.cpp", PreparedCommit, "managed")
}

// SVGServerPresent is the inexpensive status check. Execution also verifies
// the package and its extracted files.
func SVGServerPresent(dataDir, backend string) bool {
	if _, err := PreparedServer(dataDir, backend, false); err == nil {
		return true
	}
	if backend == "cuda" {
		return svgCUDAAvailable(dataDir)
	}
	spec, ok := installedSVGAsset(backend)
	if !ok || dataDir == "" {
		return false
	}
	_, err := checkedPreparedServer(onnxrt.RuntimeDir(svgRuntimeCache(dataDir), spec), backend, false)
	return err == nil
}

// SVGServer reuses a prepared build or opens the pinned native package.
// Only the background setup caller supplies progress and can download it.
func SVGServer(ctx context.Context, dataDir, backend string, progress func(onnxrt.DownloadStatus)) (SVGRuntime, error) {
	if path, err := PreparedServer(dataDir, backend, true); err == nil {
		return SVGRuntime{Path: path}, nil
	}
	if backend == "cuda" {
		return svgCUDAExecutable(ctx, dataDir, progress)
	}
	spec, ok := installedSVGAsset(backend)
	if !ok || dataDir == "" {
		if progress != nil && backend == "vulkan" && dataDir != "" {
			if runtime.GOARCH != "amd64" || (runtime.GOOS != "linux" && runtime.GOOS != "windows") {
				return SVGRuntime{}, ErrSVGPlatform
			}
			if _, err := PreparedServer(dataDir, backend, false); err == nil {
				return SVGRuntime{}, ErrSVGPackageInvalid
			}
			return SVGRuntime{}, ErrSVGPackageMissing
		}
		return SVGRuntime{}, ErrPreparedRuntime
	}
	dir, err := openSVGAsset(ctx, dataDir, spec, progress)
	if err != nil {
		return SVGRuntime{}, err
	}
	path, err := checkedPreparedServer(dir, backend, true)
	if err != nil {
		return SVGRuntime{}, ErrSVGPackageInvalid
	}
	return SVGRuntime{Path: path}, nil
}

func openSVGAsset(ctx context.Context, dataDir string, spec onnxrt.AssetSpec, progress func(onnxrt.DownloadStatus)) (string, error) {
	cache := onnxrt.NewAssetCache(svgRuntimeCache(dataDir), "AuraGo/svg-generator", progress)
	if dir, err := cache.VerifyRuntime(ctx, spec); err == nil {
		return dir, nil
	}
	if progress == nil {
		return "", ErrPreparedRuntime
	}
	dir, err := cache.EnsureRuntime(ctx, spec)
	if err != nil {
		return "", &SVGPackageError{Asset: spec.ID, Err: err}
	}
	return dir, nil
}
