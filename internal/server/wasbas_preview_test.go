package server

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/jpeg"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"

	openai "github.com/sashabaranov/go-openai"
)

func wasbasPreviewPart(req openai.ChatCompletionRequest) string {
	for _, msg := range req.Messages {
		for _, part := range msg.MultiContent {
			if part.Type == openai.ChatMessagePartTypeImageURL && part.ImageURL != nil {
				return part.ImageURL.URL
			}
		}
	}
	return ""
}

func wasbasTestJPEG(t *testing.T) string {
	t.Helper()
	var data bytes.Buffer
	if err := jpeg.Encode(&data, image.NewRGBA(image.Rect(0, 0, 20, 10)), nil); err != nil {
		t.Fatal(err)
	}
	return "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(data.Bytes())
}

func TestWasBasPreviewProvider(t *testing.T) {
	shot := wasbasTestJPEG(t)
	var calls atomic.Int32
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" {
			// Unknown local deployments can receive context limit probes.
			body, err := io.ReadAll(r.Body)
			if err != nil || bytes.Contains(body, []byte("data:image/")) || bytes.Contains(body, []byte("Check this view")) {
				t.Error("metadata request carried preview content")
			}
			t.Logf("model limit probe: %s %s", r.Method, r.URL.Path)
			http.NotFound(w, r)
			return
		}
		calls.Add(1)
		var req openai.ChatCompletionRequest
		if r.Method != http.MethodPost || json.NewDecoder(r.Body).Decode(&req) != nil || req.Model != "visual-deployment" ||
			len(req.Tools) != 0 || wasbasPreviewPart(req) != shot {
			t.Error("selected provider did not receive the expected image request")
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"choices":[{"index":0,"message":{"role":"assistant","content":%q},"finish_reason":"stop"}]}`, `{"summary":"OK","actions":[]}`)
	}))
	defer provider.Close()
	s := wasbasGeneratorServer(t, func(context.Context, openai.ChatCompletionRequest) (string, error) {
		t.Fatal("sent preview to the default client")
		return "", nil
	})
	auto := false
	s.Cfg.Providers = []config.ProviderEntry{{ID: "preview", Type: "openai", BaseURL: provider.URL + "/v1", Model: "visual-deployment",
		Capabilities: config.ProviderCapabilities{Auto: &auto, Multimodal: true}}}
	s.Cfg.LLM.Provider, s.Cfg.LLM.Model = "preview", "visual-deployment"
	s.Cfg.FallbackLLM.Enabled = true
	post := func(body string) *httptest.ResponseRecorder { return wasbasLibraryPost(s, "preview", body) }
	body := `{"provider_id":"preview","model":"visual-deployment","prompt":"Check this view","image":"` + shot + `"}`
	wantWasBasError(t, post(strings.Replace(body, "visual-deployment", "unknown-chat", 1)), 422, "image_unsupported")
	wantWasBasError(t, post(strings.Replace(body, `"provider_id":"preview",`, "", 1)), 400, "invalid_model")
	wantWasBasError(t, post(strings.Replace(body, `"prompt"`, `"history":[[{"kind":"key","key":"F5"}]],"prompt"`, 1)), 400, "invalid_input")
	if rr := post(body); rr.Code != 200 || calls.Load() != 1 || !s.Cfg.FallbackLLM.Enabled {
		t.Fatalf("provider selection: status %d, calls %d", rr.Code, calls.Load())
	}
}

func TestWasBasPreviewVision(t *testing.T) {
	var calls atomic.Int32
	shot := wasbasTestJPEG(t)
	s := wasbasGeneratorServer(t, func(ctx context.Context, req openai.ChatCompletionRequest) (string, error) {
		if len(req.Tools) > 0 || req.Model != "gpt-4o" || wasbasPreviewPart(req) != shot {
			t.Error("image or route mismatch")
		}
		switch calls.Add(1) {
		case 1:
			return `{"summary":"Click","actions":[{"kind":"click","x":19,"y":9}]}`, nil
		case 2:
			return `{"summary":"Outside","actions":[{"kind":"click","x":20,"y":0}]}`, nil
		case 3:
			return `{"summary":"Shortcut","actions":[{"kind":"key","key":"F5"}]}`, nil
		case 4:
			return `{"summary":"Not an input","actions":[{"kind":"script","text":"stop"}]}`, nil
		}
		return `{"summary":"Report","actions":[{"kind":"key","key":"Enter"}]}`, nil
	})
	post := func(body string) *httptest.ResponseRecorder {
		return serveWasBas(s, "POST", "/api/wasbas/preview", body, map[string]string{"Origin": "http://example.com"})
	}
	guard := wasbasPreviewClient{ChatClient: s.LLMClient, image: shot}
	if _, err := guard.CreateChatCompletion(t.Context(), openai.ChatCompletionRequest{}); err != errWasBasPreviewTrimmed {
		t.Fatal("sent a request after losing its image")
	}
	body := `{"model":"test","prompt":"Check","image":"` + shot + `"}`
	if rr := post(body); rr.Code != 422 {
		t.Fatalf("text route: %d %s", rr.Code, rr.Body)
	}
	s.Cfg.LLM.ProviderType, s.Cfg.LLM.Model = "openai", "gpt-4o"
	body = strings.Replace(body, `"test"`, `"gpt-4o"`, 1)
	if rr := post(`{"model":"gpt-4o","probe":true}`); rr.Code != 200 || !strings.Contains(rr.Body.String(), `"image":true`) {
		t.Fatalf("probe: %d %s", rr.Code, rr.Body)
	}
	for _, invalid := range []string{strings.Replace(body, shot, "https://invalid/", 1), strings.Replace(body, shot, shot[:70], 1), strings.Replace(body, `"prompt"`, `"source":"secret","prompt"`, 1)} {
		if rr := post(invalid); rr.Code != 400 {
			t.Fatalf("invalid capture: %d", rr.Code)
		}
	}
	if calls.Load() != 0 {
		t.Fatal("probe or invalid input reached provider")
	}
	for _, want := range []int{200, 502, 502, 502} {
		if rr := post(body); rr.Code != want {
			t.Fatalf("step %d: %d %s", calls.Load(), rr.Code, rr.Body)
		}
	}
	if rr := post(strings.Replace(body, `"prompt"`, `"finished":true,"prompt"`, 1)); rr.Code != 200 || !strings.Contains(rr.Body.String(), `"actions":[]`) {
		t.Fatalf("final: %d %s", rr.Code, rr.Body)
	}
	s.Cfg.VirtualDesktop.ReadOnly = true
	if rr := post(body); rr.Code != 403 {
		t.Errorf("readonly: %d", rr.Code)
	}
}

// The model fixture locates a text input and button exclusively from JPEG pixels.
// The second capture must show the BASIC handler's response to both input types.
func TestWasBasPreviewBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("requires Chrome")
	}
	var calls atomic.Int32
	cancelled := make(chan struct{})
	s := wasbasGeneratorServer(t, func(ctx context.Context, req openai.ChatCompletionRequest) (string, error) {
		img, err := jpeg.Decode(base64.NewDecoder(base64.StdEncoding, strings.NewReader(strings.TrimPrefix(wasbasPreviewPart(req), "data:image/jpeg;base64,"))))
		if err != nil {
			t.Error("missing JPEG")
			return "", err
		}
		var red, blue image.Point
		var nr, nb, ng, light int
		for y := 0; y < img.Bounds().Dy(); y++ {
			for x := 0; x < img.Bounds().Dx(); x++ {
				r, g, b, _ := img.At(x, y).RGBA()
				p := image.Pt(x, y)
				switch {
				case r > 50000 && g < 11000 && b < 11000:
					red = red.Add(p)
					nr++
				case b > 50000 && g < 11000 && r < 11000:
					blue = blue.Add(p)
					nb++
				case g > 50000 && r < 11000 && b < 11000:
					ng++
				}
				if r+g+b > 90000 {
					light++
				}
			}
		}
		step := calls.Add(1)
		t.Logf("step %d, dimensions %v, red %d, blue %d, green %d, light %d", step, img.Bounds(), nr, nb, ng, light)
		if step == 1 {
			if nr < 50 || nb < 50 {
				t.Error("form absent from screenshot")
				return `{"summary":"No form","actions":[]}`, nil
			}
			red, blue = red.Div(nr), blue.Div(nb)
			return fmt.Sprintf(`{"summary":"Testing form","actions":[{"kind":"click","x":%d,"y":%d},{"kind":"type","text":"abcd"},{"kind":"key","key":"Backspace"},{"kind":"click","x":%d,"y":%d}]}`, red.X, red.Y, blue.X, blue.Y), nil
		}
		if step == 2 && ng < 50 {
			t.Error("form did not respond")
		}
		if step == 3 && nr < 100 {
			t.Error("missing red graphics surface")
		}
		if step == 4 && light < 10 {
			t.Error("empty console image")
		}
		if step == 5 {
			select {
			case <-ctx.Done():
				close(cancelled)
				return "", ctx.Err()
			case <-time.After(12 * time.Second):
				return "", fmt.Errorf("preview was not cancelled")
			}
		}
		return fmt.Sprintf(`{"summary":"Verified %d","actions":[]}`, step), nil
	})
	s.Logger = slog.Default()
	s.Cfg.LLM.ProviderType, s.Cfg.LLM.Model = "openai", "gpt-4o"
	page := wbnbPage(t, s)
	page.MustEval(`()=>auditTest.openApp('wasbas')`)
	click := func(sel string) { t.Helper(); wbnbClick(t, page, sel, wbnbWin+" "+sel) }
	click("[data-wb=new-project]")
	wbnbWait(t, page, "new project", `()=>!!document.querySelector('.vd-modal .vd-modal-input')`)
	page.MustEval(`()=>{document.querySelector('.vd-modal-input').value='VisualTest';document.querySelector('.vd-modal [type=submit]').click()}`)
	wbnbWait(t, page, "template", `()=>document.querySelector('.wb-app .cm-content')?.textContent.includes('Hello, WasBas!')`)
	test := func(want int) {
		t.Helper()
		click("[data-wb=test-preview]")
		click("[data-agent=submit]")
		wbnbWait(t, page, "visual report", `()=>!!document.querySelector('.wb-test-panel[data-done]')`)
		got := page.MustEval(`()=>document.querySelector('.wb-test-panel p').textContent`).String()
		if got != fmt.Sprintf("Verified %d", want) {
			t.Fatalf("wrong report %q, calls %d", got, calls.Load())
		}
		click(".wb-test-panel button")
	}
	wbnbSetText(t, page, "form", `GuiAdd "Form", "Main", "Test", 0, 0, 216, 112
