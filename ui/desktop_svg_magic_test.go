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
			page := browser.MustPage().Timeout(30 * time.Second)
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
<script src="/js/shared/svg-magic-status.js"></script>
<script src="/js/desktop/apps/svg-magic.js"></script>
<script>
const plainFetch = fetch;
window.setup = plainFetch('/lang/svg_magic/en.json').then(r => r.json()).then(messages => {
    window.messages = messages;
    window.revoked = new Set();
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = url => { revoked.add(url); revoke(url); };
    window.firstStatus = {
        enabled: true, desktop_enabled: true, state: 'installing',
        setup: {phase: 'waiting_for_vram', backend: 'vulkan'},
        device: {name: 'AMD Radeon Graphics', backend: 'vulkan', total_mib: 8192, free_mib: 1500}
    };
    window.fetch = async (url, opts) => {
        if (!String(url).endsWith('/convert')) return plainFetch(url, opts);
        window.requestBody = opts.body;
        window.convertCalls = (window.convertCalls || 0) + 1;
        if (window.blockNextConversion) {
            window.blockNextConversion = false;
            window.vramBusy = true;
            return new Response('event: failed\ndata: {"error":"vram_busy"}\n\n', {
                headers: {'Content-Type': 'text/event-stream'}
            });
        }
        const encoder = new TextEncoder();
        return new Response(new ReadableStream({
            start(controller) {
                window.sendFrame = (event, payload) => {
                    const frame = 'event: '+event+'\r\ndata: '+JSON.stringify(payload)+'\r\n\r\n';
                    controller.enqueue(encoder.encode(frame.slice(0, -1)));
                    controller.enqueue(encoder.encode(frame.slice(-1)));
                    if (event === 'result' || event === 'failed') controller.close();
                };
                sendFrame('phase', {state:'freeing_vram'});
                opts.signal.addEventListener('abort', () => {
                    window.cancelled = true;
                    controller.error(new DOMException('Aborted', 'AbortError'));
                }, {once:true});
            }
        }), {
            headers: {'Content-Type': 'text/event-stream'}
        });
    };
    SVGMagicApp.render(document.querySelector('#host'), 'svg-window', {
        t: key => messages[key] || key,
        api: async () => {
            if (window.firstStatus) return window.firstStatus;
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
    const root = document.querySelector('.svg-magic');
    const label = key => window.messages['svg_magic.' + key];
    const statusTitle = root.querySelector('.svg-magic-status-title');
    const diagnostics = root.querySelector('.svg-magic-diagnostics');
    const refresh = root.querySelector('button[aria-label="' + label('refresh') + '"]');
    const convert = find('Convert to SVG');
    const conversionNote = root.querySelector('.svg-magic-conversion-note');
    if (!conversionNote || conversionNote.hidden || conversionNote.textContent !== label('conversion_notice')) {
        throw new Error('conversion limitations were not visible before starting');
    }
    if (!convert.disabled) throw new Error('Conversion enabled without a raster image');
    if (root.dataset.state !== 'busy' || statusTitle.textContent !== label('state.waiting_for_vram') ||
        !diagnostics.textContent.includes('AMD Radeon Graphics') || diagnostics.textContent.includes(label('state.vram_busy'))) {
        throw new Error('Setup did not wait for GPU memory');
    }
    window.firstStatus = null;
    refresh.click();
    await until(() => diagnostics.textContent.includes('missing from this AuraGo build'));
    const raster = document.createElement('canvas');
    raster.width = raster.height = 120;
    const ctx = raster.getContext('2d');
    ctx.fillStyle = '#163a5a';
    ctx.fillRect(0,0,120,120);
    ctx.fillStyle = '#7eddce';
    ctx.beginPath();
    ctx.arc(60,60,44,0,Math.PI*2);
    ctx.fill();
    const transfer = new DataTransfer();
    transfer.items.add(new File([await new Promise(resolve => raster.toBlob(resolve))],'example.png',{type:'image/png'}));
    document.querySelector('.svg-magic').dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
    if (!convert.disabled) throw new Error('Conversion enabled while the runtime is preparing');
    window.firstStatus = {
        enabled: true, desktop_enabled: true, state: 'setup_failed', can_convert: true,
        setup: {phase: 'gpu', backend: 'vulkan', error: 'vram_busy'}
    };
    refresh.click();
    await until(() => !convert.disabled);
    if (root.dataset.state === 'error' || statusTitle.textContent !== label('state.ready') ||
        diagnostics.textContent.includes(label('state.vram_busy'))) {
        throw new Error('Reclaimable VRAM was presented as a startup failure');
    }
    window.firstStatus = null;
    window.modelReady = true;
    // Read the settled colours, including on browsers with transitions enabled.
    const convertBackground = async () => {
        await Promise.all(convert.getAnimations().filter(a => a.transitionProperty === 'background-color').map(a => a.finished));
        return getComputedStyle(convert).backgroundColor;
    };
    const activeConvertBackground = await convertBackground();
    window.blockNextConversion = true;
    convert.click();
    await until(() => window.busyStatusReads === 1 && convert.disabled);
    if (await convertBackground() === activeConvertBackground) {
        throw new Error('Conversion still looks enabled after a VRAM failure');
    }
    if (diagnostics.hidden || !diagnostics.textContent.includes('too little free VRAM') ||
        !diagnostics.textContent.includes('AMD Radeon Graphics') || !diagnostics.textContent.includes('7 of')) {
        throw new Error('The first status refresh did not show the current VRAM shortage');
    }
    const failure = document.querySelector('.svg-magic-failure');
    if (failure.hidden || failure.textContent !== window.messages['svg_magic.state.vram_busy']) {
        throw new Error('The result plate did not explain the VRAM failure');
    }
    window.vramBusy = false;
    await until(() => !convert.disabled);
    const save = find('Save to desktop');
    const download = find('Download SVG');
    const copy = root.querySelector('button[aria-label="' + label('copy') + '"]');
    const image = root.querySelector('.svg-magic-result img');
    const original = root.querySelector('.svg-magic-source img');
    const originalURL = original.src;
    const plateLabel = root.querySelector('.svg-magic-result .svg-magic-plate-label');
    const pipeline = root.querySelector('.svg-magic-pipeline');
    const draft = '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>';
    const updated = draft.replace('width="4"', 'width="8"');
    const final = draft.replace('</svg>', '<circle cx="2" cy="2" r="1"/></svg>');
    const loaded = width => image.complete && image.naturalWidth === width && image.getBoundingClientRect().width > 0;
    const canExport = () => !save.disabled || !download.disabled || !copy.disabled;
    const preview = async () => {
        await until(() => !pipeline.hidden && pipeline.textContent.includes(label('state.freeing_vram')));
        sendFrame('phase', {state:'waiting_for_vram'});
        await until(() => pipeline.textContent.includes(label('state.waiting_for_vram')));
        sendFrame('phase', {state:'generating'});
        sendFrame('preview', {svg:draft});
        await until(() => loaded(4));
        if (original.src !== originalURL || original.naturalWidth !== 120 || !pipeline.hidden ||
            plateLabel.textContent !== label('preview') || image.alt !== label('preview') ||
            canExport() || root.dataset.work !== 'on') throw new Error('First frame did not switch to a live preview');
    };
    convert.click();
    await preview();
    const firstURL = image.src;
    sendFrame('preview', {svg:updated});
    await until(() => loaded(8));
    const secondURL = image.src;
    sendFrame('phase', {state:'validating'});
    await until(() => statusTitle.textContent === label('state.validating'));
    if (secondURL === firstURL || !revoked.has(firstURL) || !loaded(8) || !pipeline.hidden || canExport()) {
        throw new Error('Preview did not stay live or leaked the previous frame');
    }
    sendFrame('result', {svg:final});
    await until(() => !save.disabled);
    if (plateLabel.textContent !== label('result') || image.src === secondURL || !revoked.has(secondURL)) {
        throw new Error('Missing final image');
    }
    save.click();
    await until(() => window.saved);
    if (window.saved.defaultName !== 'example.svg' || window.saved.content !== final) throw new Error('Invalid save payload');
    if (!(window.requestBody instanceof File) || window.requestBody.type !== 'image/png') throw new Error('Invalid upload');
    if (!document.querySelector('.svg-magic figure:nth-child(2) img').src.startsWith('blob:')) throw new Error('Missing isolated SVG preview');
    convert.click();
    await preview();
    const lastURL = image.src;
    sendFrame('failed', {error:'output_limit'});
    await until(() => !convert.disabled);
    if (!loaded(4) || image.src !== lastURL || canExport() || statusTitle.textContent !== label('state.output_limit') ||
        plateLabel.textContent !== label('preview')) throw new Error('Output limit hid or promoted an unfinished drawing');
    convert.click();
    const cancel = find('Cancel');
    await preview();
    const abortedURL = image.src;
    cancel.click();
    await until(() => window.cancelled && !convert.disabled);
    if (!image.hidden || image.hasAttribute('src') || canExport() || !revoked.has(abortedURL) || !revoked.has(lastURL)) {
        throw new Error('Cancellation kept a draft');
    }

    const [sourceView, resultView] = root.querySelectorAll('.svg-magic-view');
    const overflows = () => document.documentElement.scrollWidth > document.documentElement.clientWidth;

    // Ctrl+Enter starts the next conversion
    const conversions = window.convertCalls;
    root.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', ctrlKey:true, bubbles:true, cancelable:true}));
    await until(() => window.convertCalls === conversions + 1);
    sendFrame('result', {svg:final});
    await until(() => !save.disabled);

    // Compare: both plates share one cell, the divider moves with the keyboard and stays inside the window
    const compare = find('Compare');
    const divider = root.querySelector('.svg-magic-divider');
    if (compare.disabled || root.dataset.compare !== 'off') throw new Error('Compare is not ready after a conversion');
    compare.click();
    if (root.dataset.compare !== 'on' || getComputedStyle(divider).display === 'none') throw new Error('Compare mode did not start');
    divider.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowLeft', bubbles:true, cancelable:true}));
    if (divider.getAttribute('aria-valuenow') !== '48') throw new Error('Compare divider ignored the arrow keys');
    divider.dispatchEvent(new KeyboardEvent('keydown', {key:'End', bubbles:true, cancelable:true}));
    const right = Number(divider.getAttribute('aria-valuenow'));
    const windowBox = root.getBoundingClientRect();
    const endBox = divider.getBoundingClientRect();
    divider.dispatchEvent(new KeyboardEvent('keydown', {key:'Home', bubbles:true, cancelable:true}));
    const left = Number(divider.getAttribute('aria-valuenow'));
    const homeBox = divider.getBoundingClientRect();
    if (right <= left || endBox.right > windowBox.right || homeBox.left < windowBox.left || overflows()) {
        throw new Error('Compare divider did not stay inside the window');
    }
    compare.click();
    if (root.dataset.compare !== 'off') throw new Error('Compare mode did not switch off');

    // Zoom: both plates scale, their scroll positions stay in sync and fit resets them
    const zoomIn = root.querySelector('button[aria-label="' + label('zoom_in') + '"]');
    const zoomOut = root.querySelector('button[aria-label="' + label('zoom_out') + '"]');
    const zoomFit = root.querySelector('button[aria-label="' + label('zoom_fit') + '"]');
    if (!zoomOut.disabled || !zoomFit.disabled) throw new Error('Zoom controls are not idle at 100 %');
    zoomIn.click();
    if (root.style.getPropertyValue('--svgm-zoom') !== '2' || zoomOut.disabled || zoomFit.disabled ||
        resultView.scrollWidth <= resultView.clientWidth) throw new Error('Zoom in did not enlarge the preview');
    resultView.scrollLeft = 0;
    await until(() => sourceView.scrollLeft === 0);
    zoomFit.click();
    if (root.style.getPropertyValue('--svgm-zoom') !== '1' || !zoomOut.disabled || !zoomFit.disabled) {
        throw new Error('Zoom fit did not reset the preview');
    }

    // Background: three swatches drive the backdrop of both plates
    const swatches = root.querySelectorAll('.svg-magic-swatch');
    if (swatches.length !== 3 || root.dataset.bg !== 'checker') throw new Error('Background swatches are missing');
    swatches[1].click();
    if (root.dataset.bg !== 'light' || swatches[1].getAttribute('aria-pressed') !== 'true' ||
        swatches[0].getAttribute('aria-pressed') !== 'false') throw new Error('Background switch did not update the plates');
    swatches[0].click();

    // Copy: the clipboard API first, the selection fallback when it is refused
    let written = '';
    Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText: async text => { written = text; }}});
    copy.click();
    await until(() => written.includes('<rect') && statusTitle.textContent === label('state.copied'));
    let fallback = 0;
    Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText: async () => { throw new Error('denied'); }}});
    document.execCommand = () => { fallback++; return true; };
    copy.click();
    await until(() => fallback === 1 && statusTitle.textContent === label('state.copied'));

    // Drop veil: appears while a file is dragged over the window and leaves with it
    const drag = new DataTransfer();
    drag.items.add(new File([new Uint8Array([0x89,0x50,0x4e,0x47])],'example.png',{type:'image/png'}));
    root.dispatchEvent(new DragEvent('dragenter',{dataTransfer:drag,bubbles:true,cancelable:true}));
    if (root.dataset.dragging !== 'true') throw new Error('Drop veil did not appear');
    root.dispatchEvent(new DragEvent('dragleave',{dataTransfer:drag,bubbles:true,cancelable:true}));
    if (root.dataset.dragging) throw new Error('Drop veil stayed after the drag left the window');

    // The second export label follows the window width
    const contentWidth = root.clientWidth - 2 * parseFloat(getComputedStyle(root).paddingLeft);
    const downloadLabel = find('Download SVG').querySelector('.svg-magic-btn-text');
    if ((getComputedStyle(downloadLabel).position === 'static') !== (contentWidth >= 900)) {
        throw new Error('Export label does not follow the window width');
    }

    if (overflows()) throw new Error('Window overflows horizontally');
    window.cancelled = false;
    convert.click();
    await preview();
    const disposedURL = image.src;
    SVGMagicApp.dispose('svg-window');
    if (!window.cancelled || !revoked.has(disposedURL)) throw new Error('Disposal did not release a live preview');
}`

const svgGeneratorSettingsFixture = `<!doctype html><meta charset="utf-8"><html lang="de">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/css/config.css">
<div id="content"></div>
<script src="/cfg/form-builder.js"></script>
<script src="/cfg/svg_generator.js"></script>
<script>
const CONFIG_ASSET_VERSION = 'dev';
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
    window.svgStatus.state = 'waiting_for_vram';
    window.svgStatus.setup = {phase: 'gpu', backend: 'vulkan', error: 'vram_busy'};
    await until(() => get('[role=status]').textContent === window.t('svg_magic.state.waiting_for_vram'));
    if (!get('[data-svg-error]').hidden || !get('[data-svg-retry]').hidden) {
        throw new Error('Waiting for VRAM exposed a stale failure');
    }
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
