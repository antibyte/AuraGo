package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestSVGMagicLocaleCoverage(t *testing.T) {
	for _, folder := range []string{"svg_magic", "config/svg_generator"} {
		base := storymakerLocale(t, folder, "en")
		if len(base) < 3 {
			t.Fatalf("Incomplete English catalog in %s", folder)
		}
		for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
			translated := storymakerLocale(t, folder, lang)
			for key := range base {
				if translated[key] == "" {
					t.Errorf("%s/%s is missing %s", folder, lang, key)
				}
			}
			if len(translated) != len(base) {
				t.Errorf("%s/%s has %d keys, expected %d", folder, lang, len(translated), len(base))
			}
		}
	}
}

func TestDesktopSVGMagicBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, svgMagicBrowserFixture)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	browser := newSmokeBrowser(t)
	for _, width := range []int{960, 430} {
		t.Run(fmt.Sprint(width), func(t *testing.T) {
			page := browser.MustPage().Timeout(20 * time.Second)
			defer page.Close()
			page.MustSetViewport(width, 700, 1, false)
			page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
			page.MustEval(svgMagicBrowserChecks)
		})
	}
}

const svgMagicBrowserFixture = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/css/desktop-app-svg-magic.css">
<div id="host" style="height:600px"></div>
<script src="/js/desktop/apps/svg-magic.js"></script>
<script>
const plainFetch = fetch;
window.setup = plainFetch('/lang/svg_magic/en.json').then(r => r.json()).then(messages => {
    window.fetch = async (url, opts) => {
        if (!String(url).endsWith('/convert')) return plainFetch(url, opts);
        window.requestBody = opts.body;
        if (window.waitForCancellation) {
            return new Promise((resolve, reject) => opts.signal.addEventListener('abort', () => {
                window.cancelled = true;
                reject(new DOMException('Aborted', 'AbortError'));
            }, { once: true }));
        }
        const result = JSON.stringify({svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4"/></svg>'});
        return new Response('event: phase\ndata: {"state":"generating"}\n\nevent: result\ndata: '+result+'\n\n', {
            headers: {'Content-Type': 'text/event-stream'}
        });
    };
    SVGMagicApp.render(document.querySelector('#host'), 'svg-window', {
        t: key => messages[key] || key,
        api: async () => ({
            enabled: true, desktop_enabled: true,
            state: window.modelReady ? 'ready' : 'runtime_missing'
        }),
        saveFileDialog: async options => {
            window.saved = options;
            return {path:'Documents/example.svg'};
        }
    });
});
</script>`

const svgMagicBrowserChecks = `async () => {
    await window.setup;
    const find = label => Array.from(document.querySelectorAll('button')).find(el => el.textContent === label);
    const until = async check => {
        for (let i=0;i<200;i++) {
            if (check()) return;
            await new Promise(resolve => setTimeout(resolve,20));
        }
        throw new Error('Condition timed out');
    };
    const convert = find('Convert to SVG');
    if (!convert.disabled) throw new Error('Conversion enabled without a raster image');
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array([0x89,0x50,0x4e,0x47])],'example.png',{type:'image/png'}));
    document.querySelector('.svg-magic').dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
    if (!convert.disabled) throw new Error('Conversion enabled while the runtime is preparing');
    window.modelReady = true;
    await until(() => !convert.disabled);
    convert.click();
    const save = find('Save to desktop');
    await until(() => !save.disabled);
    save.click();
    await until(() => window.saved);
    if (window.saved.defaultName !== 'example.svg' || !window.saved.content.includes('<rect')) throw new Error('Invalid save payload');
    if (!(window.requestBody instanceof File) || window.requestBody.type !== 'image/png') throw new Error('Invalid upload');
    if (!document.querySelector('.svg-magic figure:nth-child(2) img').src.startsWith('blob:')) throw new Error('Missing isolated SVG preview');
    window.waitForCancellation = true;
    convert.click();
    const cancel = find('Cancel');
    await until(() => !cancel.hidden);
    cancel.click();
    await until(() => window.cancelled && !convert.disabled);
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) throw new Error('Window overflows horizontally');
    SVGMagicApp.dispose('svg-window');
}`
