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
		err    error
		device Device
		want   string
	}{
		{ErrRuntime, Device{}, "gpu_probe_failed"},
		{context.DeadlineExceeded, Device{}, "gpu_probe_timed_out"},
		{ErrVRAM, Device{TotalMiB: 4999, FreeMiB: 4500}, "vram_low"},
		{ErrVRAM, Device{TotalMiB: 5000, FreeMiB: 4499}, "vram_busy"},
	} {
		if got := setupErrorCode(tt.err, setupGPU, tt.device); got != tt.want {
			t.Errorf("%v on %+v: %s, want %s", tt.err, tt.device, got, tt.want)
		}
	}
}
