package server

import (
	"fmt"
	"testing"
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
		// Node opens a port for its inspector in the process of the program.
		"node": {{20, "node", "127.0.0.1", 40001}, {30, "node", "127.0.0.1", 40002}, {30, "node", "::1", 8080}},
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
}
