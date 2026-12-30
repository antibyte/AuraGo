package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"

	"aurago/internal/dyndns"
)

func TestDesktopDynDNSLocales(t *testing.T) {
	en := storymakerLocale(t, "dyndns", "en")
	if !strings.Contains(storymakerLocale(t, "dyndns", "de")["dyndns.email_privacy"], "Hashwert") || !strings.Contains(en["dyndns.email_privacy"], "hash") {
		t.Fatal("missing DynDNS labels")
	}
	for _, lang := range strings.Fields("cs da de el en es fr hi it ja nl no pl pt sv zh") {
		local := storymakerLocale(t, "dyndns", lang)
		if len(local) != len(en) || storymakerLocale(t, "desktop", lang)["desktop.app_dyndns"] != "AuraGo DynDNS" {
			t.Errorf("%s incomplete", lang)
		}
		for key, value := range en {
			if strings.TrimSpace(local[key]) == "" {
				t.Errorf("%s missing %s", lang, key)
			}
			for _, token := range []string{"{date}", "{name}"} {
				if strings.Count(local[key], token) != strings.Count(value, token) {
					t.Errorf("%s interpolation %s", lang, key)
				}
			}
		}
	}
}

func TestDesktopDynDNSBrowser(t *testing.T) {
	var mu sync.Mutex
	var phase string
	var records []dyndns.Record
	password := strings.Repeat("X", 43)
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/dyndns": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			mu.Lock()
			defer mu.Unlock()
			w.Header().Set("Content-Type", "application/json")
			if r.URL.RawQuery != "" {
				t.Error("private data in query")
			}
			var in dyndns.Request
			var key string
			if r.Method == "POST" {
				if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
					t.Error(err)
					return
				}
				switch in.Action {
				case "request":
					if in.Email != "test@example.org" {
						t.Error("email lost")
					}
					phase = "verify"
				case "verify":
					if in.Code != "00123456" {
						w.WriteHeader(400)
						fmt.Fprint(w, `{"error":"wrong_code"}`)
						return
					}
					phase = "manage"
				case "reserve":
					if in.Name != "home-office" {
						t.Error("name was not normalized")
					}
					records = []dyndns.Record{{Name: in.Name, Expires: 1927899000}}
				case "configure":
					if in.Name != "home-office" || in.Family != "both" || in.Mode != "router" {
						t.Error("wrong setup")
					}
					records[0].Mode = in.Mode
					records[0].Family = in.Family
					key = password
				case "list":
				case "delete":
					if in.Name != "home-office" || in.Confirm != in.Name {
						t.Error("name confirmation missing")
					}
					records = nil
				case "logout":
					phase = ""
				default:
					t.Errorf("unexpected action %q", in.Action)
				}
			}
			json.NewEncoder(w).Encode(map[string]any{"phase": phase, "names": records, "key": key})
		}),
	})
	page.MustEval(`words=>Object.assign(window.fixtureWords,JSON.parse(words))`, readDesktopAssetText(t, "lang/dyndns/de.json"))
	page.MustEval(`()=>auditTest.openApp('dyndns')`)
	wait := func(selector string) {
		t.Helper()
		page.MustWait(`q=>!!document.querySelector('.dyn-app:not([aria-busy]) '+q)`, selector)
	}
	policy := func(readonly bool) {
		t.Helper()
		if !page.MustEval(`readonly=>{
			document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
			const app=document.querySelector('.dyn-app');
			return app.querySelector('[data-policy]').hidden!==readonly &&
				[...app.querySelectorAll('button[type=submit],[data-dyn=manage],[data-dyn=delete]')].every(b=>b.disabled===readonly);
		}`, readonly).Bool() {
			t.Fatal("live read-only state did not reach the open window")
		}
	}
	check := func() {
		t.Helper()
		if got := page.MustEval(`()=>{const r=document.querySelector('.dyn-app'),b=r.querySelector('.dyn-body');if(!b||b.scrollWidth>b.clientWidth+1||b.clientHeight<100)return 'layout';for(const el of r.querySelectorAll('button:not(:disabled),input,select')){el.scrollIntoView({block:'center',behavior:'instant'});const box=el.getBoundingClientRect(),at=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);if(!at||!el.contains(at))return el.outerHTML.slice(0,55)}return fixtureErrors.join(' ') }`).Str(); got != "" {
			t.Fatal(got)
		}
	}
	wait("[name=email]")
	if !strings.Contains(page.MustElement(".dyn-app [data-mail-privacy]").MustText(), "Hashwert") {
		t.Fatal("email privacy notice missing before requesting a code")
	}
	check()
	page.MustElement(".dyn-app [name=email]").MustInput("test@example.org")
	policy(true)
	policy(false)
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[name=code]")
	page.MustElement(".dyn-app [name=code]").MustInput("12345678")
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait(".dyn-error:not([hidden])")
	page.MustElement(".dyn-app [name=code]").MustSelectAllText().MustInput("00123456")
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[name=name]")
	page.MustElement(".dyn-app [name=name]").MustInput("Home-Office")
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[name=mode]")
	page.MustEval(`()=>{for(const [name,value] of [['mode','router'],['family','both']]){const e=document.querySelector('.dyn-app [name='+name+']');e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}))}}`)
	check()
	policy(true)
	policy(false)
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[type=password]")
	policy(true)
	policy(false)
	if !page.MustEval(`key=>{const [url,host,pw]=document.querySelectorAll('.dyn-field input');return url.value==='https://v4.dyn.aurago.org/nic/update?hostname=<domain> https://v6.dyn.aurago.org/nic/update?hostname=<domain>'&&host.value==='home-office.dyn.aurago.org'&&pw.value===key&&!document.body.innerHTML.includes(key)&&!JSON.stringify(auditTest.captureSessionSnapshot()).includes(key)}`, password).Bool() {
		t.Fatal("incorrect or persisted router credentials")
	}
	page.MustSetViewport(390, 710, 1, false)
	page.MustEval(`()=>{const a=auditTest;a.state.bootstrap.settings['appearance.theme']='fruity';a.state.bootstrap.settings['appearance.fruity_mode']='light';document.documentElement.dataset.theme='light';a.applyDesktopSettings();a.refreshSpacesForViewport()}`)
	page.MustWait(`()=>document.querySelector('.dyn-app')?.clientWidth<=390`)
	check()
	page.MustElement("[data-dyn=back]").MustClick()
	wait("[data-dyn=manage]")
	check()
	if page.MustHas(".dyn-field") {
		t.Fatal("credentials still mounted")
	}
	page.MustElement("[data-dyn=manage]").MustClick()
	wait("[data-dyn=delete]")
	page.MustElement("[data-dyn=delete]").MustClick()
	wait("[name=confirm]")
	page.MustElement(".dyn-app [name=confirm]").MustInput("home-office")
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[data-dyn=logout]")
	page.MustWait(`()=>!document.querySelector('.dyn-record')`)
	page.MustElement("[data-dyn=logout]").MustClick()
	wait("[name=email]")
	check()
}
