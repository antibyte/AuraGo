package server

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"
	fb "aurago/internal/fritzbox"
	"aurago/internal/security"
)

// A nested guest network deliberately uses a different index and control path
// than the built-in integration. All traffic stays on this local test server.
func TestDesktopFritzDeluxeIndependentGuestAccess(t *testing.T) {
	var writes atomic.Int32
	var holdRadio atomic.Bool
	var radioReads, channelReads atomic.Int32
	entered, resume := make(chan struct{}), make(chan struct{})
	router := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/login_sid.lua":
			fmt.Fprint(w, "<SessionInfo><Challenge>fixture</Challenge><SID>1234567812345678</SID></SessionInfo>")
		case "/tr64desc.xml":
			fmt.Fprint(w, `<root><device><serviceList><service><serviceType>urn:dslforum-org:service:DeviceInfo:1</serviceType><controlURL>/upnp/control/info</controlURL><SCPDURL>/info.xml</SCPDURL></service></serviceList>
 <deviceList><device><serviceList><service><serviceType>urn:dslforum-org:service:WLANConfiguration:7</serviceType><controlURL>/upnp/control/visitor</controlURL><SCPDURL>/radio.xml</SCPDURL></service></serviceList></device></deviceList></device></root>`)
		case "/radio.xml", "/info.xml":
			fmt.Fprint(w, `<scpd><actionList><action><name>GetInfo</name></action><action><name>X_AVM-DE_GetWLANExtInfo</name></action><action><name>GetChannelInfo</name></action><action><name>SetEnable</name></action></actionList></scpd>`)
		case "/upnp/control/info", "/upnp/control/visitor":
			header := strings.Trim(r.Header.Get("SoapAction"), "\"")
			_, act, _ := strings.Cut(header, "#")
			value := "<NewModelName>Test Cable</NewModelName><NewSerialNumber>hidden-serial</NewSerialNumber>"
			if r.URL.Path == "/upnp/control/visitor" {
				switch act {
				case "GetInfo":
					radioReads.Add(1)
					if holdRadio.CompareAndSwap(true, false) {
						close(entered)
						select {
						case <-resume:
						case <-r.Context().Done():
						}
					}
					value = fmt.Sprintf("<NewEnable>%d</NewEnable><NewSSID>Guests</NewSSID>", writes.Load())
				case "GetChannelInfo":
					channelReads.Add(1)
					value = "<NewChannel>11</NewChannel>"
				case "X_AVM-DE_GetWLANExtInfo":
					value = "<NewX_AVM-DE_APType>guest</NewX_AVM-DE_APType>"
				case "SetEnable":
					b, _ := io.ReadAll(r.Body)
					if !strings.Contains(string(b), "<NewEnable>1</NewEnable>") {
						t.Error("wrong target state")
					}
					writes.Add(1)
					value = ""
				}
			}
			fmt.Fprintf(w, "<Envelope><Body><%sResponse>%s</%sResponse></Body></Envelope>", act, value, act)
		default:
			http.NotFound(w, r)
		}
	}))
	defer router.Close()
	u, _ := url.Parse(router.URL)
	cfg := &config.Config{}
	cfg.FritzBox.Host = u.Hostname()
	cfg.FritzBox.Port, _ = strconv.Atoi(u.Port())
	cfg.FritzBox.WebPort = cfg.FritzBox.Port
	cfg.FritzBox.Password = "fixture-only"
	cfg.FritzBox.Network.ReadOnly = true
	cfg.VirtualDesktop.Enabled = true
	cfg.Auth.Enabled = true
	cfg.Auth.SessionSecret = "test-session"
	s := &Server{Cfg: cfg}
	rt := newDeluxeRuntime(s)
	call := func(path, body, origin string, cookie *http.Cookie) *httptest.ResponseRecorder {
		method := "GET"
		if body != "" {
			method = "POST"
		}
		r := httptest.NewRequest(method, "http://example.test"+deluxeRoot+path, strings.NewReader(body))
		if cookie != nil {
			r.AddCookie(cookie)
		}
		r.Header.Set("Origin", origin)
		w := httptest.NewRecorder()
		rt.ServeHTTP(w, r)
		return w
	}
	admin := &http.Cookie{Name: sessionCookieName, Value: createSessionValue(cfg.Auth.SessionSecret, time.Now().Add(time.Hour))}
	origin := "http://example.test"
	if w := call("status", "", origin, nil); w.Code != 401 {
		t.Fatalf("anonymous status %d", w.Code)
	}
	if w := call("connect", `{"reuse":true}`, origin, admin); w.Code != 200 {
		t.Fatalf("connect: %d %s", w.Code, w.Body)
	}
	defer rt.sessions["admin"].close()
	t.Run("independent overview reads", func(t *testing.T) {
		holdRadio.Store(true)
		asyncRead := func(path string) <-chan *httptest.ResponseRecorder {
			done := make(chan *httptest.ResponseRecorder, 1)
			go func() { done <- call(path, "", origin, admin) }()
			return done
		}
		wait := func(done <-chan *httptest.ResponseRecorder) *httptest.ResponseRecorder {
			select {
			case result := <-done:
				return result
			case <-time.After(4 * time.Second):
				t.Fatal("blocked by another router section")
			}
			return nil
		}
		first := asyncRead("wlan?summary=1")
		select {
		case <-entered:
		case <-time.After(4 * time.Second):
			close(resume)
			t.Fatal("wireless request never reached the router")
		}
		func() {
			defer close(resume)
			if w := wait(asyncRead("internet?summary=1")); w.Code != 200 {
				t.Fatal("Internet card unavailable")
			}
			if w := wait(asyncRead("capabilities")); w.Code != 200 {
				t.Fatal("navigation blocked")
			}
		}()
		if w := wait(first); w.Code != 200 || !strings.Contains(w.Body.String(), `"Kind":"guest"`) || strings.Contains(w.Body.String(), "Guests") || channelReads.Load() != 0 {
			t.Fatal("wireless overview requested unnecessary details")
		}
		if w := call("wlan?summary=1", "", origin, admin); w.Code != 200 || radioReads.Load() != 1 {
			t.Fatal("overview did not reuse short-lived snapshot")
		}
		if w := call("wlan?summary=1&refresh=1", "", origin, admin); w.Code != 200 || radioReads.Load() != 2 {
			t.Fatal("manual refresh did not bypass the snapshot")
		}
		if w := call("channels?summary=1", "", origin, admin); w.Code != 404 {
			t.Fatal("invalid overview section accepted")
		}
	})
	overview := call("wlan", "", origin, admin)
	if channelReads.Load() != 1 || !strings.Contains(overview.Body.String(), `"Channel":"11"`) {
		t.Fatal("overview leaked into full wireless details")
	}
	var snapshot struct {
		Revision string
		Radios   []fb.Radio
	}
	if json.Unmarshal(overview.Body.Bytes(), &snapshot) != nil || len(snapshot.Radios) != 1 || snapshot.Radios[0].Kind != "guest" || !snapshot.Radios[0].Switchable {
		t.Fatalf("unexpected radios %s", overview.Body)
	}
	if strings.Contains(overview.Body.String(), "hidden-serial") {
		t.Fatal("serial exposed")
	}
	body := fmt.Sprintf(`{"revision":%q,"confirmed":true,"action":"wifi","target":%q,"before":"0","value":"1"}`, snapshot.Revision, snapshot.Radios[0].ID)
	if call("action", body, "http://other.test", admin).Code != 403 {
		t.Fatal("foreign origin accepted")
	}
	cfg.VirtualDesktop.ReadOnly = true
	if call("action", body, origin, admin).Code != 403 {
		t.Fatal("read-only allowed write")
	}
	cfg.VirtualDesktop.ReadOnly = false
	if w := call("action", body, origin, admin); w.Code != 200 {
		t.Fatalf("guest write: %d %s", w.Code, w.Body)
	}
	if call("action", body, origin, admin).Code != 409 || writes.Load() != 1 {
		t.Fatal("duplicate command replayed")
	}
	if !strings.Contains(call("wlan", "", origin, admin).Body.String(), `"Enabled":true`) {
		t.Fatal("stale guest state")
	}
	if !strings.Contains(call("wlan?summary=1", "", origin, admin).Body.String(), `"Enabled":true`) {
		t.Fatal("stale overview after guest change")
	}
	if _, err := fb.NewClientContext(context.Background(), *cfg); err == nil || cfg.FritzBox.Enabled || !cfg.FritzBox.Network.ReadOnly {
		t.Fatal("app changed agent admission")
	}
	cfg.Auth.Enabled = false
	if call("wlan", "", origin, nil).Code != 401 || call("connect", `{"reuse":true}`, origin, nil).Code != 403 {
		t.Fatal("auth-off exposed credentials")
	}
	fresh := call("connect", `{"password":"fixture-only"}`, origin, nil)
	if fresh.Code != 200 || len(fresh.Result().Cookies()) != 1 {
		t.Fatalf("temporary login: %d", fresh.Code)
	}
	session := fresh.Result().Cookies()[0]
	defer rt.sessions[session.Value].close()
	if call("wlan", "", origin, session).Code != 200 || call("wlan", "", origin, nil).Code != 401 {
		t.Fatal("temporary access not scoped")
	}
}

