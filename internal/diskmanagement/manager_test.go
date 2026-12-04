package diskmanagement

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

type testHost struct {
	volume Volume
	fail   error
	calls  int
}

func (h *testHost) inventory(context.Context, HostConfig, bool) ([]Disk, error) {
	return []Disk{{Volumes: []Volume{h.volume}}}, nil
}

func (h *testHost) attach(_ context.Context, _ Volume, target string, write bool) error {
	h.calls++
	if h.fail != nil {
		return h.fail
	}
	h.volume.Paths = []MountPath{{Path: target, HostProof: "owned", FileProof: "filesystem", ReadOnly: !write}}
	return nil
}

func (h *testHost) detach(_ context.Context, _ Volume, _ MountPath) error {
	h.calls++
	if h.fail != nil {
		return h.fail
	}
	h.volume.Paths = nil
	return nil
}

func TestDiskAssignments(t *testing.T) {
	ctx := t.Context()
	cfg := HostConfig{MountRoot: t.TempDir()}
	file := filepath.Join(t.TempDir(), "mounts.json")
	manager, err := OpenManager(cfg, file)
	if err != nil {
		t.Fatal(err)
	}
	backend := &testHost{volume: Volume{ID: "volume", Name: "USB", Supported: true, Auto: true}}
	manager.backend = backend
	params := Assignment{Label: "USB", VolumeID: "volume", Kind: "folder", Target: "usb", Show: true, Write: true, AutoMount: true}
	call := func(req Request, want error) Reply {
		t.Helper()
		reply, err := manager.Call(ctx, req)
		if !errors.Is(err, want) {
			t.Fatalf("%s: %v, want %v", req.Action, err, want)
		}
		return reply
	}
	backend.volume.Protected = true
	call(Request{Action: "create", Assignment: params}, Protected)
	backend.volume.Protected = false
	invalid := params
	invalid.Target = "../host"
	call(Request{Action: "create", Assignment: invalid}, Invalid)
	created := call(Request{Action: "create", Assignment: params}, nil).Mount
	call(Request{Action: "mount", ID: created.ID, Revision: created.Revision + 1}, Conflict)
	mounted := call(Request{Action: "mount", ID: created.ID, Revision: created.Revision}, nil).Mount
	if mounted.Status != "mounted" || !mounted.Writable || backend.calls != 1 {
		t.Fatalf("unexpected mount result: %#v", mounted)
	}
	again := call(Request{Action: "mount", ID: mounted.ID, Revision: mounted.Revision}, nil)
	if again.Mount.Status != "mounted" || backend.calls != 1 {
		t.Fatal("duplicate mount called the OS")
	}
	if access := call(Request{Action: "files", ID: mounted.ID}, nil).Files; !access.Write || access.Proof != "filesystem" {
		t.Fatalf("unexpected file access: %#v", access)
	}
	manager, err = OpenManager(cfg, file)
	if err != nil {
		t.Fatal(err)
	}
	manager.backend = backend
	if restored := call(Request{Action: "snapshot"}, nil).Snapshot.Mounts[0]; restored.Status != "mounted" || !restored.AutoMount {
		t.Fatalf("lost assignment after restart: %#v", restored)
	}
	backend.volume.Paths[0].HostProof = "replaced"
	call(Request{Action: "unmount", ID: mounted.ID, Revision: mounted.Revision}, Conflict)
	call(Request{Action: "files", ID: mounted.ID}, Unavailable)
	backend.volume.Paths[0].HostProof = "owned"
	backend.fail = Busy
	call(Request{Action: "unmount", ID: mounted.ID, Revision: mounted.Revision}, Busy)
	retry := call(Request{Action: "snapshot"}, nil).Snapshot.Mounts[0]
	if retry.Status != "mounted" || retry.Result != string(Busy) {
		t.Fatalf("busy state lost the live mount: %#v", retry)
	}
	backend.fail = nil
	call(Request{Action: "unmount", ID: retry.ID, Revision: retry.Revision}, nil)
	call(Request{Action: "files", ID: retry.ID}, Unavailable)
}

func TestDiskExistingMountPreservesHostPath(t *testing.T) {
	target := filepath.Join(t.TempDir(), "disk")
	if err := os.Mkdir(target, 0700); err != nil {
		t.Fatal(err)
	}
	m, err := OpenManager(HostConfig{MountRoot: filepath.Dir(target)}, filepath.Join(t.TempDir(), "state.json"))
	if err != nil {
		t.Fatal(err)
	}
	backend := &testHost{volume: Volume{ID: "volume", Supported: true, Paths: []MountPath{
		{Path: target, CanShare: true, HostProof: "external", FileProof: "filesystem"},
	}}}
	m.backend = backend
	params := Assignment{Label: "Data", VolumeID: "volume", Kind: "existing", Target: target, Show: true}
	result, err := m.Call(t.Context(), Request{Action: "create", Assignment: params})
	if err != nil || result.Mount.Status != "mounted" || result.Mount.Writable {
		t.Fatalf("share existing mount: %#v %v", result, err)
	}
	req := Request{Action: "unmount", ID: result.Mount.ID, Revision: result.Mount.Revision}
	if _, err := m.Call(t.Context(), req); !errors.Is(err, Protected) {
		t.Fatalf("unmount of existing mount: %v", err)
	}
	req.Action = "delete"
	if _, err := m.Call(t.Context(), req); err != nil || backend.calls != 0 {
		t.Fatalf("remove share queried host mutation: %v (%d calls)", err, backend.calls)
	}
}

func TestDiskNativeInventory(t *testing.T) {
	if !Supported() || os.Getenv("AURAGO_RUN_DISK_INVENTORY") != "1" {
		t.Skip("opt in to read-only inventory of this host")
	}
	disks, err := (nativeBackend{}).inventory(t.Context(), HostConfig{}, false)
	if err != nil {
		t.Fatal(err)
	}
	for _, disk := range disks {
		if len(disk.Volumes) != 0 {
			return
		}
	}
	t.Fatal("the native inventory returned no volumes")
}
