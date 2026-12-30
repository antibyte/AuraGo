package server

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/desktop"
	"aurago/internal/tools"
)

func TestOpenSCADDockerAdapterUsesJobRootForBindValidation(t *testing.T) {
	t.Parallel()

	root := t.TempDir()
	cfg := desktop.Config{
		WorkspaceDir: filepath.Join(root, "desktop"),
		DataDir:      filepath.Join(root, "data"),
		DBPath:       filepath.Join(root, "virtual_desktop.db"),
	}

	codeAdapter := newCodeStudioDockerAdapter(cfg, nil)
	if codeAdapter.cfg.WorkspaceDir != cfg.WorkspaceDir {
		t.Fatalf("code studio WorkspaceDir = %q, want %q", codeAdapter.cfg.WorkspaceDir, cfg.WorkspaceDir)
	}

	openSCADAdapter := newOpenSCADDockerAdapter(cfg, nil)
	want := filepath.Join(cfg.DataDir, "openscad", "jobs")
	if openSCADAdapter.cfg.WorkspaceDir != want {
		t.Fatalf("openscad WorkspaceDir = %q, want %q", openSCADAdapter.cfg.WorkspaceDir, want)
	}
}

// The Code Studio workspace check compares the bind source with the host
// workspace path, so the adapter must see the full source even though the
// agent- and UI-facing docker inspect shortens bind sources.
func TestCodeStudioDockerAdapterRequiresInspectState(t *testing.T) {
	tools.ConfigureRuntimePermissions(tools.RuntimePermissions{DockerEnabled: true})
	t.Cleanup(tools.ClearRuntimePermissionsForTest)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/version":
			io.WriteString(w, `{"ApiVersion":"1.45"}`)
		case strings.HasSuffix(r.URL.Path, "/containers/incomplete/json"):
			io.WriteString(w, `{"Id":"abc","State":{"ExitCode":0}}`)
		case strings.HasSuffix(r.URL.Path, "/containers/missing-id/json"):
			io.WriteString(w, `{"State":{"Running":false}}`)
		default:
			io.WriteString(w, `{"Id":"abc","State":{"Running":false,"ExitCode":143}}`)
		}
	}))
	defer srv.Close()
	adapter := codeStudioDockerAdapter{cfg: tools.DockerConfig{Host: "tcp://" + strings.TrimPrefix(srv.URL, "http://")}}
	for _, name := range []string{"incomplete", "missing-id"} {
		if _, err := adapter.InspectContainer(t.Context(), name); err == nil {
			t.Errorf("%s inspect was accepted as a stopped container", name)
		}
	}
	if got, err := adapter.InspectContainer(t.Context(), "stopped"); err != nil || got.State.Running || got.State.ExitCode != 143 {
		t.Fatalf("explicitly stopped container: state=%+v err=%v", got.State, err)
	}
}

func TestCodeStudioDockerAdapterInspectKeepsBindSource(t *testing.T) {
	tools.ConfigureRuntimePermissions(tools.RuntimePermissions{DockerEnabled: true})
	t.Cleanup(tools.ClearRuntimePermissionsForTest)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/version" {
			io.WriteString(w, `{"ApiVersion":"1.45"}`)
			return
		}
		if !strings.HasSuffix(r.URL.Path, "/containers/code-studio/json") {
			t.Errorf("unexpected Docker request %s", r.URL.Path)
		}
		io.WriteString(w, `{"Id":"abc","Name":"/code-studio","State":{"Running":true,"Status":"running"},`+
			`"HostConfig":{"NetworkMode":"none","ReadonlyRootfs":true,"Tmpfs":{"/tmp":"rw,nosuid,size=256m"}},`+
			`"Config":{"Cmd":["sleep","infinity"],"Env":["HOME=/tmp","PATH=/usr/bin"]},`+
			`"Mounts":[{"Type":"bind","Source":"/home/aurago/workspace/code","Destination":"/workspace","RW":true},`+
			`{"Type":"tmpfs","Source":"","Destination":"/tmp"}]}`)
	}))
	defer srv.Close()

	adapter := codeStudioDockerAdapter{cfg: tools.DockerConfig{Host: "tcp://" + strings.TrimPrefix(srv.URL, "http://")}}
	inspect, err := adapter.InspectContainer(context.Background(), "code-studio")
	if err != nil {
		t.Fatalf("InspectContainer: %v", err)
	}
	if len(inspect.Mounts) != 2 || inspect.Mounts[0].Type != "bind" || inspect.Mounts[0].Source != "/home/aurago/workspace/code" || inspect.Mounts[0].Destination != "/workspace" {
		t.Fatalf("mounts = %+v, want the full workspace bind", inspect.Mounts)
	}
	if inspect.Mounts[1].Type != "tmpfs" || inspect.Mounts[1].Destination != "/tmp" {
		t.Fatalf("mounts = %+v, want the /tmp tmpfs kept", inspect.Mounts)
	}
	if !inspect.ReadonlyRootfs || inspect.Tmpfs["/tmp"] != "rw,nosuid,size=256m" || !strings.Contains(strings.Join(inspect.Env, "\n"), "HOME=/tmp") {
		t.Fatalf("hardening = readonly %v tmpfs %#v env %#v", inspect.ReadonlyRootfs, inspect.Tmpfs, inspect.Env)
	}
	if len(inspect.Cmd) != 2 || inspect.Cmd[0] != "sleep" || inspect.Cmd[1] != "infinity" {
		t.Fatalf("probe command = %q", inspect.Cmd)
	}
	if !inspect.State.Running {
		t.Fatalf("state = %+v, want running", inspect.State)
	}
	if inspect.NetworkMode != "none" {
		t.Fatalf("network mode = %q, want none", inspect.NetworkMode)
	}
}