func TestFritzDeluxeReconcile(t *testing.T) {
	var state deluxeMailboxState
	a, b, c := fb.Message{ID: "a"}, fb.Message{ID: "b"}, fb.Message{ID: "c"}
	state.reconcile([]fb.Mailbox{{Index: 0, Messages: []fb.Message{a, b}}, {Index: 3, Messages: []fb.Message{}}})
	if len(state.Jobs) != 2 || state.Jobs["a"].State != "history" {
		t.Fatal("backlog queued")
	}
	raw, _ := json.Marshal(state)
	var next deluxeMailboxState
	if err := json.Unmarshal(raw, &next); err != nil {
		t.Fatal(err)
	}
	boxes := []fb.Mailbox{{Index: 0, Messages: []fb.Message{b, c}}, {Index: 3, Messages: []fb.Message{{ID: "d"}}}}
	if !next.reconcile(boxes) || next.reconcile(boxes) || len(next.Jobs) != 3 || next.Jobs["b"].State != "history" || next.Jobs["c"].State != "waiting" || next.Jobs["d"].State != "waiting" {
		t.Fatal("equal count replacement, mailbox identity or dedup failure")
	}
	if next.reconcile([]fb.Mailbox{{Index: 0, Error: "offline"}}) || len(next.Jobs) != 3 {
		t.Fatal("failed fetch purged jobs")
	}
}

