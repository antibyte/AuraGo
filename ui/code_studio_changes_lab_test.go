package ui

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// codeStudioChangesLab adds to the text lab what the server knows about Aura: the state of the files before one of her tasks,
// with the same rules as internal/server/code_studio_checkpoint_*.go, and her answers about a repository. The files are the
// ones of the text lab, so that a test can say what is on disk after a reset.
type codeStudioChangesLab struct {
	*codeStudioTextLab
	home     string // the workspace in which Aura has worked
	rows     []*codeStudioLabRow
	state    string            // open, sealed, restored, or forgotten
	tooLarge map[string]bool   // files that the local history does not take
	history  map[string]string // what it has taken: id to path and text
	breaksAt int               // the connection breaks at this row of the next reset, 1 is the first
	refuses  map[string]string // path to the code with which it cannot be written
	busy     string            // the code with which every reset is refused, because Aura works
	resets   []string          // the bodies of the requests
	build    string            // what "go build" prints when it fails

	answers map[string]any // by the end of the route: commit-message, review, pull-request; a string is the code of an error
	asked   []string       // what was asked of Aura, with the repository
	git     codeStudioLabGit
}

type codeStudioLabRow struct {
	kind, path, from, before, after string
	restored, lost                  bool // lost: the content of before was never kept
}

type codeStudioLabGit struct {
	branch, head, upstream string
	patch                  string // of what is staged
	remotes                []string
	staged, changed        []string          // paths
	old                    map[string]string // the text of a file in the last commit, where it is another one
	repositories           []string
	calls                  []string // everything that changes the repository
}

const codeStudioLabStore = "/workspace/store.go"

// What Aura has done in these tests: one file of each kind.
func codeStudioLabChanges() (files map[string]string, rows []*codeStudioLabRow) {
	rows = []*codeStudioLabRow{
		{kind: "changed", path: codeStudioLabStore, before: "package orbit\n\nfunc Put() {\n\tlock()\n\tsave()\n}\n", after: "package orbit\n\nfunc Put() {\n\tlock()\n\tseen()\n\tsave()\n}\n"},
		{kind: "created", path: "/workspace/clock.go", after: "package orbit\n\nvar now = 1\n"},
		{kind: "deleted", path: "/workspace/old.go", before: "package orbit\n\n// old\n"},
		{kind: "moved", path: "/workspace/docs/orbits.md", from: "/workspace/orbits.md", before: "# Orbits\n", after: "# Orbits\n"},
	}
	files = map[string]string{"/workspace/README.md": "# Orbit\n", "/workspace/go.mod": "module orbit\n", "/workspace/docs/api.md": "# API\n"}
	for _, row := range rows {
		if row.kind != "deleted" {
			files[row.path] = row.after
		}
	}
	return files, rows
}

func newCodeStudioChangesLab(t *testing.T) *codeStudioChangesLab {
	t.Helper()
	files, rows := codeStudioLabChanges()
	lab := &codeStudioChangesLab{home: "local", rows: rows, state: "sealed", tooLarge: map[string]bool{}, history: map[string]string{}, refuses: map[string]string{},
		answers: map[string]any{}, git: codeStudioLabGit{branch: "feature/orbits", head: strings.Repeat("a", 40), remotes: []string{"origin"}, upstream: "origin/feature/orbits",
			staged: []string{"store.go"}, changed: []string{"docs/api.md"}, old: map[string]string{"store.go": rows[0].before, "docs/api.md": "# Old\n"}, repositories: []string{""}}}
	lab.codeStudioTextLab = &codeStudioTextLab{t: t, files: map[string]map[string]string{
		"local":             files,
		codeStudioLabRemote: {"/workspace/README.md": "# The other computer\n", codeStudioLabStore: "package other\n"},
	}}
	page, _ := newCodeStudioBrowserOver(t, func(next http.Handler) http.Handler { return lab.overChanges(lab.over(next)) })
	t.Cleanup(lab.letAllGo)
	lab.page = page
	lab.ready(1)
	lab.page.MustEval(auraStreamFixture)
	lab.handles()
	return lab
}

// handles gives the tests what the finished studio reaches by itself: Aura's panel mounts the card, and the editor has the place
// in which a change is described. Here a stand-in takes both parts, with the arguments that they are promised.
func (lab *codeStudioChangesLab) handles() {
	lab.t.Helper()
	source, err := os.ReadFile("testdata/code-studio-changes-lab.js")
	if err != nil {
		lab.t.Fatal(err)
	}
	lab.page.MustEval(`source=>{(0,eval)(source);}`, string(source))
}

