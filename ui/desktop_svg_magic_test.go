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
	mux.HandleFunc("/settings-fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, svgGeneratorSettingsFixture)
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
			page.MustNavigate(server.URL + "/settings-fixture").MustWaitLoad()
			page.MustEval(svgGeneratorSettingsChecks)
		})
	}
}

const svgMagicBrowserFixture = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/css/desktop-app-svg-magic.css">
<div id="host" style="height:600px"></div>
<script src="/cfg/svg_magic_status.js"></script>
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
        if (window.blockNextConversion) {
            window.blockNextConversion = false;
            window.vramBusy = true;
            return new Response('event: failed\ndata: {"error":"vram_busy"}\n\n', {
                headers: {'Content-Type': 'text/event-stream'}
            });
        }
        const result = JSON.stringify({svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4"/></svg>'});
        return new Response('event: phase\ndata: {"state":"generating"}\n\nevent: result\ndata: '+result+'\n\n', {
            headers: {'Content-Type': 'text/event-stream'}
        });
    };
    SVGMagicApp.render(document.querySelector('#host'), 'svg-window', {
        t: key => messages[key] || key,
        api: async () => {
            if (window.vramBusy) {
                window.busyStatusReads = (window.busyStatusReads || 0) + 1;
                return {
                    enabled: true, desktop_enabled: true, state: 'setup_failed',
                    setup: {phase: 'gpu', backend: 'vulkan', error: 'vram_busy'},
                    device: {name: 'AMD Radeon Graphics', backend: 'vulkan', total_mib: 8192, free_mib: 7}
                };
            }
            return {
                enabled: true, desktop_enabled: true,
                state: window.modelReady ? 'ready' : 'setup_failed',
                setup: window.modelReady ? {phase: 'ready'} : {
                    phase: 'runtime', backend: 'vulkan', error: 'runtime_package_missing'
                }
            };
        },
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
    await until(() => document.querySelector('.svg-magic-diagnostics').textContent.includes('missing from this AuraGo build'));
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array([0x89,0x50,0x4e,0x47])],'example.png',{type:'image/png'}));
    document.querySelector('.svg-magic').dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
    if (!convert.disabled) throw new Error('Conversion enabled while the runtime is preparing');
    window.modelReady = true;
    await until(() => !convert.disabled);
    const activeConvertBackground = getComputedStyle(convert).backgroundColor;
    window.blockNextConversion = true;
    convert.click();
    await until(() => window.busyStatusReads === 1 && convert.disabled);
    if (getComputedStyle(convert).backgroundColor === activeConvertBackground) {
        throw new Error('Conversion still looks enabled after a VRAM failure');
    }
    const diagnostics = document.querySelector('.svg-magic-diagnostics');
    if (diagnostics.hidden || !diagnostics.textContent.includes('too little free VRAM') ||
        !diagnostics.textContent.includes('AMD Radeon Graphics') || !diagnostics.textContent.includes('7 of')) {
        throw new Error('The first status refresh did not show the current VRAM shortage');
    }
    window.vramBusy = false;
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

const svgGeneratorSettingsFixture = `<!doctype html><meta charset="utf-8"><html lang="de">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/css/config.css">
<div id="content"></div>
<script src="/cfg/form-builder.js"></script>
<script src="/cfg/svg_magic_status.js"></script>
<script src="/cfg/svg_generator.js"></script>
<script>
const plainFetch = fetch;
window.setup = plainFetch('/lang/svg_magic/de.json').then(r => r.json()).then(messages => {
    window.t = key => messages[key] || key;
    window.configData = {svg_generator: {enabled: true}};
    window.attachChangeListeners = () => {};
    window.svgStatus = {
        enabled: true, desktop_enabled: true, state: 'setup_failed',
        setup: {phase: 'runtime', backend: 'vulkan', error: 'runtime_package_missing'}
    };
    window.fetch = async (url, options) => {
        if (String(url).startsWith('/api/i18n')) return Response.json({data: messages});
        if (String(url).endsWith('/svg-magic/status')) {
            return Response.json(window.svgStatus, {status: window.svgHTTP || 200});
        }
        return plainFetch(url, options);
    };
    renderSVGGeneratorSection({label: 'SVG Generator', desc: ''});
});
</script>`

const svgGeneratorSettingsChecks = `async () => {
    await window.setup;
    const get = selector => document.querySelector(selector);
    const until = async check => {
        for (let i=0;i<200;i++) {
            if (check()) return;
            await new Promise(resolve => setTimeout(resolve,20));
        }
        throw new Error('The SVG settings did not display the expected status');
    };
    await until(() => get('[data-svg-error]').textContent.includes('Paket für die SVG-Laufzeit'));
    if (!get('[data-svg-detail]').textContent.includes('Vulkan') || !get('[data-svg-retry]').hidden) {
        throw new Error('Missing-package status lost its backend or advertised a retry');
    }
    window.svgStatus = {
        enabled: true, desktop_enabled: true, state: 'installing',
        setup: {phase: 'model', backend: 'vulkan', asset: 'unlimited-svg-mmproj-bf16'},
        download: {asset: 'unlimited-svg-mmproj-bf16', downloaded: 1024 * 1024, total: 4 * 1024 * 1024}
    };
    await until(() => get('[data-svg-transfer]').textContent.includes('25 %'));
    if (get('progress').hidden || get('progress').value !== 1024 * 1024 ||
        !get('[data-svg-transfer]').textContent.includes('Bildencoder')) {
        throw new Error('Model progress omits the asset or transferred bytes');
    }
    window.svgStatus.state = 'setup_failed';
    window.svgStatus.setup.error = 'download_failed';
    window.svgStatus.setup.retry_at = new Date(Date.now() + 30000).toISOString();
    await until(() => get('[data-svg-retry]').textContent.includes('Nächster Versuch'));
    if (!get('progress').hidden || !get('[data-svg-detail]').textContent.includes('Bildencoder')) {
        throw new Error('Failed download did not identify the affected file');
    }
    window.svgStatus = {
        enabled: true, desktop_enabled: true, state: 'ready',
        setup: {phase: 'ready'},
        device: {name: 'AMD Radeon Graphics', backend: 'vulkan', total_mib: 8192, free_mib: 6000}
    };
    await until(() => get('[role=status]').textContent === 'Bereit');
    window.svgStatus = {
        enabled: true, desktop_enabled: true, state: 'setup_failed',
        setup: {phase: 'gpu', backend: 'vulkan', error: 'vram_busy'},
        device: {name: 'AMD Radeon Graphics', backend: 'vulkan', total_mib: 8192, free_mib: 7}
    };
    await until(() => get('[data-svg-error]').textContent.includes('zu wenig freien Grafikspeicher'));
    if (get('[role=status]').textContent === 'Bereit' || !get('[data-svg-gpu]').textContent.includes('7 von')) {
        throw new Error('VRAM shortage left stale readiness or lost the GPU data');
    }
    window.svgHTTP = 503;
    await until(() => get('[role=status]').textContent.includes('HTTP 503'));
    if (!get('[data-svg-error]').hidden || !get('[data-svg-retry]').hidden) {
        throw new Error('Status transport error kept a stale setup diagnosis');
    }
}`
