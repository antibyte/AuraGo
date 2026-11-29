package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"aurago/ui"
)

// chessStatusKeys are the translations the turn status can show.
var chessStatusKeys = []string{
	"desktop.chess_your_turn",
	"desktop.chess_loading",
	"desktop.chess_load_failed",
	"desktop.chess_agent_thinking",
	"desktop.chess_engine_thinking",
	"desktop.chess_hint_thinking",
	"desktop.chess_hint_failed",
	"desktop.chess_checkmate",
	"desktop.chess_stalemate",
	"desktop.chess_draw",
	"desktop.chess_white_wins",
	"desktop.chess_black_wins",
	"desktop.chess_game_over_win",
	"desktop.chess_game_over_loss",
	"desktop.chess_resigned",
	"desktop.chess_title",
}

// chessStatusLocaleFiles are the shipped desktop locales.
var chessStatusLocaleFiles = []string{
	"cs", "da", "de", "el", "en", "es", "fr", "hi",
	"it", "ja", "nl", "no", "pl", "pt", "sv", "zh",
}

// longestChessStatusText returns the longest turn status a locale can show,
// including the composed game over message.
func longestChessStatusText(t *testing.T, locale string) string {
	t.Helper()
	raw, err := ui.Content.ReadFile("lang/desktop/" + locale + ".json")
	if err != nil {
		t.Fatal(err)
	}
	var table map[string]string
	if err := json.Unmarshal(raw, &table); err != nil {
		t.Fatalf("locale %s: %v", locale, err)
	}
	longest := ""
	for _, key := range chessStatusKeys {
		text := table[key]
		if len([]rune(text)) > len([]rune(longest)) {
			longest = text
		}
	}
	composed := strings.Join([]string{
		table["desktop.chess_checkmate"],
		table["desktop.chess_white_wins"],
		table["desktop.chess_game_over_win"],
	}, " — ")
	if len([]rune(composed)) > len([]rune(longest)) {
		longest = composed
	}
	return longest
}

// TestChessDesktopHeadKeepsTurnTextInside covers the head row above the board:
// the turn status is a pill that holds its text, and the head keeps its own
// width, so the pane column must not grow with it.
func TestChessDesktopHeadKeepsTurnTextInside(t *testing.T) {
	browser := personalRadioBrowser(t)
	translations, err := ui.Content.ReadFile("lang/desktop/de.json")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/desktop-app-chess.css"><style>html,body{width:100%%;height:100%%;margin:0;overflow:hidden}body{background:#0d1420}.host{height:100%%;width:100%%}</style><body data-theme="standard"><div class="host" id="app"></div><script>window.I18N=%s;window.errors=[];addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));</script><script src="/js/desktop/apps/chess-fx.js"></script><script>
const ctx={t:k=>I18N[k]||k,esc:s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),iconMarkup:(k,fb,cls)=>'<span class="'+(cls||'')+'" aria-hidden="true">'+(fb||k)+'</span>',api:async()=>({})};
document.getElementById('app').innerHTML=window.renderChessTemplate(ctx,{k:'♚'});
document.querySelector('.vd-chess').classList.add('is-your-turn');
window.fixtureReady=true;
</script>`, translations)
	})
	mux.Handle("/", http.FileServer(http.FS(ui.Content.FS)))
	origin := httptest.NewServer(mux)
	defer origin.Close()
	page := browser.MustPage(origin.URL + "/fixture").Timeout(45 * time.Second)
	defer page.Close()
	page.MustWait(`()=>!!window.fixtureReady&&!!document.querySelector('.vd-chess-status-label')`)

	setStatus := func(text string) {
		page.MustEval(`()=>{document.querySelector('.vd-chess-status-label').textContent=` + fmt.Sprintf("%q", text) + `;return true;}`)
	}

	// The pill holds the whole text: the label is never cut and never leaves
	// the pill, at every window width the chess app can get.
	inside := `()=>{const status=document.querySelector('.vd-chess-status');const label=status.querySelector('.vd-chess-status-label');if(!label)return false;const box=status.getBoundingClientRect(),text=label.getBoundingClientRect();return text.right<=box.right+0.5&&text.left>=box.left-0.5;}`
	// The head stays inside the pane and the window never scrolls sideways.
	contained := `()=>{const app=document.querySelector('.vd-chess');const pane=document.querySelector('.vd-chess-board-pane');const head=document.querySelector('.vd-chess-pane-head');return head.getBoundingClientRect().right<=pane.getBoundingClientRect().right+0.5&&head.scrollWidth<=head.clientWidth+1&&app.scrollWidth<=app.clientWidth+1;}`

	widths := []int{1440, 1200, 1000, 900, 821, 820, 760, 720, 640, 560, 440, 360}
	for _, locale := range chessStatusLocaleFiles {
		status := longestChessStatusText(t, locale)
		if status == "" {
			// A locale without chess translations falls back to the default text.
			continue
		}
		setStatus(status)
		for _, width := range widths {
			page.MustSetViewport(width, 900, 1, false)
			if !page.MustEval(inside).Bool() {
				t.Fatalf("locale %s: the turn text leaves its pill at %dpx (%q)", locale, width, status)
			}
			if !page.MustEval(contained).Bool() {
				t.Fatalf("locale %s: the head row leaves the pane at %dpx (%q)", locale, width, status)
			}
		}
	}

	// At the window sizes the app really runs in, the turn text is shown whole.
	setStatus(longestChessStatusText(t, "de"))
	for _, width := range []int{1440, 1200, 820, 720} {
		page.MustSetViewport(width, 900, 1, false)
		if !page.MustEval(`()=>{const label=document.querySelector('.vd-chess-status-label');return label.scrollWidth<=label.clientWidth+1;}`).Bool() {
			t.Fatalf("the turn text is shortened at %dpx", width)
		}
	}

	// A long message shortens with an ellipsis instead of pushing the window.
	setStatus("Du bist am Zug - ein sehr langer Statustext, der prueft, ob die Pille die Ellipse zeigt und das Fenster ruhig bleibt.")
	page.MustSetViewport(720, 900, 1, false)
	if !page.MustEval(`()=>{const label=document.querySelector('.vd-chess-status-label');const status=label.parentElement;const box=status.getBoundingClientRect(),text=label.getBoundingClientRect();return text.right<=box.right+0.5&&label.scrollWidth>label.clientWidth&&getComputedStyle(label).textOverflow==='ellipsis';}`).Bool() {
		t.Fatal("a long turn text is cut instead of shortened with an ellipsis")
	}
	if !page.MustEval(contained).Bool() {
		t.Fatal("a long turn text pushes the head row out of the pane")
	}

	if got := page.MustEval(`()=>JSON.stringify(window.errors)`).Str(); got != "[]" {
		t.Fatal("browser errors", got)
	}
}
