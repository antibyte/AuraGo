package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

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
	waiting := make(chan struct{})
	release := make(chan struct{})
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
				case "check":
					if phase != "" || in != (dyndns.Request{Action: "check", Name: in.Name}) {
						t.Error("name check must precede login and send no account data")
					}
					switch in.Name {
					case "claimed":
						fmt.Fprint(w, `{"available":false}`)
					case "no-result":
						fmt.Fprint(w, `{}`)
					case "slow-check":
						close(waiting)
						select {
						case <-release:
						case <-r.Context().Done():
							return
						}
						fmt.Fprint(w, `{"available":true}`)
					case "home-office":
						fmt.Fprint(w, `{"available":true}`)
					default:
						t.Error("unexpected or unnormalized name")
					}
					return
				case "request":
					if in.Email != "test@example.org" || in.Name != "" {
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
					if phase == "manage" && in.Name == "claimed" {
						w.WriteHeader(http.StatusBadRequest)
						fmt.Fprint(w, `{"error":"taken"}`)
						return
					}
					if phase != "manage" || in.Name != "home-office" {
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
				[...app.querySelectorAll('button[type=submit],[data-dyn=manage],[data-dyn=delete]')].every(b=>b.disabled===(readonly&&!b.closest('[data-op=check]')));
		}`, readonly).Bool() {
			t.Fatal("live read-only state did not reach the open window")
		}
	}
	check := func() {
		t.Helper()
		if !page.MustEval(`()=>[...document.querySelectorAll('.dyn-input > span')].every(s=>s.clientHeight<=parseFloat(getComputedStyle(s).lineHeight)+1&&s.previousElementSibling.clientWidth>55)`).Bool() {
			t.Fatal("domain suffix wrapped or crowded out the label input")
		}
		if got := page.MustEval(`()=>{const r=document.querySelector('.dyn-app'),b=r.querySelector('.dyn-body');if(!b||b.scrollWidth>b.clientWidth+1||b.clientHeight<100)return 'layout';for(const el of r.querySelectorAll('button:not(:disabled),input,select')){el.scrollIntoView({block:'center',behavior:'instant'});const box=el.getBoundingClientRect(),at=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);if(!at||!el.contains(at))return el.outerHTML.slice(0,55)}return fixtureErrors.join(' ') }`).Str(); got != "" {
			t.Fatal(got)
		}
	}
	wait("[data-op=check] [name=name]")
	check()
	if page.MustHas(".dyn-app [name=email]") {
		t.Fatal("email requested before choosing a name")
	}
	name := page.MustElement(".dyn-app [name=name]")
	name.MustInput("claimed")
	policy(true)
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[data-check=error]")
	if !strings.Contains(page.MustElement(".dyn-app [data-check]").MustText(), "nicht verfügbar") {
		t.Fatal("missing feedback for a taken name")
	}
	policy(false)
	name.MustSelectAllText().MustInput("no-result")
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[data-check=error]")
	if !strings.Contains(page.MustElement(".dyn-app [data-check]").MustText(), "nicht erreichbar") {
		t.Fatal("a missing result must not be reported as a taken or available name")
	}
	name.MustSelectAllText().MustInput("slow-check")
	page.MustElement(".dyn-app [type=submit]").MustClick()
	select {
	case <-waiting:
	case <-time.After(10 * time.Second):
		t.Fatal("check was not sent")
	}
	name.MustSelectAllText().MustInput("Home-Office")
	close(release)
	wait("[data-op=check] [name=name]")
	if page.MustHas(".dyn-app [name=email]") || page.MustElement(".dyn-app [data-check]").MustText() != "" {
		t.Fatal("stale check result survived editing")
	}
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[name=email]")
	if !strings.Contains(page.MustElement(".dyn-app [data-available]").MustText(), "home-office.dyn.aurago.org") {
		t.Fatal("available name not shown before signing in")
	}
	if !strings.Contains(page.MustElement(".dyn-app [data-mail-privacy]").MustText(), "Hashwert") {
		t.Fatal("email privacy notice missing before requesting a code")
	}
	check()
	page.MustElement(".dyn-app [data-dyn=choose]").MustClick()
	wait("[data-op=check]")
	if page.MustElement(".dyn-app [name=name]").MustProperty("value").Str() != "home-office" || page.MustHas(".dyn-app [data-available]") {
		t.Fatal("going back must allow editing without retaining a positive result")
	}
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[name=email]")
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
	wait("[data-op=reserve] [name=name]")
	if page.MustElement(".dyn-app [name=name]").MustProperty("value").Str() != "home-office" || page.MustHas(".dyn-record") {
		t.Fatal("choice must survive code entry and still need explicit reservation")
	}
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
	wait("[data-op=check] [name=name]")
	check()
	if page.MustElement(".dyn-app [name=name]").MustProperty("value").Str() != "" {
		t.Fatal("name survived logout")
	}
	page.MustElement(".dyn-app [data-dyn=login]").MustClick()
	wait("[name=email]")
	check()
	if page.MustHas(".dyn-app [data-available]") {
		t.Fatal("existing users must be able to sign in without a new name")
	}
	page.MustElement(".dyn-app [name=email]").MustInput("test@example.org")
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[name=code]")
	page.MustElement(".dyn-app [name=code]").MustInput("00123456")
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait("[data-op=reserve] [name=name]")
	if page.MustElement(".dyn-app [name=name]").MustProperty("value").Str() != "" {
		t.Fatal("unexpected candidate on existing-account sign in")
	}
	page.MustElement(".dyn-app [name=name]").MustInput("claimed")
	page.MustElement(".dyn-app [type=submit]").MustClick()
	wait(".dyn-error:not([hidden])")
	if !page.MustHas(".dyn-app [data-op=reserve]") || !strings.Contains(page.MustElement(".dyn-error").MustText(), "nicht verfügbar") {
		t.Fatal("a reservation conflict must allow retrying without another code")
	}
}