func TestFritzDeluxeCableTuningOrder(t *testing.T) {
	const exported = "avm=1&freq=386&bw=8&msys=dvbc&mtype=256qam&sr=6900&specinv=1&pids=0,16,20"
	const cached = "avm=1&bw=8&freq=386&msys=dvbc&mtype=256qam&pids=0,16,20&specinv=1&sr=6900"
	const playlist = "#EXTM3U\r\n#EXTINF:0,Example HD\r\n#EXTVLCOPT:network-caching=1000\r\nrtsp://192.0.2.1:554/?"
	rows := deluxeCableList(playlist+exported+"\r\n", "fixture")
	if len(rows) != 1 || rows[0].Query != exported {
		t.Fatal("router tuning order changed at import")
	}
	const target = "rtsp://192.0.2.9:554/?" + exported
	if deluxeCableSource(t.Context(), "192.0.2.9", cached) != target || deluxeCableSource(t.Context(), "192.0.2.9", rows[0].Query) != target {
		t.Fatal("FFmpeg target must use the connected router and native tuning order")
	}
	for _, host := range []string{"::1", "0.0.0.0", "224.0.0.1", "255.255.255.255"} {
		if deluxeCableSource(t.Context(), host, exported) != "" {
			t.Fatal("unexpected RTSP address accepted")
		}
	}
	for _, query := range []string{rows[0].Query, cached, strings.ReplaceAll(exported, ",", "%2C")} {
		if deluxeTuneQuery(query) != exported {
			t.Fatal("RTSP target must follow FRITZ!Box ordering")
		}
	}
	other := "freq=402&msys=dvbc&sr=6900&mtype=64qam&pids=0,17"
	if deluxeTuneQuery(other) != other {
		t.Fatal("custom station order changed")
	}
	for _, extra := range []string{"&url=foreign", "&freq=123", "&sr=1", "&%66req=1", "%26fe%3D0", "&fe=%0a", "&"} {
		if deluxeTuneQuery(exported+extra) != "" {
			t.Fatal("invalid options accepted")
		}
	}
}

