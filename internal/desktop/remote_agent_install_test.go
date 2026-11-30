package desktop

import (
	"encoding/base64"
	"strings"
	"testing"
	"unicode/utf16"
)

func TestRemoteAgentUnameClassification(t *testing.T) {
	cases := []struct {
		out       string
		wantOS    string
		wantArch  string
		supported bool
		windows   bool
	}{
		{"Linux\nx86_64\n1000\n", "linux", "amd64", true, false},
		{"Linux\naarch64\n0\n", "linux", "arm64", true, false},
		{"Darwin\narm64\n501\n", "darwin", "arm64", true, false},
		{"Linux\narmv7l\n1000\n", "linux", "armv7l", false, false},
		{"FreeBSD\namd64\n0\n", "freebsd", "amd64", false, false},
		{"MINGW64_NT-10.0-22631\nx86_64\n197609\n", "windows", "", false, true},
		{"CYGWIN_NT-10.0\nx86_64\n1000\n", "windows", "", false, true},
	}
	for _, c := range cases {
		kernel, machine, uid, ok := parseUnameProbe(c.out)
		if !ok || uid == "" {
			t.Fatalf("parseUnameProbe(%q) failed", c.out)
		}
		goos, goarch, supported, windows := classifyUname(kernel, machine)
		if goos != c.wantOS || goarch != c.wantArch || supported != c.supported || windows != c.windows {
			t.Errorf("classifyUname(%q,%q) = %s/%s %v %v", kernel, machine, goos, goarch, supported, windows)
		}
	}
	if _, _, _, ok := parseUnameProbe("'uname' is not recognized\n"); ok {
		t.Error("garbage must not parse as a uname probe")
	}
}

func TestRemoteAgentPrivilegeAndWindowsParsing(t *testing.T) {
	for out, want := range map[string]string{
		"nopasswd\n": agentPrivSudoNoPasswd,
		"passwd\n":   agentPrivSudoPassword,
		"none\n":     agentPrivNoSudo,
		"":           agentPrivNoSudo,
	} {
		if got := parseSudoProbe(out); got != want {
			t.Errorf("parseSudoProbe(%q) = %q, want %q", out, got, want)
		}
	}
	out := "#< CLIXML\nAURAGO_ARCH=ARM64\r\nAURAGO_ADMIN=True\r\nAURAGO_TEMP=C:\\Users\\a\\AppData\\Local\\Temp\r\nAURAGO_PF=C:\\Program Files\r\n"
	arch, supported, admin, temp, pf, ok := parseWindowsDetect(out)
	if !ok || arch != "arm64" || !supported || !admin || temp != `C:\Users\a\AppData\Local\Temp` || pf != `C:\Program Files` {
		t.Fatalf("parseWindowsDetect = %s %v %v %q %q %v", arch, supported, admin, temp, pf, ok)
	}
	if _, _, _, _, _, ok := parseWindowsDetect("nothing useful"); ok {
		t.Error("output without markers must not parse")
	}
	if got := windowsToSFTPPath(`C:\Program Files\AuraGo\aurago-remote.exe`); got != "/C:/Program Files/AuraGo/aurago-remote.exe" {
		t.Errorf("windowsToSFTPPath = %q", got)
	}
}

func TestRemoteAgentQuotingAndValidation(t *testing.T) {
	if got := shQuote(`/tmp/it's here`); got != `'/tmp/it'\''s here'` {
		t.Errorf("shQuote = %s", got)
	}
	if got := psQuote("C:\\O'Brien\\\u2019x"); got != "'C:\\O''Brien\\\u2019\u2019x'" {
		t.Errorf("psQuote = %s", got)
	}
	for p, want := range map[string]bool{
		"/tmp/aurago-remote.AbCd1234":              true,
		"/var/folders/ab/c_d/T//aurago-remote.XYZ": true,
		"relative/path":                            false,
		"/tmp/a b":                                 false,
		"/tmp/$(id)":                               false,
		"/tmp/../etc":                              false,
		"":                                         false,
	} {
		if got := validPosixTempDir(p); got != want {
			t.Errorf("validPosixTempDir(%q) = %v", p, got)
		}
	}
	if !validWindowsPath(`C:\Users\x\AppData\Local\Temp`) || validWindowsPath(`C:\a"b`) || validWindowsPath(`\\server\share`) {
		t.Error("validWindowsPath misclassifies")
	}
}

func TestRemoteAgentEncodePowerShellAndScrub(t *testing.T) {
	cmd := encodePowerShell("Write-Output 'é'")
	const prefix = "powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand "
	if !strings.HasPrefix(cmd, prefix) {
		t.Fatalf("command = %s", cmd)
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(cmd, prefix))
	if err != nil || len(raw)%2 != 0 {
		t.Fatalf("not UTF-16LE base64: %v", err)
	}
	u := make([]uint16, len(raw)/2)
	for i := range u {
		u[i] = uint16(raw[2*i]) | uint16(raw[2*i+1])<<8
	}
	if got := string(utf16.Decode(u)); got != "Write-Output 'é'" {
		t.Errorf("decoded script = %q", got)
	}
	if got := scrubSecrets("pw=hunter2 tok=remote_abc hunter2", "hunter2", "", "remote_abc"); got != "pw=*** tok=*** ***" {
		t.Errorf("scrubSecrets = %q", got)
	}
}
