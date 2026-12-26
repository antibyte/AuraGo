package server

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"aurago/internal/tools"
	"aurago/internal/wasbas/service"
	openai "github.com/sashabaranov/go-openai"
)

const wasbasTestGUI = `GuiAdd "Form", "Main", "Test", 0, 0, 400, 260
GuiAdd "CommandButton", "Hello", "Click", 20, 20, 110, 32
Do
    Select Case GuiEvent()
        Case "Hello_Click"
            GuiSet "Hello", "Caption", "Hello!"
        Case "Main_Close"
            Exit Do
    End Select
    Sleep 16
Loop`

const wasbasTestSearch = `{"wasbas_search_assets":[{"kind":"2d","query":"explosion"}]}`
const wasbasTestBoth = `{"prompt":"Show an explosion in a window","use_gui":true,"use_assets":true}`

func TestWasBasGenerateBothRequired(t *testing.T) {
	var calls int
	var image string
	s := wasbasGeneratorServer(t, func(_ context.Context, req openai.ChatCompletionRequest) (string, error) {
		calls++
		system, input := req.Messages[0].Content, req.Messages[1].Content
		if len(req.Tools) > 0 || !strings.Contains(system, "GUI ON") || !strings.Contains(system, "ASSETS ON") {
			t.Fatal("choices not pinned")
		}
		switch calls {
		case 1:
			return wasbasTestSearch, nil
		case 2:
			if !strings.Contains(input, image) {
				t.Fatal("no search results")
			}
			// A compiler-valid program still fails without an actual asset load.
			return fmt.Sprintf("Print %q\n%s", image, wasbasTestGUI), nil
		case 3:
			if !strings.Contains(input, "LoadImage") || !strings.Contains(input, image) {
				t.Fatal("repair lost the contract or search results")
			}
			return fmt.Sprintf(`{"wasbas_tools":[{"op":"file_editor.str_replace","file_path":"src/main.bas","old":"Print \"%s\"","new":"Dim photo As Integer = LoadImage(\"%s\")"}],"finish":true}`, image, image), nil
		}
		t.Fatal("too many attempts")
		return "", nil
	})
	l := wasbasWithLibrary(t, s)
	idx, err := l.catalog()
	if err != nil {
		t.Fatal(err)
	}
	hits, _ := idx.find(wasbasAssetQuery{"2d", "explosion"}, 0, 1)
	image = hits[0].Path
	rr := generateWasBas(s, wasbasTestBoth)
	if rr.Code != 200 || calls != 3 {
		t.Fatalf("combined flags: %d calls %d, %.180s", rr.Code, calls, rr.Body.String())
	}
	var reply wasbasDraft
	decodeWasBasBody(t, rr, &reply)
	if !strings.Contains(reply.Source, "GuiEvent") || len(reply.Assets[image]) == 0 || len(reply.Assets) != 2 {
		t.Fatal("missing GUI, image or license")
	}
}

func TestWasBasGenerateChoiceEnforcement(t *testing.T) {
	for _, tc := range []struct {
		name, body, program, want string
		calls                     int
	}{
		{"gui on", `{"prompt":"Print 42","use_gui":true,"use_assets":false}`, "Print 42\n' GuiAdd \"Form\"\n' GuiEvent()", "gui_mismatch", 2},
		{"gui without form", `{"prompt":"window","use_gui":true}`, `GuiAdd "Label", "L", "Hello", 5, 5, 10, 10
Print GuiEvent()`, "gui_mismatch", 2},
		{"gui unused helper", `{"prompt":"window","use_gui":true}`, "Print 42\nSub NotCalled()\n" + wasbasTestGUI + "\nEnd Sub", "gui_mismatch", 2},
		{"gui without loop", `{"prompt":"window","use_gui":true}`, "GuiAdd \"Form\", \"Main\", \"Title\", 0, 0, 480, 320\nPrint GuiEvent()", "gui_mismatch", 2},
		{"gui off", `{"prompt":"make a GUI","use_gui":false}`, wasbasTestGUI, "gui_mismatch", 2},
		{"asset tool off", `{"prompt":"use assets","use_assets":false}`, wasbasTestSearch, "assets_mismatch", 1},
		{"asset loader off", `{"prompt":"use image","use_assets":false}`, `Dim icon As Integer = LoadImage("assets/gm-test.png")`, "assets_mismatch", 2},
		{"unavailable", wasbasTestBoth, wasbasTestGUI, "assets_unavailable", 0},
		{"search ignored", wasbasTestBoth, wasbasTestGUI, "assets_mismatch", 2},
		{"no hits", wasbasTestBoth, `{"wasbas_search_assets":[{"kind":"2d","query":"zzzzzznaaaaa998876"}]}`, "assets_missing", 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			n := 0
			s := wasbasGeneratorServer(t, func(_ context.Context, r openai.ChatCompletionRequest) (string, error) { n++; return tc.program, nil })
			if tc.name != "unavailable" {
				wasbasWithLibrary(t, s)
			}
			rr := generateWasBas(s, tc.body)
			if rr.Code != 422 || !strings.Contains(rr.Body.String(), tc.want) || n != tc.calls {
				t.Fatalf("got %d after %d calls %.180s", rr.Code, n, rr.Body.String())
			}
		})
	}
}

