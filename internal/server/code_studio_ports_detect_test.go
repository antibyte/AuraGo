package server

import (
	"context"
	"encoding/binary"
	"fmt"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"testing"
	"time"
)

// portsTestRow prints a listening socket the way /proc/net/tcp and tcp6 do.
func portsTestRow(address string, port, uid, inode int) string {
	var hexed strings.Builder
	raw := netip.MustParseAddr(address).AsSlice()
	for word := range slices.Chunk(raw, 4) {
		fmt.Fprintf(&hexed, "%08X", binary.LittleEndian.Uint32(word))
	}
	return fmt.Sprintf("  12: %s:%04X %s:0000 0A 00000000:00000000 00:00000000 00000000  %d        0 %d 1 0000000000000000 100 0 0 10 0",
		hexed.String(), port, strings.Repeat("0", len(hexed.String())), uid, inode)
}

func portsTestOutput(lines ...string) string {
	return "Welcome to host!\n[aurago-ports 1000]\n" + strings.Join(lines, "\n") + "\n[aurago-ports end]\n"
}

func TestParseCodeStudioListenRow(t *testing.T) {
	const tail = " 00000000:00000000 00:00000000 00000000  1000        0 44011 1 0000000000000000 100 0 0 10 0"
	for _, test := range []struct{ name, row, want string }{
		{"loopback", "   0: 0100007F:1435 00000000:0000 0A" + tail, "127.0.0.1:5173"},
		{"every address", "   1: 00000000:0050 00000000:0000 0A" + tail, "0.0.0.0:80"},
		{"container address", "   2: 020011AC:FFFF 00000000:0000 0A" + tail, "172.17.0.2:65535"},
		{"loopback 6", "   0: 00000000000000000000000001000000:0BB8 00000000000000000000000000000000:0000 0A" + tail, "[::1]:3000"},
		{"every address 6", "   0: 00000000000000000000000000000000:0BB8 00000000000000000000000000000000:0000 0A" + tail, "[::]:3000"},
		{"mapped", "   0: 0000000000000000FFFF00000100007F:0BB8 00000000000000000000000000000000:0000 0A" + tail, "127.0.0.1:3000"},
		{"global 6", "   0: B80D0120000000000000000001000000:0BB8 00000000000000000000000000000000:0000 0A" + tail, "[2001:db8::1]:3000"},
		{"connected", "   3: 0100007F:1435 0100007F:E000 01" + tail, ""},
		{"title", "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode", ""},
		{"port zero", "   0: 0100007F:0000 00000000:0000 0A" + tail, ""},
		{"short address", "   0: 01007F:0050 00000000:0000 0A" + tail, ""},
		{"no number", "   0: 0100007F:XY 00000000:0000 0A" + tail, ""},
		{"cut off", "   0: 0100007F:1435 00000000:0000 0A 00000000:0000", ""},
		{"empty", "", ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			got := ""
			if l, ok := parseCodeStudioListenRow(test.row); ok {
				got = netip.AddrPortFrom(l.address, uint16(l.port)).String()
				if l.uid != 1000 || l.inode != "44011" {
					t.Errorf("uid %d, inode %s", l.uid, l.inode)
				}
			}
			if got != test.want {
				t.Errorf("got %q, want %q", got, test.want)
			}
		})
	}
}

func portsTestTag(t *testing.T, kind codeStudioProcessKind) codeStudioProcessTag {
	t.Helper()
	tag, err := newCodeStudioProcessTag(kind)
	if err != nil {
		t.Fatal(err)
	}
	return tag
}

