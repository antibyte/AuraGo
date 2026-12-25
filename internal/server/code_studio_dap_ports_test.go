package server

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// A debugger is no web server of the user, but the program it debugs can be one, although
// both carry the same tag. The rows are what each language has open while it serves a page;
// the tests with real adapters check that this is so.
func TestCodeStudioDAPPortsAreNotOffered(t *testing.T) {
	type listener struct {
		pid     int
		name    string
		address string
		port    int
	}
	for language, listeners := range map[string][]listener{
		"go": {{20, "dlv", "127.0.0.1", 40001}, {30, "aurago-dlv-0000", "127.0.0.1", 8080}},
		// The program and its launcher connect to two ports of the adapter.
		"python": {{20, "python3", "127.0.0.1", 40001}, {20, "python3", "127.0.0.1", 40002}, {30, "python3", "0.0.0.0", 8080}},
		// js-debug has a socket. Node opens a port for its inspector in the process of the program.
		"node": {{30, "node", "127.0.0.1", 40002}, {30, "node", "::1", 8080}},
	} {
		t.Run(language, func(t *testing.T) {
			tag := portsTestTag(t, codeStudioProcessDAP)
			var rows []string
			for i, l := range listeners {
				rows = append(rows, portsTestRow(l.address, l.port, 1000, 100+i))
			}
			for i, l := range listeners {
				if i == 0 || listeners[i-1].pid != l.pid {
					rows = append(rows, fmt.Sprintf("p %d %s - in %s", l.pid, tag, l.name))
				}
				rows = append(rows, fmt.Sprintf("f %d %d", l.pid, 100+i))
			}
			found, _, err := parseCodeStudioListeners(portsTestOutput(rows...))
			if err != nil {
				t.Fatal(err)
			}
			requireDAPTestPorts(t, codeStudioPortsOf(found, func(l codeStudioListener) bool { return l.owner.belongsToWorkspace() }), 8080)
		})
	}
	// Whoever starts a debugger chooses its port, and the script knows its command line.
	tag := portsTestTag(t, codeStudioProcessDAP)
	found, _, err := parseCodeStudioListeners(portsTestOutput(portsTestRow("127.0.0.1", 5678, 1000, 100), portsTestRow("0.0.0.0", 8080, 1000, 101),
		"p 20 "+tag.String()+" dbg in python3", "f 20 100", "p 30 "+tag.String()+" - in python3", "f 30 101"))
	if err != nil {
		t.Fatal(err)
	}
	requireDAPTestPorts(t, codeStudioPortsOf(found, func(l codeStudioListener) bool { return true }), 8080)
}

// The page learns which program that it debugs serves a port, and nothing about those of others.
func TestCodeStudioPortsNameTheirDebugSession(t *testing.T) {
	env := newPortTestEnv(t)
	accessOf := func(session string) *codeStudioAccess {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.AddCookie(&http.Cookie{Name: sessionCookieName, Value: session})
		return env.codeStudioAccessOf(r, codeStudioLocalWorkspaceID)
	}
	mine := accessOf(env.session)
	others := accessOf(createSessionValue(env.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour)))
	ended, end := context.WithCancel(t.Context())
	end()

	run := portsTestTag(t, codeStudioProcessRun)
	env.docker.listening = []string{portsTestRow("0.0.0.0", 5000, 1000, 50), "p 50 " + run.String() + " - in node", "f 50 50"}
	want := map[int]string{}
	env.codeStudioDebug.mu.Lock()
	env.codeStudioDebug.sessions = map[string]*codeStudioDAPSession{}
	for i, tc := range []struct {
		change func(s *codeStudioDAPSession)
		tag    func(tag codeStudioProcessTag) codeStudioProcessTag // of the program, if it is not that of the session
		named  bool
	}{
		{named: true},
		{change: func(s *codeStudioDAPSession) { s.access = others }},
		{change: func(s *codeStudioDAPSession) { s.workspace = "ssh-1" }},
		{change: func(s *codeStudioDAPSession) { s.leaving = true }},
		{change: func(s *codeStudioDAPSession) { s.ctx = ended }},
		// Of an earlier AuraGo: the tag is that of no session, whatever its last part says.
		{tag: func(tag codeStudioProcessTag) codeStudioProcessTag { tag.Boot = strings.Repeat("a", 32); return tag }},
	} {
		tag := portsTestTag(t, codeStudioProcessDAP)
		session := &codeStudioDAPSession{id: dapTestID(i + 1), workspace: codeStudioLocalWorkspaceID, access: mine, tag: tag.String(), ctx: t.Context()}
		if tc.change != nil {
			tc.change(session)
		}
		if tc.tag != nil {
			tag = tc.tag(tag)
		}
		env.codeStudioDebug.sessions[session.id] = session
		port, pid := 8000+i, 100+i
		// The server was opened by a process without the tag as well, for example the program that has started it.
		env.docker.listening = append(env.docker.listening, portsTestRow("127.0.0.1", port, 1000, pid),
			fmt.Sprintf("p %d - - in node", 10+i), fmt.Sprintf("f %d %d", 10+i, pid),
			fmt.Sprintf("p %d %s - in node", pid, tag), fmt.Sprintf("f %d %d", pid, pid))
		if want[port] = ""; tc.named {
			want[port] = session.id
		}
	}
	env.codeStudioDebug.mu.Unlock()
	t.Cleanup(func() {
		env.codeStudioDebug.mu.Lock()
		defer env.codeStudioDebug.mu.Unlock()
		env.codeStudioDebug.sessions = nil
	})

	ports, _, _ := env.list(t)
	if len(ports) != len(want)+1 {
		t.Fatalf("ports = %v", ports)
	}
	for _, port := range ports {
		number := int(port["port"].(float64))
		id, given := port["debug_session"]
		if number == 5000 {
			if given || port["run_id"] != run.Nonce {
				t.Errorf("the port of a run = %v", port)
			}
			continue
		}
		if _, ran := port["run_id"]; ran || given != (want[number] != "") || (given && id != want[number]) {
			t.Errorf("port %d = %v, want the debug session %q", number, port, want[number])
		}
	}

	// The same question about another workspace.
	if ids := env.codeStudioDebug.byTag("ssh-1", mine); len(ids) != 1 {
		t.Errorf("sessions of the other workspace: %v", ids)
	}
	if ids := env.codeStudioDebug.byTag(codeStudioLocalWorkspaceID, others); len(ids) != 1 {
		t.Errorf("sessions of the other login: %v", ids)
	}
}
