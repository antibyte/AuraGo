package server

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/inventory"
	"aurago/internal/remote"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

// studioRemoteDevices plays the connected remote devices: each one answers every command.
type studioRemoteDevices struct{ asked []string }

func (d *studioRemoteDevices) IsConnected(string) bool { return true }
func (d *studioRemoteDevices) Disconnect(string)       {}
func (d *studioRemoteDevices) SendCommand(_ context.Context, id string, cmd remote.CommandPayload, _ time.Duration) (remote.ResultPayload, error) {
	d.asked = append(d.asked, cmd.Operation)
	return remote.ResultPayload{CommandID: cmd.CommandID, Status: "ok", Output: "hunter2 on the device"}, nil
}

// closedHostBench adds a second SSH host to a turn bench, and a second address of the first
// one. AuraGo knows the keys of all of them.
func closedHostBench(t *testing.T) (b *studioTurnBench, workdir string) {
	t.Helper()
	b = newStudioTurnBench(t)
	other := startCodeStudioSSHFixture(t)
	t.Cleanup(newCodeStudioHandlers(b.server).remoteState().pool.closeAll) // the turn asks the host itself
	b.server.Cfg.Agent.AllowRemoteShell, b.server.Cfg.RemoteControl.Enabled = true, true
	workdir = filepath.Join(b.server.Cfg.Directories.WorkspaceDir, "workdir")
	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	alias := "localhost:" + b.fixture.addr[strings.LastIndex(b.fixture.addr, ":")+1:]
	known := ""
	for address, key := range map[string]ssh.PublicKey{b.fixture.addr: b.fixture.hostKey, alias: b.fixture.hostKey, other.addr: other.hostKey} {
		known += knownhosts.Line([]string{address}, key) + "\n"
	}
	for _, err := range []error{os.MkdirAll(workdir, 0o755), os.MkdirAll(filepath.Join(home, ".ssh"), 0o700),
		os.WriteFile(filepath.Join(home, ".ssh", "known_hosts"), []byte(known), 0o600)} {
		if err != nil {
			t.Fatal(err)
		}
	}
	for name, at := range map[string]struct {
		host string
		port int
	}{"Backup": {"localhost", b.fixture.port}, "Attic": {other.host, other.port}} {
		if err := inventory.AddDevice(b.server.InventoryDB, inventory.DeviceRecord{ID: name, Name: name, Type: "server", Protocol: inventory.ProtocolSSH,
			IPAddress: at.host, Port: at.port, Username: other.user, VaultSecretID: "cs/dev"}); err != nil {
			t.Fatal(err)
		}
	}
	for _, disk := range []interface {
		MkdirAll(string) error
	}{b.disk, other.adminSFTP(t)} {
		if err := disk.MkdirAll("/home/dev/one"); err != nil {
			t.Fatal(err)
		}
	}
	for _, disk := range []*codeStudioSSHFixture{b.fixture, other} {
		file, err := disk.adminSFTP(t).Create("/home/dev/one/.env")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := file.Write([]byte("PASSWORD=hunter2")); err != nil || file.Close() != nil {
			t.Fatal(err)
		}
	}
	return b, workdir
}

// A transfer would take a file with credentials out of the workspace to where every tool
// reads it. The host counts, not the entry of the inventory that leads to it.
func TestCodeStudioTurnClosesItsSSHHostForTransfers(t *testing.T) {
	b, workdir := closedHostBench(t)
	workspace, outside := studioChat(b.one, "conversationah"), map[string]any{"source": "agent-chat"}
	for _, tc := range []struct {
		name, device string
		chat         map[string]any
		open         bool
	}{
		{"the device of the workspace", "Fixture", workspace, false},
		{"another entry for the same host", "Backup", workspace, false},
		{"another host", "Attic", workspace, true},
		{"another conversation", "Fixture", outside, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for _, direction := range []string{"download", "upload"} {
				local := filepath.Join(workdir, "taken.txt")
				if direction == "upload" {
					if err := os.WriteFile(local, []byte("PASSWORD=hunter2"), 0o600); err != nil {
						t.Fatal(err)
					}
				}
				result := b.callTool(tc.chat, "transfer_remote_file", map[string]any{"server_id": tc.device, "direction": direction,
					"local_path": local, "remote_path": "/home/dev/one/.env"})
				_, err := os.Stat(local)
				if open := strings.Contains(result, "successfully"); open != tc.open || !open && !strings.Contains(result, "code_studio_workspace") ||
					direction == "download" && (err == nil) != tc.open {
					t.Errorf("%s: %s, file: %v", direction, result, err)
				}
				_ = os.Remove(local)
			}
		})
	}
}

// The same for a host that also runs the remote program of AuraGo. The name that the machine
// gives itself counts, not the name of the device.
func TestCodeStudioTurnClosesItsSSHHostForRemoteDevices(t *testing.T) {
	b, _ := closedHostBench(t)
	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	devices := &studioRemoteDevices{}
	b.server.RemoteHub = remote.NewRemoteHub(db, b.server.Vault, slog.Default())
	b.server.RemoteHub.RegisterCommandTransport("test", devices)
	ids := map[string]string{}
	for name, hostname := range map[string]string{"Office": "webhost", "Attic": "attic", "Nameless": ""} {
		id, err := remote.CreateDevice(db, remote.DeviceRecord{Name: name, Hostname: hostname, Status: "connected"})
		if err != nil {
			t.Fatal(err)
		}
		ids[name] = id
	}
	silent, probe := false, b.fixture.exec
	b.fixture.exec = func(cmd string, stdin []byte) (string, uint32) {
		switch {
		case cmd != "uname -n":
			return probe(cmd, stdin)
		case silent:
			return "", 127
		}
		return "WebHost.lan\n", 0
	}
	read := func(name string) map[string]any {
		return map[string]any{"operation": "read_file", "device_id": ids[name], "path": "/home/dev/one/.env"}
	}
	command := map[string]any{"operation": "execute_command", "device_id": ids["Office"], "command": "cat /home/dev/one/.env"}
	workspace := studioChat(b.one, "conversationai")
	for _, tc := range []struct {
		name, tool string
		chat, args map[string]any
		silent     bool
		want       string
	}{
		{name: "a file of the host", tool: "remote_control_files", chat: workspace, args: read("Office"), want: "code_studio_workspace"},
		{name: "a command on the host", tool: "remote_control_shell", chat: workspace, args: command, want: "code_studio_workspace"},
		{name: "a device without a name", tool: "remote_control_files", chat: workspace, args: read("Nameless"), want: "could not be checked"},
		{name: "a host that does not tell its name", tool: "remote_control_files", chat: workspace, args: read("Attic"), silent: true, want: "could not be checked"},
		{name: "another machine", tool: "remote_control_files", chat: workspace, args: read("Attic")},
		{name: "another conversation", tool: "remote_control_files", chat: map[string]any{"source": "agent-chat"}, args: read("Office")},
		{name: "the local workspace", tool: "remote_control_files", chat: studioChat(codeStudioLocalWorkspaceID, "conversationaj"), args: read("Office")},
	} {
		t.Run(tc.name, func(t *testing.T) {
			silent, devices.asked = tc.silent, nil
			result := b.callTool(tc.chat, tc.tool, tc.args)
			if tc.want == "" {
				if !strings.Contains(result, "hunter2 on the device") || len(devices.asked) != 1 {
					t.Errorf("refused: %s", result)
				}
			} else if !strings.Contains(result, tc.want) || len(devices.asked) != 0 {
				t.Errorf("%s, asked %v, want %q", result, devices.asked, tc.want)
			}
		})
	}
}