func TestCodeStudioPortsOfAContainer(t *testing.T) {
	run, dap, tun := portsTestTag(t, codeStudioProcessRun), portsTestTag(t, codeStudioProcessDAP), portsTestTag(t, codeStudioProcessTunnel)
	old := run
	old.Boot = strings.Repeat("a", 32)
	docker := &recordingCodeStudioDockerAPI{results: []codeStudioExecResult{{Output: portsTestOutput(
		portsTestRow("127.0.0.1", 5173, 1000, 10),
		portsTestRow("0.0.0.0", 8000, 1000, 11),
		portsTestRow("::", 3000, 1000, 12),
		portsTestRow("0.0.0.0", 22, 0, 13), // of root: nobody may look at its owner
		portsTestRow("127.0.0.11", 41000, 0, 14),
		portsTestRow("127.0.0.1", 40001, 1000, 15), // a debugger
		portsTestRow("127.0.0.1", 9000, 1000, 16),  // the program it debugs
		portsTestRow("127.0.0.1", 40002, 1000, 17), // a language server
		portsTestRow("127.0.0.1", 40003, 1000, 18), // a tunnel
		portsTestRow("127.0.0.1", 7000, 1000, 19),
		portsTestRow("::1", 7000, 1000, 20),
		portsTestRow("172.17.0.2", 7100, 1000, 21),
		"p 200 - - - gunicorn", "f 200 11",
		"p 100 - - - gunicorn: master", "f 100 11",
		"p 300 "+run.String()+" - - MainThread", "f 300 10",
		"p 90 "+old.String()+" - - next-server (v1", "f 90 12",
		"p 400 "+dap.String()+" - - dlv", "f 400 15",
		"p 401 "+dap.String()+" - - __debug_bin", "f 401 16",
		"p 402 - lsp - gopls", "f 402 17",
		"p 403 "+tun.String()+" - - python3", "f 403 18",
		"p 500 nonsense - - a\x1b[31mb", "f 500 19", "f 500 20",
		"p 600 - - - own-ip", "f 600 21",
	)}}}
	b := &codeStudioLocalBackend{h: codeStudioHandlers{docker: docker}, containerID: "c1"}
	ports, err := b.ListenPorts(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, p := range ports {
		got = append(got, fmt.Sprintf("%d %v %d %s run=%t internal=%t hosts=%v", p.Port, p.Addresses, p.PID, p.Process, p.RunID == run.Nonce, p.Internal, p.Hosts))
		if p.RunID != "" && p.RunID != run.Nonce {
			t.Errorf("port %d belongs to run %q", p.Port, p.RunID)
		}
	}
	want := []string{
		"22 [0.0.0.0] 0  run=false internal=false hosts=[127.0.0.1]",
		"3000 [::] 90 next-server (v1 run=false internal=false hosts=[::1 127.0.0.1]",
		"5173 [127.0.0.1] 300 node run=true internal=false hosts=[127.0.0.1]",
		"7000 [127.0.0.1 ::1] 500 a[31mb run=false internal=false hosts=[127.0.0.1 ::1]",
		"7100 [172.17.0.2] 600 own-ip run=false internal=false hosts=[]",
		"8000 [0.0.0.0] 100 gunicorn: master run=false internal=false hosts=[127.0.0.1]",
		"9000 [127.0.0.1] 401 __debug_bin run=false internal=false hosts=[127.0.0.1]",
		"40001 [127.0.0.1] 400 dlv run=false internal=true hosts=[127.0.0.1]",
		"40002 [127.0.0.1] 402 gopls run=false internal=true hosts=[127.0.0.1]",
		"40003 [127.0.0.1] 403 python3 run=false internal=true hosts=[127.0.0.1]",
	}
	if !slices.Equal(got, want) {
		t.Errorf("ports:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	if argv := docker.commands[0]; argv[len(argv)-3] != codeStudioPortsAll {
		t.Errorf("argv = %q", argv)
	}
}

func TestCodeStudioPortsOfAnSSHHost(t *testing.T) {
	run := portsTestTag(t, codeStudioProcessRun)
	f := startCodeStudioSSHFixture(t)
	b, _ := newCodeStudioTestSSHBackend(t, f, "/srv/app")
	f.exec = func(cmd string, _ []byte) (string, uint32) {
		if !strings.Contains(cmd, "aurago-ports") {
			return "", 1
		}
		return portsTestOutput(
			portsTestRow("127.0.0.1", 5432, 1000, 10),
			portsTestRow("127.0.0.1", 5433, 1000, 11),
			portsTestRow("127.0.0.1", 6379, 1000, 12),
			portsTestRow("127.0.0.1", 5173, 1000, 13),
			portsTestRow("0.0.0.0", 8000, 1000, 14),
			portsTestRow("127.0.0.1", 3306, 0, 15), // of another user, although it says it is inside
			portsTestRow("127.0.0.1", 9100, 1000, 16),
			portsTestRow("127.0.0.1", 3000, 0, 17), // a database on 127.0.0.1 ...
			portsTestRow("::", 3000, 1000, 18),     // ... and the workspace on the same port, IPv6 only
			portsTestRow("127.0.0.1", 4000, 1000, 19),
			portsTestRow("127.0.0.1", 4001, 1000, 20),
			"p 10 - - - postgres", "f 10 10",
			"p 11 - - in postgres", "f 11 11", // its data folder is in the workspace
			"p 12 "+run.String()+" - - redis-server", "f 12 12", // started by the user from the studio
			"p 13 - - in node", "f 13 13",
			"p 14 "+run.String()+" - - python3", "f 14 14",
			"p 15 - - in mysqld", "f 15 15",
			"p 18 - - in node", "f 18 18",
			"p 19 ~"+run.String()+" - - node", "f 19 19", // of another workspace with the same account
			"p 20 ~"+run.String()+" - in node", "f 20 20", // the same, in a folder of this one
		), 0
	}
	ports, err := b.ListenPorts(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, p := range ports {
		got = append(got, fmt.Sprintf("%d %v", p.Port, p.Hosts))
		if (p.RunID == run.Nonce) != (p.Port == 6379 || p.Port == 8000) {
			t.Errorf("port %d has the run %q", p.Port, p.RunID)
		}
	}
	if want := []string{"3000 [::1]", "4001 [127.0.0.1]", "5173 [127.0.0.1]", "6379 [127.0.0.1]", "8000 [127.0.0.1]"}; !slices.Equal(got, want) {
		t.Errorf("offered ports = %q, want %q", got, want)
	}
	if last := f.lastExec(); !strings.Contains(last, codeStudioPortsOwn) || !strings.Contains(last, "/srv/app") || !strings.Contains(last, b.rec.ID) || b.rec.ID == "" {
		t.Errorf("command = %s", last)
	}
	if strings.Contains(codeStudioPortsScript, `\\`) {
		t.Error("fish changes backslash pairs")
	}
}

func TestCodeStudioPortsRefusals(t *testing.T) {
	for _, test := range []struct {
		name, output, code string
		status             int
	}{
		{"no Linux", "[aurago-ports unsupported]\n", "ports_unsupported", http.StatusConflict},
		{"nothing", "", "ports_unavailable", http.StatusBadGateway},
		{"cut off", "[aurago-ports 1000]\n" + portsTestRow("127.0.0.1", 80, 1, 1) + "\n", "ports_unavailable", http.StatusBadGateway},
		{"no shell", "OCI runtime exec failed: /bin/sh: no such file", "ports_unavailable", http.StatusBadGateway},
	} {
		docker := &recordingCodeStudioDockerAPI{results: []codeStudioExecResult{{Output: test.output}}}
		b := &codeStudioLocalBackend{h: codeStudioHandlers{docker: docker}, containerID: "c1"}
		ports, err := b.ListenPorts(t.Context())
		if err == nil {
			t.Fatalf("%s: ports = %v", test.name, ports)
		}
		requireCodeStudioError(t, err, test.status, test.code)
	}
	docker := &recordingCodeStudioDockerAPI{results: []codeStudioExecResult{{Output: portsTestOutput()}}}
	b := &codeStudioLocalBackend{h: codeStudioHandlers{docker: docker}, containerID: "c1"}
	if ports, err := b.ListenPorts(t.Context()); err != nil || ports == nil || len(ports) != 0 {
		t.Fatalf("no listeners: %#v, %v", ports, err)
	}
}

// failingCodeStudioDockerAPI answers every exec with an error.
type failingCodeStudioDockerAPI struct{ fakeCodeStudioDockerAPI }

func (failingCodeStudioDockerAPI) Exec(context.Context, string, []string, time.Duration) (codeStudioExecResult, error) {
	return codeStudioExecResult{}, context.DeadlineExceeded
}

func TestCodeStudioPortsPassErrorsOn(t *testing.T) {
	b := &codeStudioLocalBackend{h: codeStudioHandlers{docker: failingCodeStudioDockerAPI{}}, containerID: "c1"}
	if _, err := b.ListenPorts(t.Context()); err == nil {
		t.Fatal("a failed exec looks like no ports")
	}
}
