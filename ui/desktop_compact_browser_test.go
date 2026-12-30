package ui

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestDesktopCompactControlsBrowser(t *testing.T) {
	response := func(body string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodGet {
				t.Errorf("layout check unexpectedly issued %s to %s", r.Method, r.URL.Path)
			}
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, body)
		}
	}
	handlers := map[string]http.Handler{
		"/api/desktop/integrations/appointments": response("[]"),
		"/api/desktop/integrations/todos":        response("[]"),
		"/api/desktop/integrations/cheatsheets":  response(`[{"id":"one","name":"Example"}]`),
		"/unkernel/": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			fmt.Fprint(w, `<!doctype html><body style="min-width:716px;margin:0">Guest desktop</body>`)
		}),
	}
	for _, app := range []string{"calendar", "todo", "cheater", "gallery", "unkernel"} {
		t.Run(app, func(t *testing.T) {
			page := desktopAuditBrowserWithAPI(t, handlers).CancelTimeout().Timeout(time.Minute)
			page.MustSetViewport(390, 844, 1, true)
			page.MustEval(`async name => {
				auditTest.refreshSpacesForViewport();
				await AuraDesktopModules.loadAppAssets(name);
				auditTest.openApp(name);
			}`, app)
			controls := map[string]string{
				"calendar": ".vd-calendar-command [data-cal-jump],.vd-calendar-command [data-cal-create],.vd-calendar-day-head,.vd-calendar-time-gutter-head",
				"todo":     ".vd-todo-add input,.vd-todo-add select,.vd-todo-add button",
				"cheater":  ".cheater-library-actions button",
				"gallery":  ".vd-gallery-tab",
				"unkernel": "[data-action=tab].uk-btn",
			}
			if app == "calendar" {
				page.MustElement(`[data-cal-view="week"]`).MustClick()
				page.MustWait(`()=>document.querySelectorAll('.vd-calendar-day-head').length===7`)
			}
			page.MustElement(controls[app]).MustWaitVisible()
			if app == "unkernel" {
				page.MustElement(".uk-frame").MustWaitVisible()
			}
			for _, width := range []int{390, 320, 430, 768, 390} {
				page.MustSetViewport(width, 844, 1, true)
				page.MustEval(`async () => {
					auditTest.refreshSpacesForViewport();
					await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
				}`)
				issues := page.MustEval(`(selector,app) => {
					const errors=[], controls=[...document.querySelectorAll(selector)];
					const required={calendar:10,todo:3,cheater:2,gallery:2,unkernel:1};
					if (controls.length!==required[app]) errors.push(['missing controls',controls.length]);
					if (!controls.length) return errors;
					const win=controls[0].closest('.vd-window'), bounds=win.getBoundingClientRect();
					for (const part of win.querySelectorAll(':scope > .vd-window-titlebar, :scope > .vd-window-content, :scope > .vd-window-titlebar .vd-window-button')) {
						const r=part.getBoundingClientRect();
						if (r.width && (r.left<bounds.left-1 || r.right>bounds.right+1)) {
							errors.push(['outside window',part.className,Math.round(r.left),Math.round(r.right),Math.round(bounds.width)]);
						}
					}
					for (const el of controls) {
						const r=el.getBoundingClientRect();
						let left=0, right=innerWidth;
						for (let p=el.parentElement; p; p=p.parentElement) {
							if (getComputedStyle(p).overflowX==='visible') continue;
							const box=p.getBoundingClientRect();
							left=Math.max(left,box.left);right=Math.min(right,box.right);
						}
						if (!r.width || r.left<left-1 || r.right>right+1) errors.push([el.className || el.tagName,Math.round(r.left),Math.round(r.right),Math.round(left),Math.round(right)]);
					}
					if (app==='todo' && controls[0].clientWidth<155) errors.push(['title', controls[0].clientWidth]);
					if (app==='gallery' && controls.some(el=>!/[a-z]/i.test(el.innerText))) errors.push(['labels',controls.map(el=>el.innerText)]);
					if (app==='unkernel') {
						const stage=document.querySelector('.uk-stage'), frame=stage.querySelector('iframe');
						if (stage.clientWidth < 716) {
							const right = document.querySelector('.uk-pan[data-action="right"]');
							if (!right?.offsetWidth) errors.push(['missing pan controls']);
							else for (let i=0; i<3; i++) right.click();
						}
						if (frame.clientWidth<716 || frame.getBoundingClientRect().right>stage.getBoundingClientRect().right+1) errors.push(['guest',frame.clientWidth,stage.clientWidth,stage.scrollLeft]);
						const tab=document.querySelector('[data-action=tab].uk-btn');
						if (tab.getBoundingClientRect().right>stage.getBoundingClientRect().right+1) errors.push(['tab moved']);
						for (let i=0; i<3; i++) document.querySelector('.uk-pan[data-action="left"]')?.click();
						if (stage.scrollLeft!==0) errors.push(['cannot pan back']);
					}
					return errors;
				}`, controls[app], app).Arr()
				if len(issues) != 0 {
					t.Errorf("at %d px: %v", width, issues)
				}
			}
			if app == "gallery" {
				page.MustElement(`[data-gallery-tab="Photos"]`).MustClick()
				for _, step := range []struct {
					key input.Key
					tab string
				}{{input.ArrowRight, "Videos"}, {input.ArrowRight, "Photos"}, {input.End, "Videos"}, {input.Home, "Photos"}, {input.ArrowLeft, "Videos"}} {
					page.Keyboard.MustType(step.key)
					if !page.MustEval(`tab=>document.activeElement?.dataset.galleryTab===tab
						&& document.activeElement.matches('[aria-selected="true"][tabindex="0"]')
						&& document.querySelectorAll('.vd-gallery-tab[tabindex="0"]').length===1`, step.tab).Bool() {
						t.Errorf("%v did not move focus and selection to %s", step.key, step.tab)
					}
				}
			}
			if errors := page.MustEval(`()=>fixtureErrors.join('\n')`).Str(); errors != "" {
				t.Fatalf("page errors: %s", errors)
			}
		})
	}
}