const wasbasTestWriteModules = `{"wasbas_tools":[{"op":"filesystem.write_file","file_path":"src/helper.bas","content":"Public Function Twice(x As Integer) As Integer\n    Return x * missingFactor\nEnd Function\n"},{"op":"filesystem.write_file","file_path":"src/main.bas","content":"Import helper\nPrint Twice(21)\n"},{"op":"wasbas.check"}]}`
const wasbasTestFixModule = `{"wasbas_tools":[{"op":"file_editor.str_replace","file_path":"src/helper.bas","old":"missingFactor","new":"2"}],"finish":true}`

func TestWasBasGenerateFileTools(t *testing.T) {
	calls := 0
	s := wasbasGeneratorServer(t, func(_ context.Context, r openai.ChatCompletionRequest) (string, error) {
		calls++
		system, input := r.Messages[0].Content, r.Messages[1].Content
		if !strings.Contains(system, "filesystem.read_file") || !strings.Contains(system, "file_editor.str_replace") || !strings.Contains(system, "GUI OFF") || !strings.Contains(system, "ASSETS OFF") || len(r.Tools) > 0 {
			t.Fatal("scope mismatch")
		}
		switch calls {
		case 1:
			return wasbasTestWriteModules, nil
		case 2:
			if !strings.Contains(input, "WB2001") || !strings.Contains(input, "src/helper.bas") ||
				!strings.Contains(input, "Return x * missingFactor") || !strings.Contains(input, "Print Twice(21)") {
				t.Fatalf("missing diagnostics: %.500s", input)
			}
			return `{"wasbas_tools":[{"op":"filesystem.list_dir"},{"op":"filesystem.read_file","file_path":"src/helper.bas","start_line":2,"end_line":2,"include_hashes":true}]}`, nil
		case 3:
			if !strings.Contains(input, "Return x * missingFactor") || !strings.Contains(input, "2#") || strings.Contains(input, "End Function") {
				t.Fatal("missing bounded hashline read")
			}
			return wasbasTestFixModule, nil
		}
		t.Fatal("unexpected repeat")
		return "", nil
	})
	rr := serveWasBas(s, http.MethodPost, "/api/wasbas/generate", `{"prompt":"Double 21","use_assets":false,"use_gui":false}`, map[string]string{"Origin": "http://example.com", "Accept": "text/event-stream"})
	body := rr.Body.String()
	for _, want := range []string{`"type":"file"`, `"type":"checking"`, `"type":"done"`, `"files":[{"path":"src/main.bas"`, `"path":"src/helper.bas"`, "Return x * 2"} {
		if !strings.Contains(body, want) {
			t.Fatalf("missing %s after %d calls: %.960s", want, calls, body)
		}
	}
	if calls != 3 || strings.Contains(body, "wasbas_tools") || strings.Contains(body, "private-reasoning") {
		t.Fatal("unsafe or extra model calls")
	}
}

