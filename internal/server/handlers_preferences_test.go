package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"aurago/internal/agent"
)

func TestWebSpeakerPreferencesStayInOneBrowser(t *testing.T) {
	before := agent.GetVoiceMode()
	t.Cleanup(func() { agent.SetVoiceMode(before) })
	agent.SetVoiceMode(false)
	s := newOperatorCommandTestServer(t)
	handler := handlePreferences(s)
	const endpoint = "https://example.test/api/preferences"
	post := func(body string) *http.Cookie {
		t.Helper()
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodPost, endpoint, strings.NewReader(body)))
		cookies := w.Result().Cookies()
		if GetSpeakerMode() || w.Code != http.StatusOK || len(cookies) != 1 {
			t.Fatalf("preference escaped browser or was not saved: global=%v status=%d cookies=%d", GetSpeakerMode(), w.Code, len(cookies))
		}
		c := cookies[0]
		if !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode || c.Path != "/" || c.Domain != "" || !c.Expires.IsZero() {
			t.Fatal("expected a host-only session preference for both API and chat")
		}
		return c
	}
	check := func(cookie *http.Cookie, want bool) {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, endpoint, nil)
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		var prefs SessionPreferences
		if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &prefs) != nil || prefs.SpeakerMode != want {
			t.Fatalf("got speaker=%v status=%d, want %v", prefs.SpeakerMode, w.Code, want)
		}
	}
	loud := post(`{"speaker_mode":true}`)
	quiet := post(`{"speaker_mode":false}`)
	check(quiet, false)
	check(loud, true)
	check(nil, false)
	agent.SetVoiceMode(true)
	check(quiet, false)
	check(nil, true)
	// Toggle from the browser's own value without changing the operator default.
	cmd := recordChatCommand(t, s, "/voice", map[string]string{"Cookie": loud.Name + "=" + loud.Value})
	if cmd.Code != http.StatusOK || len(cmd.Result().Cookies()) != 1 || !GetSpeakerMode() {
		t.Fatal("web /voice must update only this browser")
	}
	check(cmd.Result().Cookies()[0], false)
	check(loud, true)
	// Explicit web commands must also read and write only the supplied preference.
	for _, v := range []struct {
		input string
		from  *http.Cookie
		want  bool
	}{
		{"/voice on", quiet, true},
		{"/voice off", loud, false},
		{"/voice", quiet, true},
	} {
		reply := recordChatCommand(t, s, v.input, map[string]string{"Cookie": v.from.Name + "=" + v.from.Value})
		if reply.Code != http.StatusOK || len(reply.Result().Cookies()) != 1 || !GetSpeakerMode() {
			t.Fatalf("%s changed the operator default or missed the browser", v.input)
		}
		check(reply.Result().Cookies()[0], v.want)
	}
	follow := recordChatCommand(t, s, "/voice off", map[string]string{
		"X-Internal-FollowUp": "true", "X-Internal-Token": s.internalToken,
	})
	if len(follow.Result().Cookies()) != 0 || !GetSpeakerMode() {
		t.Fatal("an internal follow-up must not change any speaker setting")
	}
	if _, handled, err := handleDesktopSlashCommand(s, desktopChatSessionID, "/voice off"); err != nil || !handled || GetSpeakerMode() {
		t.Fatal("a non-browser operator command must still control the default")
	}
	check(loud, true)
}