GuiAdd "TextBox", "Field", "", 16, 8, 160, 32
GuiSet "Field", "BackColor", "#ff0000"
GuiAdd "CommandButton", "Apply", "Apply", 16, 56, 160, 32
GuiSet "Apply", "BackColor", "#0000ff"
Do
    If GuiEvent() = "Apply_Click" Then
        If GuiGet("Field", "Text") = "abc" Then GuiSet "Apply", "BackColor", "#00ff00"
    End If
    Sleep 5
Loop
`)
	click("[data-wb=run]")
	click("[data-wb=view-preview]")
	frame := page.MustElement(wbnbWin + " .wb-runner-frame").MustFrame()
	wbnbWait(t, frame, "form shows", `()=>!!document.querySelector('[data-control=Apply]')`)
	test(2)
	click("[data-wb=stop]")
	wbnbWait(t, page, "stopped", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
	wbnbSetText(t, page, "graphics", "Screen 200, 120\nDo\nCls RGB(255,0,0)\nFlip\nLoop\n")
	click("[data-wb=run]")
	wbnbWait(t, frame, "canvas", `()=>!!document.querySelector('.wb-canvas:not([hidden])')`)
	test(3)
	click("[data-wb=stop]")
	wbnbWait(t, page, "stopped again", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
	wbnbSetText(t, page, "console", "Print \"A visible result\"\n")
	click("[data-wb=run]")
	wbnbWait(t, page, "done", `()=>document.querySelector('.wb-app').dataset.lastExit==='done'`)
	test(4)
	click("[data-wb=test-preview]")
	click("[data-agent=submit]")
	deadline := time.Now().Add(10 * time.Second)
	for calls.Load() < 5 && time.Now().Before(deadline) {
		time.Sleep(25 * time.Millisecond)
	}
	click(".wb-test-panel button")
	select {
	case <-cancelled:
	case <-time.After(5 * time.Second):
		t.Fatal("Stop did not cancel the pending model call")
	}
	wbnbWait(t, page, "cleared preview test", `()=>!document.querySelector('.wb-test-panel')`)
}
