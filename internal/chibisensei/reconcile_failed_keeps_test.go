package chibisensei

import (
	"context"
	"sort"
	"strings"
	"testing"
)

// lateFailure is a fixture whose trainer failed after it had written the adapter, the samples and a tuned GGUF
// (for example in the conversion): the status says failed, the manifest lists everything that exists.
func lateFailure(mutate func(*fakeRunOutputs)) fixtureOpts {
	var shape fakeRunOutputs
	return fixtureOpts{
		profile: "qwen35-0p8b",
		outputs: func(o *fakeRunOutputs) {
			if mutate != nil {
				mutate(o)
			}
			shape = *o
		},
		before: func(fx *runFixture) {
			files := fakeOutputs(shape)
			failed := shape
			failed.Failed, failed.Code, failed.Message = true, "gguf_failed", "the conversion failed"
			files[OutStatus] = fakeOutputs(failed)[OutStatus]
			delete(files, OutManifest)
			kinds := map[string]string{}
			for kind, name := range ManifestKindFile {
				if _, ok := files[name]; ok {
					kinds[name] = kind
				}
			}
			files[OutManifest] = fakeManifestJSON(shape, files, kinds)
			fx.outputs = files
			fx.f.SetOutputs(files)
		},
	}
}

func sortedKinds(fx *runFixture, r Run) []string {
	kinds := fx.artifactKinds(r)
	sort.Strings(kinds)
	return kinds
}

func hasWarn(t *testing.T, fx *runFixture, r Run, code string) bool {
	t.Helper()
	evs, err := fx.st.ListRunEvents(context.Background(), r.ID, 0, 1000)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range evs {
		if e.Kind == "warn" && strings.Contains(string(e.Data), `"code":"`+code+`"`) {
			return true
		}
	}
	return false
}

// A3b: a run that failed late keeps its samples, adapter and tuned GGUF, and still ends failed with the trainer's code.
func TestFailedRunKeepsAdapterSamplesAndTunedGGUF(t *testing.T) {
	fx := newRunFixture(t, lateFailure(func(o *fakeRunOutputs) { o.BaseGGUF = true }))
	r := fx.drive(nil)
	if r.State != RunFailed || r.ErrorCode != "gguf_failed" {
		t.Fatalf("run = %s %s %q", r.State, r.ErrorCode, r.Error)
	}
	want := []string{"adapter", "adapter_config", "eval_samples", "gguf_tuned", "metrics", "status"}
	if got := sortedKinds(fx, r); strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("kinds = %v, want %v (never the base GGUF)", got, want)
	}
	if _, found, _ := fx.st.GetReport(context.Background(), r.ID, "auto"); found {
		t.Error("a failed run has no report")
	}
}

// A3b: a kept file that fails its checksum is skipped with a warning; the end state does not change.
func TestFailedRunSkipsFileWithBadChecksum(t *testing.T) {
	fx := newRunFixture(t, lateFailure(func(o *fakeRunOutputs) { o.WrongSHA = OutAdapter }))
	r := fx.drive(nil)
	if r.State != RunFailed || r.ErrorCode != "gguf_failed" {
		t.Fatalf("run = %s %s %q", r.State, r.ErrorCode, r.Error)
	}
	want := []string{"adapter_config", "eval_samples", "gguf_tuned", "metrics", "status"}
	if got := sortedKinds(fx, r); strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("kinds = %v, want %v", got, want)
	}
	if !hasWarn(t, fx, r, "output_skipped") {
		t.Error("no output_skipped warning")
	}
}

// A3b: the tuned GGUF of a failed run gets the header check of a successful run; a wrong architecture is dropped.
func TestFailedRunDropsInvalidTunedGGUF(t *testing.T) {
	fx := newRunFixture(t, lateFailure(func(o *fakeRunOutputs) { o.Arch = "not-the-arch" }))
	r := fx.drive(nil)
	if r.State != RunFailed || r.ErrorCode != "gguf_failed" {
		t.Fatalf("run = %s %s %q", r.State, r.ErrorCode, r.Error)
	}
	for _, k := range fx.artifactKinds(r) {
		if k == "gguf_tuned" {
			t.Fatal("an invalid tuned GGUF was kept")
		}
	}
	if !hasWarn(t, fx, r, "output_skipped") {
		t.Error("no output_skipped warning")
	}
}

// A3b: without a manifest nothing but the status is known, as before.
func TestFailedRunWithoutManifestKeepsOnlyStatus(t *testing.T) {
	opts := lateFailure(nil)
	inner := opts.before
	opts.before = func(fx *runFixture) {
		inner(fx)
		delete(fx.outputs, OutManifest)
		fx.f.SetOutputs(fx.outputs)
	}
	fx := newRunFixture(t, opts)
	r := fx.drive(nil)
	if r.State != RunFailed || r.ErrorCode != "gguf_failed" {
		t.Fatalf("run = %s %s %q", r.State, r.ErrorCode, r.Error)
	}
	if got := sortedKinds(fx, r); strings.Join(got, ",") != "status" {
		t.Fatalf("kinds = %v, want only status", got)
	}
}
