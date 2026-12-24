package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/proto"
)

// TestDesktopAppModuleScriptsBrowser runs a generated app with module, defer,
// async and nomodule scripts in the frame the production shell creates for it.
func TestDesktopAppModuleScriptsBrowser(t *testing.T) {
	browser := personalRadioBrowser(t)
	source, err := os.ReadFile("../../ui/js/desktop/apps/quickconnect-launchpad-chat.js")
	if err != nil {
		t.Fatal(err)
	}
	fixture := `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
const SDK_CHANNEL_FRAGMENT_KEY='__aurago_sdk_channel',SDK_CHANNEL_ORIGINAL_HASH_KEY='__aurago_sdk_original_hash';
const t=key=>key,state={activeWindowId:''},beginSDKChannelHandshake=()=>{};
const api=async url=>{const r=await fetch(url,{credentials:'same-origin'});if(!r.ok)throw new Error(r.status+' '+await r.text());return r.json();};
window.addEventListener('message',e=>{if(e.data&&e.data.type==='module-report')window.report=e.data;});
`
	for _, name := range []string{"desktopFileURL", "desktopEmbedURL", "newDesktopSDKChannel", "addDesktopSDKChannelFragment", "desktopSDKChannelFromURL", "makeSandboxedFrame", "focusDesktopFrame"} {
		fixture += extractBrowserTestFunction(t, string(source), name) + "\n"
	}
	fixture += `(async()=>{const src=await desktopEmbedURL('Apps/modapp/index.html');window.frameSrc=src;
document.body.appendChild(makeSandboxedFrame(src,'modapp','','w1','app-frame','Module app'));})().catch(e=>{window.fixtureError=String(e);});
</script></body></html>`

	files := map[string]string{
		"index.html": `<!doctype html><html><head><meta charset="utf-8">
<script src="js/plain.js"></script>
<script defer src="js/deferred.js"></script>
<script async src="js/async.js"></script>
<script type="module" src="js/app.mjs"></script>
<script nomodule src="js/legacy.js"></script>
</head><body><main id="root"></main>
<script src="js/end.js"></script>
<script type="module">
import { part } from './js/lib/part.mjs';
window.__note(part === 'part' ? 'inline' : 'inline-broken');
</script>
</body></html>`,
		"js/plain.js": `window.__log=[];window.__errors=[];
window.__note=name=>window.__log.push({name,root:!!document.getElementById('root')});
addEventListener('error',e=>window.__errors.push(String(e.message||'failed to load '+((e.target&&e.target.src)||'inline module'))),true);
addEventListener('unhandledrejection',e=>window.__errors.push(String(e.reason)));
let sent=false;
const report=()=>{if(sent)return;sent=true;parent.postMessage({type:'module-report',log:window.__log,origin:window.origin,
entryRuns:window.__entryRuns||0,lazy:window.__lazy||'',data:window.__data||'',errors:window.__errors},'*');};
addEventListener('load',()=>Promise.resolve(window.__work).catch(e=>window.__errors.push(String(e))).then(()=>setTimeout(report,100)));
setTimeout(report,5000);
window.__note('plain');`,
		"js/deferred.js": `window.__note('deferred');`,
		"js/async.js":    `window.__note('async');`,
		"js/legacy.js":   `window.__note('legacy');`,
		"js/end.js":      `window.__note('end');`,
		"js/app.mjs": `import { part } from './lib/part.mjs';
import { cycle } from './lib/cycle.mjs';
window.__entryRuns=(window.__entryRuns||0)+1;
window.__note(part==='part'&&cycle==='cycle'?'app':'app-broken');
window.__work=Promise.all([
  import('./lazy.mjs').then(m=>{window.__lazy=m.lazy;}),
  fetch(new URL('../data.json',import.meta.url)).then(r=>r.json()).then(d=>{window.__data=d.value;}),
]);`,
		"js/lib/part.mjs":  `export const part='part';`,
		"js/lib/cycle.mjs": "import '../app.mjs';\nexport const cycle='cycle';",
		"js/lazy.mjs":      `export const lazy='lazy';`,
		"data.json":        `{"value":"data"}`,
	}

	// Login off runs first: cookies are shared across ports of the test host.
	for _, mode := range []struct {
		name, secret string
		auth         bool
	}{{name: "login off"}, {name: "login on", secret: "desktop-app-module-browser-secret", auth: true}} {
		t.Run(mode.name, func(t *testing.T) {
			s, mux := newDesktopModuleAppServer(t, mode.auth, mode.secret, "modapp", files)
			mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				_, _ = w.Write([]byte(fixture))
			})
			server := httptest.NewServer(desktopTicketMiddleware(gzipMiddleware(securityHeadersMiddleware(authMiddleware(s, mux), false, false))))
			t.Cleanup(server.Close)

			tab, err := browser.Page(proto.TargetCreateTarget{URL: "about:blank"})
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = tab.Close() })
			page := tab.Timeout(30 * time.Second)
			if mode.auth {
				err = page.SetCookies([]*proto.NetworkCookieParam{{
					Name: sessionCookieName, Value: createSessionValue(mode.secret, time.Now().Add(time.Hour)),
					URL: server.URL, HTTPOnly: true, SameSite: proto.NetworkCookieSameSiteStrict,
				}})
				if err != nil {
					t.Fatal(err)
				}
			}
			if err := page.Navigate(server.URL + "/fixture"); err != nil {
				t.Fatal(err)
			}
			if err := page.WaitLoad(); err != nil {
				t.Fatal(err)
			}
			result, err := page.Eval(`async()=>{const end=Date.now()+15000;while(Date.now()<end&&!window.report&&!window.fixtureError)await new Promise(r=>setTimeout(r,20));
return JSON.stringify({report:window.report||null,fixtureError:window.fixtureError||'',frame:String(window.frameSrc||'').split('#')[0]});}`)
			if err != nil {
				t.Fatal(err)
			}
			var got struct {
				Report *struct {
					Log []struct {
						Name string `json:"name"`
						Root bool   `json:"root"`
					} `json:"log"`
					Origin    string   `json:"origin"`
					EntryRuns int      `json:"entryRuns"`
					Lazy      string   `json:"lazy"`
					Data      string   `json:"data"`
					Errors    []string `json:"errors"`
				} `json:"report"`
			}
			if err := json.Unmarshal([]byte(result.Value.Str()), &got); err != nil || got.Report == nil {
				t.Fatalf("no report from the app frame (%v): %s", err, result.Value.Str())
			}
			defer func() {
				if t.Failed() {
					var raw any
					_ = json.Unmarshal([]byte(result.Value.Str()), &raw)
					pretty, _ := json.MarshalIndent(raw, "", " ")
					t.Logf("report: %s", pretty)
				}
			}()
			report := got.Report
			at, root := map[string]int{}, map[string]bool{}
			for i, entry := range report.Log {
				at[entry.Name], root[entry.Name] = i+1, entry.Root
			}
			check := func(ok bool, what string) {
				t.Helper()
				if !ok {
					t.Error(what)
				}
			}
			check(report.Origin == "null", "the frame must keep its opaque origin")
			check(report.EntryRuns == 1, "the module entry must run exactly once")
			check(report.Lazy == "lazy", "dynamic import did not arrive")
			check(report.Data == "data", "fetch relative to import.meta.url did not arrive")
			check(at["legacy"] == 0, "nomodule script ran")
			check(at["plain"] == 1 && !root["plain"], "plain head script must run first, before #root exists")
			check(at["end"] > 0 && root["end"] && at["end"] < at["deferred"], "body script must run with #root and before the deferred one")
			check(root["deferred"] && at["deferred"] < at["app"], "defer script must see #root and run before the module")
			check(at["async"] > 0, "async script did not run")
			check(at["app"] > 0 && at["inline"] > at["app"], "inline module must run after the module entry")
			check(len(report.Errors) == 0, "app errors: "+strings.Join(report.Errors, " | "))
		})
	}
}