func TestFritzDeluxeTuningData(t *testing.T) {
	raw := "#EXTM3U\n#EXTINF:0,Sample HD\nrtsp://192.0.2.1:554/?avm=1&freq=386&msys=dvbc&sr=6900&pids=0,16,20\n"
	rows := deluxeCableList(raw+"#EXTINF:0,Other\nhttp://example.test/stream\n#EXTINF:0,Injected\nrtsp://example.test/?freq=1&msys=dvbc&pids=1&url=abc\n", "test")
	if len(rows) != 1 || strings.Contains(rows[0].Query, "192.0.2") || !strings.Contains(rows[0].Query, "pids=0,16,20") {
		t.Fatal("unexpected tuning data")
	}
	if deluxeCableList(strings.ReplaceAll(raw, "386", "460"), "test")[0].ID != rows[0].ID || deluxeCableList(raw, "second")[0].ID == rows[0].ID {
		t.Fatal("unstable or cross-router ID")
	}
}

// Use a real Vault and the regular Whisper transport. Nothing leaves loopback.
func TestFritzDeluxeVoicemailLifecycle(t *testing.T) {
	var recording, uploads, marks atomic.Int32
	var read atomic.Bool
	var index atomic.Int32
	index.Store(7)
	router := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/login_sid.lua":
			fmt.Fprint(w, "<SessionInfo><SID>1234567812345678</SID></SessionInfo>")
		case "/tr64desc.xml":
			fmt.Fprint(w, `<root><device><serviceList><service><serviceType>urn:dslforum-org:service:DeviceInfo:1</serviceType><controlURL>/upnp/control/info</controlURL><SCPDURL>/info.xml</SCPDURL></service><service><serviceType>urn:dslforum-org:service:X_AVM-DE_TAM:1</serviceType><controlURL>/upnp/control/tam</controlURL><SCPDURL>/tam.xml</SCPDURL></service></serviceList></device></root>`)
		case "/info.xml", "/tam.xml":
			fmt.Fprint(w, `<scpd><actionList><action><name>GetInfo</name></action><action><name>GetList</name></action><action><name>GetMessageList</name></action><action><name>MarkMessage</name></action></actionList></scpd>`)
		case "/upnp/control/info", "/upnp/control/tam":
			_, act, _ := strings.Cut(strings.Trim(r.Header.Get("SoapAction"), "\""), "#")
			var data string
			switch act {
			case "GetInfo":
				data = "<NewModelName>DSL fixture</NewModelName><NewSerialNumber>fixture</NewSerialNumber>"
			case "GetList":
				data = "<NewTAMList>" + html.EscapeString("<List><Item><Index>2</Index><Name>Test</Name><Enable>1</Enable><Display>1</Display></Item></List>") + "</NewTAMList>"
			case "GetMessageList":
				data = "<NewURL>/tamcalllist.lua</NewURL>"
			case "MarkMessage":
				b, _ := io.ReadAll(r.Body)
				if !strings.Contains(string(b), "<NewMessageIndex>4</NewMessageIndex>") || !strings.Contains(string(b), "<NewIndex>2</NewIndex>") {
					t.Error("stale index used")
				}
				marks.Add(1)
				read.Store(true)
			}
			fmt.Fprintf(w, "<Envelope><Body><%sResponse>%s</%sResponse></Body></Envelope>", act, data, act)
		case "/tamcalllist.lua":
			fresh := 1
			if read.Load() {
				fresh = 0
			}
			fmt.Fprintf(w, "<Root><Message><Index>%d</Index><New>%d</New><Number>01234</Number><Path>/data/tam/rec/rec.%d</Path></Message></Root>", index.Load(), fresh, recording.Load())
		case "/data/tam/rec/rec.1", "/data/tam/rec/rec.2":
			fmt.Fprint(w, "RIFF0000WAVEfixture")
		case "/v1/audio/transcriptions":
			b, _ := io.ReadAll(r.Body)
			if !strings.Contains(string(b), "WAVEfixture") || strings.Contains(string(b), "01234") {
				t.Error("unexpected provider payload")
			}
			if uploads.Add(1) > 1 {
				http.Error(w, "inconclusive", 502)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"text":"Anruf & Test"}`)
		default:
			http.NotFound(w, r)
		}
	}))
	defer router.Close()
	u, _ := url.Parse(router.URL)
	port, _ := strconv.Atoi(u.Port())
	cfg := &config.Config{}
	cfg.Auth.Enabled = true
	cfg.VirtualDesktop.Enabled = true
	cfg.Whisper.BaseURL = router.URL + "/v1"
	cfg.Whisper.Model = "whisper-1"
	vault, err := security.NewVault(strings.Repeat("12", 32), filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	s := &Server{Cfg: cfg, Vault: vault}
	rt := newDeluxeRuntime(s)
	d := newDeluxeSession(context.Background(), deluxeProfile{Connection: fb.Connection{Host: u.Hostname(), Port: port, WebPort: port, Password: "fixture-only"}}, true)
	defer d.close()
	if err := d.open(); err != nil {
		t.Fatal(err)
	}
	rt.syncMail(d)
	if len(d.profile.Mail.Jobs) != 1 || uploads.Load() != 0 {
		t.Fatal("initial baseline missing or uploaded")
	}
	recording.Store(1)
	rt.syncMail(d)
	if uploads.Load() != 1 {
		t.Fatalf("expected new recording, jobs: %+v", d.profile.Mail.Jobs)
	}
	d.close()
	rt = newDeluxeRuntime(s)
	d = rt.get("admin")
	if d == nil {
		t.Fatal("no saved connection")
	}
	defer d.close()
	rt.syncMail(d)
	boxes, err := d.box.Mailboxes()
	if err != nil || len(boxes) != 1 || len(boxes[0].Messages) != 1 {
		t.Fatal("mailbox not restored")
	}
	d.annotate(boxes)
	m := boxes[0].Messages[0]
	if m.Text != "Anruf & Test" || m.Read || uploads.Load() != 1 {
		t.Fatalf("transcript or dedup failure: %q, %q", m.Text, m.State)
	}
	index.Store(4)
	if err := d.box.ChangeMessage(2, m.ID, false, true); err != nil || marks.Load() != 1 {
		t.Fatalf("mark read: %v", err)
	}
	recording.Store(2)
	if d.box.ChangeMessage(2, m.ID, false, false) == nil || marks.Load() != 1 {
		t.Fatal("stale message accepted")
	}
	rt.syncMail(d)
	d.close()
	rt = newDeluxeRuntime(s)
	d = rt.get("admin")
	defer d.close()
	rt.syncMail(d)
	if uploads.Load() != 2 {
		t.Fatal("uncertain transcription replayed or skipped")
	}
	for _, job := range d.profile.Mail.Jobs {
		if job.State != "unknown" {
			t.Fatal("missing unknown state")
		}
	}
}

func TestFritzDeluxeTVStartup(t *testing.T) {
	for _, tc := range []struct {
		name string
		want int
	}{
		{"ready", http.StatusOK},
		{"launch failed", http.StatusServiceUnavailable},
		{"early exit", http.StatusBadGateway},
		{"timeout", http.StatusGatewayTimeout},
		{"abandoned", 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			d := newDeluxeSession(t.Context(), deluxeProfile{}, false)
			defer d.close()
			ctx, cancel := context.WithCancel(d.ctx)
			defer cancel()
			r := httptest.NewRequestWithContext(t.Context(), "POST", deluxeRoot+"tv/sessions", nil)
			owner := &http.Cookie{Name: sessionCookieName, Value: "viewer"}
			r.AddCookie(owner)
			st := &deluxeStream{id: deluxeID(), dir: t.TempDir(), owner: deluxeViewer(r), converted: true, cancel: cancel, done: make(chan struct{})}
			d.streams[st.id] = st
			timeout := 3 * time.Second
			const manifest = "#EXTM3U\n#EXTINF:2,\nseg0.ts\n"
			switch tc.name {
			case "launch failed":
				st.startFailed = !deluxeRunTV(ctx, filepath.Join(st.dir, "missing-ffmpeg"), nil, st.dir, false)
				close(st.done)
			case "ready", "early exit":
				if err := os.WriteFile(filepath.Join(st.dir, "index.m3u8"), []byte(manifest), 0600); err != nil {
					t.Fatal(err)
				}
				if tc.name == "early exit" {
					close(st.done)
				}
			case "timeout":
				timeout = 10 * time.Millisecond
			case "abandoned":
				requestCtx, abandon := context.WithCancel(r.Context())
				r = r.WithContext(requestCtx)
				abandon()
			}
			w := httptest.NewRecorder()
			st.publish(w, r, timeout)
			if tc.want == 0 {
				if ctx.Err() == nil || w.Body.Len() != 0 {
					t.Fatal("abandoned startup must cancel the tuner without publishing a response")
				}
				return
			}
			if w.Code != tc.want {
				t.Fatalf("got status %d, want %d", w.Code, tc.want)
			}
			if tc.want != http.StatusOK {
				reason := "unavailable"
				if tc.name == "launch failed" {
					reason = "ffmpeg"
				}
				if strings.Contains(w.Body.String(), st.id) || !strings.Contains(w.Body.String(), reason) {
					t.Fatal("failed startup advertised a lease or omitted its error")
				}
				if tc.name == "timeout" && ctx.Err() == nil {
					t.Fatal("timed out tuner is still running")
				}
				return
			}
			var lease struct {
				ID, URL   string
				Converted bool
			}
			if json.Unmarshal(w.Body.Bytes(), &lease) != nil || lease.ID != st.id || !lease.Converted || lease.URL != deluxeRoot+"tv/sessions/"+st.id+"/index.m3u8" {
				t.Fatal("unexpected cable lease")
			}
			for _, method := range []string{"GET", "DELETE"} {
				path := st.id
				if method == "GET" {
					path += "/index.m3u8"
				}
				req := httptest.NewRequest(method, deluxeRoot+"tv/sessions/"+path, nil)
				other := httptest.NewRecorder()
				d.serveStream(other, req, path)
				if other.Code != http.StatusNotFound || ctx.Err() != nil {
					t.Fatalf("another viewer could %s this stream", method)
				}
				req.AddCookie(owner)
				result := httptest.NewRecorder()
				d.serveStream(result, req, path)
				if method == "GET" && (result.Code != http.StatusOK || result.Body.String() != manifest) {
					t.Fatal("first manifest was not available at publication")
				}
				if method == "DELETE" && (result.Code != http.StatusNoContent || ctx.Err() == nil) {
					t.Fatal("owner could not release the stream")
				}
			}
		})
	}
}

func TestFritzDeluxeHLS(t *testing.T) {
	bin, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("FFmpeg unavailable")
	}
	src, _ := filepath.Abs("../../ui/testdata/teevee-test.ts")
	for _, convert := range []bool{false, true} {
		dir := t.TempDir()
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		started := deluxeRunTV(ctx, bin, []string{"-i", src}, dir, convert)
		cancel()
		if !started {
			t.Fatalf("convert %t: could not launch cable pipeline", convert)
		}
		m, _ := os.ReadFile(filepath.Join(dir, "index.m3u8"))
		seg, _ := os.ReadFile(filepath.Join(dir, "seg0.ts"))
		if !strings.Contains(string(m), "seg0.ts") || len(seg) < 188 {
			t.Fatal("incomplete HLS")
		}
	}
}
