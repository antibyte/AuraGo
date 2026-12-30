package ui

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// TestDesktopVideoStudioTitlebarBrowser checks the header of Video Studio in the title bar of its window, in the real shell.
func TestDesktopVideoStudioTitlebarBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	project := `{"version":1,"name":"Nordlicht travel film","width":1280,"height":720,"fps":30,
		"assets":[{"id":"art1","name":"Coast.png","path":"media/art1.png","kind":"image","duration_frames":18000,"width":512,"height":288,"has_audio":false}],
		"tracks":[{"id":"v1","kind":"video","name":"Video 1","muted":false,"hidden":false,"locked":false,"clips":[{"id":"c1","asset_id":"art1","start":0,"offset":0,"duration":300,"x":0,"y":0,"width":1,"height":1,"rotation":0,"opacity":1,"volume":1,"fade_in":0,"fade_out":0,"fit":"contain","text":"","text_style":null,"transition":null}]},
			{"id":"a1","kind":"audio","name":"Audio 1","muted":false,"hidden":false,"locked":false,"clips":[]}]}`
	server := videoStudioShellFixture(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/desktop/video-studio/status":
			fmt.Fprint(w, `{"enabled":true,"desktop_enabled":true,"ffmpeg_ready":true,"generation":{"enabled":false}}`)
		case "/api/desktop/video-studio/projects":
			fmt.Fprint(w, `{"projects":[{"id":"p1","project":{"name":"Nordlicht travel film"}}]}`)
		case "/api/desktop/video-studio/projects/p1":
			w.Header().Set("ETag", `"v1"`)
			fmt.Fprintf(w, `{"id":"p1","project":%s}`, project)
		default:
			fmt.Fprint(w, `{}`)
		}
	})
	page := newSmokeBrowser(t).MustPage().Timeout(90 * time.Second)
	defer page.MustClose()

	const studio = `[...VideoStudioApp.instances.values()][0]`
	settle := func() {
		page.MustEval(`()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(done,150))))`)
	}
	open := func(theme string, width, height int) {
		page.MustSetViewport(width, height, 1, false)
		page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
		page.MustEval(`async theme=>{await launcherReady;document.body.dataset.theme=theme;launcherFixture.openApp('video-studio',{})}`, theme)
		waitForJSBool(t, page, `()=>!!document.querySelector('.vs-clip')`)
		page.MustEval(`()=>{const [id,win]=[...launcherFixture.state.windows].find(([,w])=>w.appId==='video-studio');if(!win.element.classList.contains('maximized'))launcherFixture.toggleMaximizeWindow(id)}`)
		settle()
	}
	resize := func(width, height int) {
		page.MustSetViewport(width, height, 1, false)
		settle()
		settle()
	}
	// What is wrong with the row: parts that overlap each other or the window buttons, or that stick out.
	const layout = `()=>{const h=document.querySelector('.vs-toolbar'),win=h.closest('.vd-window'),box=h.getBoundingClientRect(),problems=[];
		const seen=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
		const name=e=>e.dataset.action||e.dataset.workspace||e.dataset.windowMenu||e.className;
		const row=list=>{const items=list.filter(seen).map(e=>[name(e),e.getBoundingClientRect()]).sort((a,b)=>a[1].left-b[1].left);
			items.forEach(([n,r],i)=>{if(r.left<box.left-4.5||r.right>box.right+.5)problems.push(n+' sticks out');if(i&&items[i-1][1].right>r.left+.5)problems.push(items[i-1][0]+' overlaps '+n)});};
		row([...h.children]);
		row([...h.querySelectorAll('button')].filter(e=>!e.closest('.vd-window-menu-popover')));
		win.querySelectorAll('.vd-window-actions .vd-window-button').forEach(b=>{if(!seen(b))return;const r=b.getBoundingClientRect();if(r.left<box.right-.5&&r.right>box.left+.5)problems.push('window button covered')});
		return problems.join('; ')}`
	// The centre of an element, as a point for the mouse.
	point := func(selector string) proto.Point {
		at := page.MustEval(`s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}`, selector)
		return proto.Point{X: at.Get("0").Num(), Y: at.Get("1").Num()}
	}
	press := func(at proto.Point) {
		page.Mouse.MustMoveTo(at.X, at.Y)
		page.Mouse.MustClick(proto.InputMouseButtonLeft)
		settle()
	}

	t.Run("one row in the title bar", func(t *testing.T) {
		for _, theme := range []string{"standard", "fruity"} {
			open(theme, 1600, 900)
			state := page.MustEval(`()=>{const h=document.querySelector('.vs-toolbar'),win=h.closest('.vd-window'),app=win?.querySelector('.vs-app');
				return !!win&&!!h.closest('.vd-window-titlebar')&&h.dataset.place==='titlebar'&&app.dataset.bar==='titlebar'
					&&!!h.querySelector('[data-window-menu-host] > .vd-window-menubar')&&!win.querySelector('.vs-app .vs-toolbar')
					&&app.getBoundingClientRect().top-win.getBoundingClientRect().top<=46}`)
			if !state.Bool() {
				t.Fatalf("%s: header is not one row in the title bar: %s", theme, page.MustEval(`()=>{const h=document.querySelector('.vs-toolbar'),a=document.querySelector('.vs-app');return JSON.stringify({data:{...h.dataset},top:a.getBoundingClientRect().top-a.closest('.vd-window').getBoundingClientRect().top,errors:fixtureErrors})}`).Str())
			}
		}
	})

	t.Run("nothing overlaps at any width", func(t *testing.T) {
		for _, theme := range []string{"standard", "fruity"} {
			open(theme, 1600, 900)
			for _, width := range []int{1600, 1000, 700, 390, 320, 1600} {
				resize(width, 844)
				if problems := page.MustEval(layout).Str(); problems != "" {
					t.Errorf("%s at %d px: %s", theme, width, problems)
				}
				if !page.MustEval(`()=>document.querySelector('.vs-project-name').getBoundingClientRect().width>20`).Bool() {
					t.Errorf("%s at %d px: the project name is gone", theme, width)
				}
				collapsed := page.MustEval(`()=>document.querySelector('.vs-toolbar [data-window-menu-host]').hasAttribute('data-collapsed')`).Bool()
				if width == 1600 && collapsed || width <= 700 && !collapsed {
					t.Errorf("%s at %d px: menus collapsed = %v", theme, width, collapsed)
				}
			}
		}
	})

	t.Run("collapsed menu opens and stays on screen", func(t *testing.T) {
		open("standard", 390, 844)
		press(point(`.vd-window-menu-compact > button`))
		press(point(`.vd-window-menu-compact .vd-window-menu-submenu > .vd-window-menu-item`))
		if !page.MustEval(`()=>{const menu=document.querySelector('.vd-window-menu-compact.open'),items=menu?[...menu.querySelectorAll('.vd-window-menu-item')].filter(e=>e.getClientRects().length):[];
			return items.length>3&&items.every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})
				&&menu.querySelector(':scope > button').textContent.trim()!==''}`).Bool() {
			t.Fatal("the collapsed menu did not open its submenu on the screen")
		}
		page.Keyboard.MustType(input.Escape)
	})

	t.Run("keys", func(t *testing.T) {
		open("standard", 1600, 900)
		playing := func() bool { return page.MustEval(`()=>` + studio + `.preview.isPlaying()`).Bool() }
		page.MustEval(`()=>document.querySelector('.vs-app').focus()`)
		page.Keyboard.MustType(input.Space)
		waitForJSBool(t, page, `()=>`+studio+`.preview.isPlaying()`)
		page.Keyboard.MustType(input.Space)
		waitForJSBool(t, page, `()=>!`+studio+`.preview.isPlaying()`)

		page.MustEval(`()=>document.querySelector('.vd-window-menu-button').focus()`)
		page.Keyboard.MustType(input.Space)
		settle()
		if playing() {
			t.Fatal("Space on a focused menu word reached the editor")
		}
		page.Keyboard.MustType(input.Escape)
		page.MustEval(`()=>document.querySelector('.vs-command').focus()`)
		page.Keyboard.MustType(input.Space)
		waitForJSBool(t, page, `()=>!!document.querySelector('.vs-app .vs-palette')`)
		if playing() {
			t.Fatal("Space on a header button played the film")
		}
		page.Keyboard.MustType(input.Escape)
		waitForJSBool(t, page, `()=>!document.querySelector('.vs-app .vs-palette')`)

		// Keys keep working after a press on free header space, and the arrows move along the workspaces.
		free := page.MustEval(`()=>{const h=document.querySelector('.vs-toolbar'),a=h.querySelector('.vs-tb-project').getBoundingClientRect(),b=h.querySelector('.vs-workspaces').getBoundingClientRect();return [(a.right+b.left)/2,b.top+b.height/2]}`)
		press(proto.Point{X: free.Get("0").Num(), Y: free.Get("1").Num()})
		waitForJSBool(t, page, `()=>document.activeElement===document.querySelector('.vs-app')`)
		page.MustEval(`()=>document.querySelector('.vs-workspaces [aria-selected="true"]').focus()`)
		page.Keyboard.MustType(input.ArrowRight)
		waitForJSBool(t, page, `()=>document.querySelector('.vs-app').dataset.mode==='colour'&&document.querySelector('.vs-toolbar').dataset.mode==='colour'&&document.activeElement.dataset.workspace==='colour'`)
	})

	t.Run("popover, tooltip and dialog", func(t *testing.T) {
		open("standard", 1600, 900)
		press(point(`.vs-project-button`))
		waitForJSBool(t, page, `()=>!document.querySelector('[data-project-popover]').hidden`)
		settle()
		if !page.MustEval(`()=>{const app=document.querySelector('.vs-app'),pop=app.querySelector('[data-project-popover]'),button=document.querySelector('.vs-project-button'),p=pop.getBoundingClientRect(),a=app.getBoundingClientRect(),b=button.getBoundingClientRect();
			return button.getAttribute('aria-expanded')==='true'&&p.top>=b.bottom&&Math.abs(p.top-a.top-6)<2&&Math.abs(p.left-Math.max(b.left,a.left+8))<2&&p.right<=a.right&&p.bottom<=a.bottom}`).Bool() {
			t.Fatal("the project popover does not open inside the app below its button")
		}
		page.Keyboard.MustType(input.Escape)
		waitForJSBool(t, page, `()=>document.querySelector('[data-project-popover]').hidden&&document.activeElement===document.querySelector('.vs-project-button')`)

		at := point(`.vs-command`)
		page.Mouse.MustMoveTo(at.X-3, at.Y)
		page.Mouse.MustMoveTo(at.X, at.Y)
		waitForJSBool(t, page, `()=>{const tip=document.querySelector('.vs-app [data-tooltip]'),a=document.querySelector('.vs-app').getBoundingClientRect(),r=tip.getBoundingClientRect();return tip.style.visibility==='visible'&&tip.textContent!==''&&r.top>=a.top+3&&r.right<=a.right}`)

		press(point(`.vs-project-button`))
		waitForJSBool(t, page, `()=>!!document.querySelector('[data-action="project-settings"]')`)
		page.MustElement(`[data-action="project-settings"]`).MustClick()
		waitForJSBool(t, page, `()=>!!document.querySelector('.vs-modal')`)
		if !page.MustEval(`()=>{const h=document.querySelector('.vs-toolbar'),parts=[...h.querySelectorAll(':scope > .vs-tb')];
			return parts.length===3&&parts.every(e=>e.inert)&&!h.inert&&!h.querySelector('[data-window-menu-host]').inert&&!h.closest('.vd-window').querySelector('.vd-window-actions').inert}`).Bool() {
			t.Fatal("a dialog must make the header parts inert and leave the window menus usable")
		}
		press(point(`.vd-window-menu-button`))
		if !page.MustEval(`()=>!!document.querySelector('.vs-toolbar .vd-window-menu.open')`).Bool() {
			t.Fatal("a window menu did not open while a dialog is open")
		}
		page.Keyboard.MustType(input.Escape)
	})

	t.Run("free space moves the window", func(t *testing.T) {
		open("standard", 1600, 900)
		page.MustEval(`()=>{const [id,win]=[...launcherFixture.state.windows].find(([,w])=>w.appId==='video-studio');launcherFixture.toggleMaximizeWindow(id);Object.assign(win.element.style,{left:'60px',top:'40px',width:'1400px',height:'760px'})}`)
		settle()
		const place = `()=>{const w=document.querySelector('.vs-toolbar').closest('.vd-window'),r=w.getBoundingClientRect();return Math.round(r.left)+','+Math.round(r.top)+','+w.classList.contains('maximized')}`
		drag := func(from proto.Point) {
			page.Mouse.MustMoveTo(from.X, from.Y)
			page.Mouse.MustDown(proto.InputMouseButtonLeft)
			page.Mouse.MustMoveTo(from.X+60, from.Y+30)
			page.Mouse.MustUp(proto.InputMouseButtonLeft)
			settle()
		}
		free := func() proto.Point {
			at := page.MustEval(`()=>{const h=document.querySelector('.vs-toolbar'),a=h.querySelector('.vs-tb-project').getBoundingClientRect(),b=h.querySelector('.vs-workspaces').getBoundingClientRect();return [(a.right+b.left)/2,b.top+b.height/2]}`)
			return proto.Point{X: at.Get("0").Num(), Y: at.Get("1").Num()}
		}
		before := page.MustEval(place).Str()
		drag(point(`.vs-command`))
		if got := page.MustEval(place).Str(); got != before {
			t.Fatalf("a drag on a control moved the window: %s -> %s", before, got)
		}
		page.Keyboard.MustType(input.Escape)
		drag(free())
		if got := page.MustEval(place).Str(); got == before {
			t.Fatal("a drag on free header space did not move the window")
		}
		at := free()
		page.Mouse.MustMoveTo(at.X, at.Y)
		for clicks := 1; clicks <= 2; clicks++ {
			_ = page.Mouse.Down(proto.InputMouseButtonLeft, clicks)
			_ = page.Mouse.Up(proto.InputMouseButtonLeft, clicks)
		}
		settle()
		if got := page.MustEval(place).Str(); !strings.HasSuffix(got, "true") {
			t.Fatalf("a double click on free header space did not maximize: %s", got)
		}
	})

	t.Run("one header per window", func(t *testing.T) {
		open("standard", 1600, 900)
		count := func(where *rod.Page, want string) {
			t.Helper()
			if got := where.MustEval(`()=>document.querySelectorAll('.vs-toolbar').length+' '+document.querySelectorAll('.vd-window-titlebar-slot').length`).Str(); got != want {
				t.Fatalf("headers and slots = %s, want %s", got, want)
			}
		}
		page.MustEval(`()=>{const s=` + studio + `;VideoStudioApp.render(s.host,s.id,s.ctx)}`)
		waitForJSBool(t, page, `()=>!!document.querySelector('.vs-clip')`)
		count(page, "1 1")
		// A window without a title bar keeps the header in the app.
		page.MustEval(`()=>{const s=` + studio + `,{host,id,ctx}=s;VideoStudioApp.dispose(id);host.closest('.vd-window').classList.add('no-titlebar');VideoStudioApp.render(host,id,ctx)}`)
		waitForJSBool(t, page, `()=>!!document.querySelector('.vs-clip')`)
		count(page, "1 0")
		if !page.MustEval(`()=>{const h=document.querySelector('.vs-app > .vs-toolbar');return !!h&&h===h.parentElement.firstElementChild&&h.dataset.place==='app'&&h.parentElement.dataset.bar==='app'&&h.getClientRects().length>0}`).Bool() {
			t.Fatal("without a title bar the header must stay the first row of the app")
		}
		page.MustEval(`()=>{const [id]=[...launcherFixture.state.windows].find(([,w])=>w.appId==='video-studio');launcherFixture.closeWindow(id)}`)
		waitForJSBool(t, page, `()=>!document.querySelector('[data-app-id="video-studio"].vd-window')`)
		count(page, "0 0")
		if errors := page.MustEval(`()=>fixtureErrors.join('; ')`).Str(); errors != "" {
			t.Fatalf("page errors: %s", errors)
		}
	})
}
