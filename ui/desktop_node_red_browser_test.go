package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

func TestDesktopNodeREDNarrowWindowBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	editor := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `<!doctype html><style>html{overflow:hidden}button{position:absolute;left:550px;width:40px}</style><button>Menu</button>`)
	}))
	t.Cleanup(editor.Close)
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/store/apps/node-red/open-url": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]string{"url": editor.URL})
		}),
	})
	page.MustEval(`()=>{
        const id='store-node-red',app={id,name:'Node-RED',runtime:'container-web-app',metadata:{store_app_id:'node-red'}};
        auditTest.state.bootstrap={...auditTest.state.bootstrap,installed_apps:[app]};
        auditTest.openApp(id);
    }`)
	page.MustWait(`()=>!!document.querySelector('.vd-store-app-frame')`)
	if !page.MustEval(`async url=>{
        const f=document.querySelector('.vd-store-app-frame');
        if (f.src!==url+'/'||!f.sandbox.contains('allow-scripts')||f.sandbox.contains('allow-popups'))return false;
        const host=f.closest('.vd-window-content'),wait=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        window.editorFrame=f;
        host.style.cssText+=';width:390px;height:420px;justify-self:start;';
        await wait();
        return f.clientWidth>=590&&host.clientWidth===390&&host.scrollWidth<=host.clientWidth+1;
    }`, editor.URL).Bool() {
		t.Fatal("The Node-RED main menu is clipped or the frame policy has changed")
	}
	for _, width := range []int{390, 430, 320, 600, 860, 390} {
		if !page.MustEval(`async width=>{
            const f=editorFrame,host=f.closest('.vd-window-content'),area=f.parentElement;
            host.style.width=width+'px';
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            const buttons=[...host.querySelectorAll('button')],bounds=host.getBoundingClientRect();
            const rect=f.getBoundingClientRect();
            if(!f.isConnected||host.clientWidth!==width||host.scrollWidth>width+1||rect.height<350||area.scrollHeight>area.clientHeight+1)return false;
            if(width>=600)return buttons.every(b=>!b.offsetWidth)&&rect.width===width;
            return area.tabIndex===0 && buttons.length===2 && buttons.every(b=>{
                const r=b.getBoundingClientRect();
                return r.left>=bounds.left&&r.right<=bounds.right&&r.bottom<=bounds.bottom&&r.width>=44&&r.height>=44&&b.getAttribute('aria-label')?.includes('Node-RED');
            });
        }`, width).Bool() {
			t.Fatalf("unusable frame or navigation at %d px", width)
		}
		if width >= 600 {
			continue
		}
		controls := page.MustElements(".vd-window-content button")
		if width == 320 {
			controls[1].MustFocus()
			page.Keyboard.MustType(input.Enter)
		} else {
			controls[1].MustClick()
		}
		page.MustWait(`()=>editorFrame.getBoundingClientRect().left+590<=editorFrame.parentElement.getBoundingClientRect().right+1`)
		if width == 320 {
			controls[0].MustFocus()
			page.Keyboard.MustType(input.Space)
		} else {
			controls[0].MustClick()
		}
		page.MustWait(`()=>editorFrame.parentElement.scrollLeft===0`)
	}
}