// The parts of the studio live in one closure. The tests get a few of them, by one line in front of what the studio exports.
const codeStudioChangesSeam = `window.csInside={noteAuraElsewhere,endAuraSession,auraSessionOf,mountChangeCard,fixRun,fixTest,fixFile,fixProblem,fixProblems,previewState,askAuraAboutPreview,giveTaskToAura,runCodeAction,auraStarters,endInlineEdit,setProblems,openGitDiff,stageGitPaths,withGitRepository,runCommand,emit,startInlineEdit,within:(fn,index=0)=>runWithInstance([...instances.values()][index],fn),
	inlineEdit(fn){startInlineEdit=fn;}};
`

func (lab *codeStudioChangesLab) overChanges(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/js/desktop/bundles/code-studio.bundle.js" {
			code := readDesktopAssetText(lab.t, "js/desktop/bundles/code-studio.bundle.js")
			cut := strings.LastIndex(code, "window.CodeStudioApp =")
			w.Header().Set("Content-Type", "text/javascript")
			_, _ = io.WriteString(w, code[:cut]+codeStudioChangesSeam+code[cut:])
			return
		}
		route := strings.TrimPrefix(r.URL.Path, "/api/code-studio/")
		mine := strings.HasPrefix(route, "checkpoints") || route == "ai/commit-message" || route == "ai/review" || route == "ai/pull-request" ||
			route == "history/restore" || strings.HasPrefix(route, "git/")
		if !mine && route != "exec" {
			next.ServeHTTP(w, r)
			return
		}
		body, _ := io.ReadAll(r.Body)
		r.Body = io.NopCloser(bytes.NewReader(body))
		if !mine {
			lab.mu.Lock()
			printed := lab.build
			lab.mu.Unlock()
			if printed == "" || !bytes.Contains(body, []byte("go build")) {
				next.ServeHTTP(w, r)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{"status": "ok", "output": printed, "exit_code": 1})
			return
		}
		if gate := lab.gateFor(r.Method, route); gate != nil {
			close(gate.reached)
			select {
			case <-gate.open:
			case <-r.Context().Done():
				return
			}
			if gate.status != 0 {
				w.WriteHeader(gate.status)
				_, _ = io.WriteString(w, `{"error":"refused by the test","code":"ssh_connection_lost"}`)
				return
			}
		}
		lab.mu.Lock()
		defer lab.mu.Unlock()
		workspace := r.Header.Get("X-Code-Studio-Workspace")
		if workspace == "" {
			workspace = "local"
		}
		status, answer := 200, map[string]any(nil)
		switch {
		case strings.HasPrefix(route, "checkpoints"):
			status, answer = lab.checkpoint(r, workspace, strings.TrimPrefix(route, "checkpoints"), body)
		case strings.HasPrefix(route, "ai/"):
			status, answer = lab.aura(r, strings.TrimPrefix(route, "ai/"), body)
		case route == "history/restore":
			status, answer = lab.bringBack(workspace, body)
		default:
			status, answer = lab.gitAnswer(r, workspace, strings.TrimPrefix(route, "git/"), body)
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		if status != http.StatusNoContent {
			_ = json.NewEncoder(w).Encode(answer)
		}
	})
}

func labError(status int, code string) (int, map[string]any) {
	return status, map[string]any{"error": code, "code": code}
}

/* ---- The state before a task ---- */

// The two places of a row and what they hold before and after the task, nil for no file.
func (row *codeStudioLabRow) places() map[string][2]*string {
	switch row.kind {
	case "created":
		return map[string][2]*string{row.path: {nil, &row.after}}
	case "deleted":
		return map[string][2]*string{row.path: {&row.before, nil}}
	case "moved":
		return map[string][2]*string{row.path: {nil, &row.after}, row.from: {&row.before, nil}}
	}
	return map[string][2]*string{row.path: {&row.before, &row.after}}
}

// The places of a row where somebody else has written since then.
func (lab *codeStudioChangesLab) foreign(files map[string]string, row *codeStudioLabRow) (paths []string) {
	for path, texts := range row.places() {
		now, there := files[path]
		is := func(text *string) bool { return there == (text != nil) && (text == nil || *text == now) }
		if !is(texts[0]) && !is(texts[1]) {
			paths = append(paths, path)
		}
	}
	return paths
}

