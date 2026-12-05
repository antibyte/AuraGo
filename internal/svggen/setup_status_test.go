package svggen

import (
	"context"
	"errors"
	"testing"
	"time"

	"aurago/internal/llamacpp"
)

func TestSVGSetupReportsFailingPhaseAndRetry(t *testing.T) {
	var manager Manager
	dir := t.TempDir()
	if !manager.begin(dir, "installing") {
		t.Fatal("setup was not admitted")
	}
	manager.finishSetup(&runtimeSetupFailure{setupRuntime, "vulkan", llamacpp.ErrSVGPackageMissing})
	failed := manager.Status(dir)
	if failed.State != "setup_failed" || failed.Setup.Phase != "runtime" ||
		failed.Setup.Backend != "vulkan" || failed.Setup.Error != "runtime_package_missing" || !failed.Setup.RetryAt.IsZero() {
		t.Fatalf("unexpected missing-package status: %+v", failed)
	}
	if SetupRetryable(llamacpp.ErrSVGPackageMissing) || SetupRetryable(llamacpp.ErrSVGPlatform) {
		t.Fatal("non-recoverable failures are retryable")
	}
	if !manager.begin(dir, "installing") {
		t.Fatal("setup could not restart")
	}
	manager.finishSetup(&runtimeSetupFailure{setupRuntime, "cuda", &llamacpp.SVGPackageError{
		Asset: "svg-win-cuda-12.9-libs", Err: errors.New("private upstream error"),
	}})
	next := time.Now().Add(30 * time.Second)
	manager.SetSetupRetry(dir, next)
	failed = manager.Status(dir)
	if failed.Setup.Error != "runtime_package_failed" || failed.Setup.Asset != "svg-win-cuda-12.9-libs" ||
		!failed.Setup.RetryAt.Equal(next) {
		t.Fatalf("unexpected download status: %+v", failed)
	}
	if !manager.begin(dir, "installing") {
		t.Fatal("setup could not retry")
	}
	if retry := manager.Status(dir).Setup; retry.Error != "" || !retry.RetryAt.IsZero() || retry.Asset != "" {
		t.Fatalf("retry carried an old error: %+v", retry)
	}
	manager.finishSetup(context.Canceled)
	if cancelled := manager.Status(dir).Setup; cancelled.Phase != "waiting" || cancelled.Error != "" {
		t.Fatalf("cancellation published a setup failure: %+v", cancelled)
	}
}

func TestSVGSetupDistinguishesGPUFailure(t *testing.T) {
	for _, tt := range []struct {
		err  error
		want string
	}{
		{ErrRuntime, "gpu_probe_failed"},
		{context.DeadlineExceeded, "gpu_probe_timed_out"},
		{ErrVRAM, "vram_low"},
		{ErrVRAMBusy, "vram_busy"},
		{runtimeError(t.Context(), "vulkan", "error: out of memory", ErrRuntime), "vram_busy"},
	} {
		if got := setupErrorCode(tt.err, setupGPU); got != tt.want {
			t.Errorf("%v: %s, want %s", tt.err, got, tt.want)
		}
	}
}

func TestSVGConversionVRAMFailureReopensSetup(t *testing.T) {
	var manager Manager
	dir := t.TempDir()
	if !manager.begin(dir, "installing") {
		t.Fatal("setup was not admitted")
	}
	manager.finishSetup(nil)
	if !manager.begin(dir, "preparing") {
		t.Fatal("conversion was not admitted")
	}
	manager.status.Device = Device{Backend: "vulkan", Name: "AMD Radeon Graphics", TotalMiB: 8192, FreeMiB: 7}
	err := &runtimeSetupFailure{setupGPU, "vulkan", ErrVRAMBusy}
	manager.finishConversion(err)
	failed := manager.Status(dir)
	if manager.prepared || !manager.NeedsSetup(dir) || failed.State != "setup_failed" ||
		failed.Setup.Phase != setupGPU || failed.Setup.Backend != "vulkan" ||
		failed.Setup.Error != "vram_busy" || Code(err) != "vram_busy" || failed.Device.FreeMiB != 7 {
		t.Fatalf("conversion retained stale readiness: %+v", failed)
	}
	if !manager.begin(dir, "installing") {
		t.Fatal("setup could not retry")
	}
	manager.finishSetup(nil)
	if !manager.begin(dir, "preparing") {
		t.Fatal("conversion could not start after recovery")
	}
	manager.finishConversion(&runtimeSetupFailure{setupGPU, "vulkan", context.Canceled})
	if setup := manager.Status(dir).Setup; !manager.prepared || setup.Phase != setupReady || setup.Error != "" {
		t.Fatalf("user cancellation revoked readiness: %+v", setup)
	}
}