func TestWasBasGenerateDraftBoundary(t *testing.T) {
	if wasbasDraftPath("src/Main.bas") {
		t.Fatal("case variant can shadow the entry")
	}
	files := wasbasDraftFiles{{Path: wasbasEntry, Text: "Print 1\n"}}
	for _, name := range []string{"../src/main.bas", "src/../main.bas", "src/AUX.bas", "/src/main.bas", "server/a.bas", "src/jobs.js", "src/Main.bas", `src\a.bas`, "C:/file.bas", "src/.env", "assets/x.png", "src/folder/name.bas"} {
		if err := files.put(name, "Print 2"); err == nil {
			t.Errorf("accepted %q", name)
		}
	}
	for _, raw := range []string{
		`{"wasbas_tools":[{"op":"filesystem.read_file","file_path":"../../config.yaml"}]}`,
		`{"wasbas_tools":[{"op":"filesystem.delete","file_path":"src/main.bas"}]}`,
		`{"wasbas_tools":[{"op":"file_editor.apply_patch","file_path":"src/main.bas","content":"patch"}]}`,
		`{"wasbas_tools":[{"op":"execute_shell","file_path":"src/main.bas"}]}`,
		`{"wasbas_tools":[{"op":"filesystem.write_file","file_path":"src/main.bas","content":"Print 9"},{"op":"file_editor.str_replace","file_path":"src/main.bas","old":"unknown","new":"2"}]}`,
		`{"wasbas_tools":[{"op":"filesystem.list_dir","path":"/"}]}`,
		`{"wasbas_tools":[]} trailing`,
	} {
		before := slices.Clone(files)
		batch, is, err := wasbasToolResponse(raw)
		if !is {
			t.Fatal("not recognized as JSON")
		}
		if err == nil {
			_, err = files.run(batch)
		}
		if err == nil || !slices.Equal(files, before) {
			t.Fatalf("not atomic: %s", raw)
		}
	}
	if err := files.put("src/extra.bas", strings.Repeat("X", wasbasDraftBytes)); err == nil {
		t.Fatal("size limit bypassed")
	}
	for _, op := range []wasbasDraftOp{
		{FileTextEdit: tools.FileTextEdit{Operation: "filesystem.copy"}, Path: wasbasEntry, Destination: "src/backup.bas"},
		{FileTextEdit: tools.FileTextEdit{Operation: "filesystem.move"}, Path: "src/backup.bas", Destination: "src/data.bas"},
		{FileTextEdit: tools.FileTextEdit{Operation: "filesystem.delete"}, Path: "src/data.bas"},
	} {
		if _, err := files.apply(op); err != nil {
			t.Fatal(err)
		}
	}
	if len(files) != 1 || files[0] != (service.File{Path: wasbasEntry, Text: "Print 1\n"}) {
		t.Fatal("corrupt draft")
	}
}

func TestWasBasGenerateFileToolLimit(t *testing.T) {
	calls := 0
	s := wasbasGeneratorServer(t, func(context.Context, openai.ChatCompletionRequest) (string, error) {
		calls++
		return `{"wasbas_tools":[{"op":"filesystem.list_dir"}]}`, nil
	})
	rr := generateWasBas(s, wasbasGeneratorBody)
	if calls != wasbasMaxCalls || rr.Code != 422 {
		t.Fatalf("tool loop: %d after %d calls %.120s", rr.Code, calls, rr.Body.String())
	}
}

func TestWasBasGenerateFinalToolChoiceError(t *testing.T) {
	calls := 0
	s := wasbasGeneratorServer(t, func(context.Context, openai.ChatCompletionRequest) (string, error) {
		calls++
		if calls == wasbasMaxCalls {
			return "Print 42", nil
		}
		return `{"wasbas_tools":[{"op":"filesystem.list_dir"}]}`, nil
	})
	rr := generateWasBas(s, `{"prompt":"window","use_gui":true,"use_assets":false}`)
	if calls != wasbasMaxCalls || rr.Code != 422 || !strings.Contains(rr.Body.String(), "gui_mismatch") {
		t.Fatalf("missing final choice error: %d after %d calls %.120s", rr.Code, calls, rr.Body.String())
	}
}