func (lab *codeStudioChangesLab) checkpoint(r *http.Request, workspace, rest string, raw []byte) (int, map[string]any) {
	files := lab.files[workspace]
	id, _, _ := strings.Cut(strings.TrimPrefix(rest, "/"), "/")
	if id == "" {
		id = "cp1"
	}
	summary := map[string]any{"status": "ok", "id": id, "state": lab.state, "label": "Set Seen", "created_at": "2026-12-24T10:00:00Z", "commands": false, "truncated": false,
		"interrupted": false, "unlisted": 0, "file_count": len(lab.rows)}
	if rest == "" {
		if r.Method == http.MethodPost {
			return 201, summary
		}
		list := []any{}
		for _, row := range lab.rows {
			if lab.state != "forgotten" && workspace == lab.home && (row.path == r.URL.Query().Get("path") || row.from != "" && row.from == r.URL.Query().Get("path")) {
				list = append(list, summary)
			}
		}
		return 200, map[string]any{"status": "ok", "checkpoints": list}
	}
	if lab.state == "forgotten" || workspace != lab.home {
		return labError(404, "checkpoint_not_found")
	}
	if r.Method == http.MethodDelete {
		lab.state = "forgotten"
		return 204, nil
	}
	if strings.HasSuffix(rest, "/restore") {
		lab.resets = append(lab.resets, string(raw))
		var body struct {
			Paths *[]string `json:"paths"`
			Force bool      `json:"force"`
		}
		_ = json.Unmarshal(raw, &body)
		if lab.busy != "" {
			return labError(409, lab.busy)
		}
		return lab.restore(files, body.Paths, body.Force)
	}
	if path := r.URL.Query().Get("path"); path != "" {
		for _, row := range lab.rows {
			if row.path == path {
				return 200, map[string]any{"status": "ok", "path": path, "from": row.from, "kind": row.kind, "before": row.before, "after": row.after, "after_known": true}
			}
		}
		return labError(404, "checkpoint_file_not_found")
	}
	rows := []any{}
	for _, row := range lab.rows {
		added, deleted := strings.Count(row.after, "\n")-strings.Count(row.before, "\n"), 0
		if added < 0 {
			added, deleted = 0, -added
		}
		rows = append(rows, map[string]any{"path": row.path, "from": row.from, "kind": row.kind, "restorable": !row.lost, "restored": row.restored, "sensitive": false, "binary": false,
			"size_before": len(row.before), "size_after": len(row.after), "added": added, "deleted": deleted, "mixed": false, "stale": !row.restored && len(lab.foreign(files, row)) > 0})
	}
	summary["files"], summary["folders"], summary["compared"] = rows, []any{}, true
	return 200, summary
}

// restore follows codeStudioUndo.run: nothing changes while there is a conflict and no force, what the conflicts hold goes into
// the history first, and what it does not take is named.
func (lab *codeStudioChangesLab) restore(files map[string]string, paths *[]string, force bool) (int, map[string]any) {
	if lab.state == "open" {
		return labError(409, "checkpoint_running")
	}
	var chosen []*codeStudioLabRow
	for _, row := range lab.rows {
		if paths == nil && !row.restored || paths != nil && slices.Contains(*paths, row.path) {
			chosen = append(chosen, row)
		}
	}
	conflicts, kept, lost, reasons := []string{}, []any{}, []string{}, map[string]string{}
	for _, row := range chosen {
		foreign := []string{}
		if !row.lost {
			foreign = lab.foreign(files, row)
		}
		for path := range row.places() {
			text, there := files[path]
			switch {
			case !there || row.lost:
			case slices.Contains(foreign, path) && !lab.tooLarge[path]:
				id := "kept-" + strconv.Itoa(len(lab.history)+1)
				lab.history[id] = path + "\x00" + text
				kept = append(kept, map[string]any{"path": path, "id": id, "sha": ""})
			case lab.tooLarge[path] && (slices.Contains(foreign, path) || row.kind == "created"):
				lost, reasons[path] = append(lost, path), "large"
			}
		}
		conflicts = append(conflicts, foreign...)
	}
	notKept := map[string]any{"count": len(lost), "paths": lost, "reasons": reasons}
	if len(conflicts) > 0 && !force {
		return 409, map[string]any{"error": "changed", "code": "checkpoint_stale", "conflicts": conflicts, "not_kept": notKept}
	}
	restored, failed, broken := []string{}, []any{}, false
	for index, row := range chosen {
		code := lab.refuses[row.path]
		switch {
		case broken:
			code = "skipped"
		case row.lost:
			code = "checkpoint_content_missing"
		case lab.breaksAt == index+1:
			code, broken, lab.breaksAt = "ssh_connection_lost", true, 0
		}
		if code != "" {
			failed = append(failed, map[string]any{"path": row.path, "code": code})
			continue
		}
		for path, texts := range row.places() {
			if texts[0] == nil {
				delete(files, path)
			} else {
				files[path] = *texts[0]
			}
		}
		row.restored = true
		restored = append(restored, row.path)
	}
	if !slices.ContainsFunc(lab.rows, func(row *codeStudioLabRow) bool { return !row.restored }) {
		lab.state = "restored"
	}
	for _, item := range kept { // what is there now, for the undo
		one := item.(map[string]any)
		if text, there := files[one["path"].(string)]; there {
			one["sha"] = labSha(text)
		}
	}
	return 200, map[string]any{"status": "ok", "state": lab.state, "restored": restored, "failed": failed, "kept_folders": []string{}, "kept": kept, "not_kept": notKept}
}

