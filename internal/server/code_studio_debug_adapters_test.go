package server

import (
	"reflect"
	"slices"
	"strings"
	"testing"
)

// A host gets the versions of the image, checked against the same sums.
func TestCodeStudioDebugInstallsAreThoseOfTheImage(t *testing.T) {
	dockerfile := strings.ReplaceAll(readCodeStudioDockerfile(t), "\r\n", "\n")
	for name, value := range map[string]string{"DELVE_VERSION": codeStudioDelveVersion, "DEBUGPY_VERSION": codeStudioDebugpyVersion, "DEBUGPY_SHA256": codeStudioDebugpySHA256,
		"JS_DEBUG_VERSION": codeStudioJSDebugVersion, "JS_DEBUG_SHA256": codeStudioJSDebugSHA256} {
		if !strings.Contains(dockerfile, "\nARG "+name+"="+value+"\n") {
			t.Errorf("the image does not have %s=%s", name, value)
		}
	}
	if len(codeStudioDebugInstalls) != len(codeStudioDebugTools) {
		t.Errorf("%d commands for %d adapters", len(codeStudioDebugInstalls), len(codeStudioDebugTools))
	}
	for _, name := range codeStudioDebugTools {
		install := codeStudioDebugInstalls[name]
		if install.Version == "" || !strings.Contains(install.Command, install.Version) || !strings.Contains(install.Command, install.SHA256) || (install.SHA256 == "") != (name == "dlv") {
			t.Errorf("%s: %+v", name, install)
		}
		for _, need := range install.Needs {
			if need != "curl" && !slices.ContainsFunc(codeStudioToolChecks, func(check struct{ name, command string }) bool { return check.name == need }) {
				t.Errorf("%s needs %s, which GET /tools does not know", name, need)
			}
		}
		// It is one line that sh, bash, zsh, fish and tcsh read in the same way.
		inside, ok := strings.CutPrefix(install.Command, "sh -c '")
		if inside, ok = strings.CutSuffix(inside, "'"); !ok || strings.ContainsAny(inside, "'\\!\n") {
			t.Errorf("%s: a shell could read this in another way: %s", name, install.Command)
		}
	}
}

func TestParseCodeStudioDebugFolder(t *testing.T) {
	const shared = "/home/dev/.local/share/aurago"
	folder := parseCodeStudioDebugFolder("Welcome!\ncommon=" + shared + "\r\ndoubt=- owner /home/dev/.local\ndoubt=dlv writable " + shared + "/bin/dlv\n" +
		"doubt=js_debug link " + shared + "/js-debug\ndoubt=debugpy writable " + shared + "/debugpy/debugpy/it's here/x.py\n" +
		"doubt=a rotten /x\ndoubt=b writable x\ndoubt=c writable\ndoubt=\ndoubt=d unchecked /home/dev\nhas=dlv\ndone=1\n")
	want := codeStudioDebugFolder{path: shared, doubts: map[string]*codeStudioDebugDoubt{
		"":        {Reason: "owner", Path: "/home/dev/.local"},
		"dlv":     {Reason: "writable", Path: shared + "/bin/dlv", Command: "chmod -R go-w '" + shared + "/bin'"},
		"debugpy": {Reason: "writable", Path: shared + "/debugpy/debugpy/it's here/x.py", Command: "chmod -R go-w '" + shared + "/debugpy'"},
		// Only the user knows whether a link is meant, and nobody can give himself a folder of somebody else.
		"js_debug": {Reason: "link", Path: shared + "/js-debug"},
		"d":        {Reason: "unchecked", Path: "/home/dev"},
	}}
	if !reflect.DeepEqual(folder, want) {
		t.Errorf("folder = %+v", folder)
		for name, doubt := range folder.doubts {
			t.Errorf("%q: %+v", name, *doubt)
		}
	}
	// The way to the shared folder has other things in it, so only the folder itself changes.
	if doubt := parseCodeStudioDebugDoubt("writable /home/it's me/.local/share"); doubt == nil || doubt.Command != `chmod go-w '/home/it'"'"'s me/.local/share'` {
		t.Errorf("doubt = %+v", doubt)
	}
	if doubt := parseCodeStudioDebugDoubt("writable " + shared); doubt == nil || doubt.Command != "chmod go-w '"+shared+"'" {
		t.Errorf("doubt = %+v", doubt)
	}

	// An adapter that works anyway, for example one of the system, needs no explanation.
	answer := folder.debuggers(codeStudioToolSet{"dlv": true})
	if answer.Folder != shared || answer.Refused.Reason != "owner" || answer.Adapters["dlv"].Refused != nil || answer.Adapters["js_debug"].Refused == nil ||
		answer.Adapters["debugpy"].Command != codeStudioDebugInstalls["debugpy"].Command {
		t.Errorf("answer = %+v", answer)
	}
}