func (lab *codeStudioChangesLab) bringBack(workspace string, raw []byte) (int, map[string]any) {
	var body struct {
		ID  string `json:"id"`
		Sha string `json:"expected_sha"`
	}
	_ = json.Unmarshal(raw, &body)
	path, text, known := strings.Cut(lab.history[body.ID], "\x00")
	if !known {
		return labError(404, "history_not_found")
	}
	now := ""
	if current, there := lab.files[workspace][path]; there {
		now = labSha(current)
	}
	if now != body.Sha {
		return labError(409, "file_changed")
	}
	lab.files[workspace][path] = text
	return 200, map[string]any{"status": "ok", "path": path, "sha": labSha(text)}
}

/* ---- Aura and Git ---- */

func (lab *codeStudioChangesLab) aura(r *http.Request, kind string, raw []byte) (int, map[string]any) {
	lab.asked = append(lab.asked, strings.TrimSpace(kind+" "+r.URL.Query().Get("repo")+" "+string(raw)))
	answer := lab.answers[kind]
	if code, wrong := answer.(string); wrong {
		return labError(502, code)
	}
	if answer == nil {
		return labError(502, "ai_failed")
	}
	full := map[string]any{"status": "ok", "truncated": false, "skipped": []any{}}
	maps.Copy(full, answer.(map[string]any))
	return 200, full
}

func (lab *codeStudioChangesLab) gitAnswer(r *http.Request, workspace, route string, raw []byte) (int, map[string]any) {
	git := &lab.git
	ok := map[string]any{"status": "ok"}
	if r.Method != http.MethodGet {
		git.calls = append(git.calls, route+" "+string(raw))
	}
	switch route {
	case "repositories":
		list := []any{}
		for _, path := range git.repositories {
			list = append(list, map[string]any{"path": path, "branch": git.branch, "head": git.head})
		}
		ok["repositories"], ok["truncated"] = list, false
	case "status":
		changes := []any{}
		for _, path := range git.staged {
			changes = append(changes, map[string]string{"path": path, "index": "M", "worktree": " "})
		}
		for _, path := range git.changed {
			changes = append(changes, map[string]string{"path": path, "index": " ", "worktree": "M"})
		}
		ahead := 0
		if git.upstream != "" {
			ahead = 1
		}
		maps.Copy(ok, map[string]any{"is_repo": true, "branch": git.branch, "head": git.head, "changes": changes, "log": []any{map[string]string{"hash": git.head, "message": "Last"}},
			"tracking": map[string]any{"remotes": git.remotes, "upstream": git.upstream, "ahead": ahead, "behind": 0}})
	case "graph":
		maps.Copy(ok, map[string]any{"head": git.head, "branch": git.branch, "refs": []any{}, "more": false, "commits": []any{map[string]any{"hash": git.head, "parents": []string{strings.Repeat("0", 40)},
			"author": "Ada", "date": "2026-12-20T10:00:00Z", "subject": "Last", "refs": []any{}}}})
	case "branch":
		ok["current"], ok["branches"] = git.branch, []string{"main", git.branch, "develop"}
	case "file":
		name, ref := r.URL.Query().Get("path"), r.URL.Query().Get("ref")
		text, there := lab.files[workspace]["/workspace/"+name]
		if old, other := git.old[name]; other && (ref == "HEAD" || !slices.Contains(git.staged, name)) {
			text, there = old, true
		}
		maps.Copy(ok, map[string]any{"path": name, "ref": ref, "content": text, "blob": labSha(text)[:40], "mode": "100644", "commit": git.head, "size": len(text), "missing": !there,
			"binary": false, "truncated": false, "submodule": false, "conflicted": false})
	case "stage", "unstage":
		var body struct {
			Paths []string `json:"paths"`
		}
		_ = json.Unmarshal(raw, &body)
		from, to := &git.changed, &git.staged
		if route == "unstage" {
			from, to = to, from
		}
		for _, path := range body.Paths {
			if index := slices.Index(*from, path); index >= 0 {
				*from, *to = slices.Delete(*from, index, index+1), append(*to, path)
			}
		}
	case "diff":
		if r.URL.Query().Get("staged") == "true" {
			ok["diff"] = git.patch
		}
	case "sync":
		git.upstream = "origin/" + git.branch
	}
	return 200, ok
}

/* ---- For the tests ---- */

func (lab *codeStudioChangesLab) answer(kind string, answer any) {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	lab.answers[kind] = answer
}

func (lab *codeStudioChangesLab) change(fn func()) {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	fn()
}

// overSSH puts the work of Aura on the other computer and shows its workspace.
func (lab *codeStudioChangesLab) overSSH() {
	lab.t.Helper()
	lab.change(func() { lab.home, lab.files[codeStudioLabRemote] = codeStudioLabRemote, maps.Clone(lab.files["local"]) })
	lab.do(fmt.Sprintf(`await ks.command(0,'switchWorkspace',%q)`, codeStudioLabRemote))
	lab.until("the other computer", `ks.windows()[0].workspaceId==='ws-1'&&ks.windows()[0].booted`)
}

// told returns what was asked of Aura since the last time.
func (lab *codeStudioChangesLab) told() []string {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	asked := lab.asked
	lab.asked = nil
	return asked
}

// gitCalls names everything that was changed in the repository, without the readings.
func (lab *codeStudioChangesLab) gitCalls() []string {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	return slices.Clone(lab.git.calls)
}

// kept lists what the local history has taken, as path and text.
func (lab *codeStudioChangesLab) kept() []string {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	return slices.Collect(maps.Values(lab.history))
}

func (lab *codeStudioChangesLab) wantDisk(when string, wanted map[string]string) {
	lab.t.Helper()
	for path, text := range wanted {
		if now := lab.disk(lab.home, "/workspace/"+path); now != text {
			lab.fatal("%s: %s is %q on disk, wanted %q", when, path, now, text)
		}
	}
}

// before is what the disk holds after a reset of everything.
func codeStudioLabBefore() map[string]string {
	return map[string]string{"store.go": "package orbit\n\nfunc Put() {\n\tlock()\n\tsave()\n}\n", "clock.go": "(no file)", "old.go": "package orbit\n\n// old\n",
		"docs/orbits.md": "(no file)", "orbits.md": "# Orbits\n"}
}

// card mounts the card of the task as Aura's panel does and waits for its files.
func (lab *codeStudioChangesLab) card() {
	lab.t.Helper()
	lab.do(`await kc.mount()`)
	lab.until("the files of the card", `kc.rows().length>0`)
}

// press a button of the card and answer the question that follows.
func (lab *codeStudioChangesLab) reset(choices ...string) {
	lab.t.Helper()
	lab.click(`kc.button('reset')`)
	for _, choice := range choices {
		lab.until("the question with "+choice, fmt.Sprintf(`ks.choice(%q)&&!ks.choice(%q).disabled`, choice, choice))
		lab.click(fmt.Sprintf(`ks.choice(%q)`, choice))
	}
}

// done ends a test: unsaved text would make the browser ask, and no error may be left on the page.
func (lab *codeStudioChangesLab) done() {
	lab.t.Helper()
	if errors := lab.page.MustEval(`()=>fixtureErrors.join('; ')`).Str(); strings.TrimSpace(errors) != "" {
		lab.fatal("errors on the page: %s", errors)
	}
	lab.leave(lab.page)
}

func (lab *codeStudioChangesLab) saveFile() { lab.press(input.ControlLeft, input.KeyS) }
