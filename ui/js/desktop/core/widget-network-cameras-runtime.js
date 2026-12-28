/* Network cameras widget (builtin-network-cameras): shows the cameras that are
   configured in the Network Cameras app, one at a time. The rotation advances
   every CAMERA_WIDGET_ROTATE_MS; the hold toggle stops it, so the current
   camera stays on screen until the toggle is released again. The camera list
   comes from the same go2rtc app state the Network Cameras app reads, so both
   views stay in sync. Camera names are rendered as text, never as markup.
   When the thumbnail stream breaks, an analog-TV static picture fills the
   stage at the camera image's size until a frame loads again; the frame
   refresh backs off per camera until the next successful frame. */
const CAMERA_WIDGET_ROTATE_MS = 10000;
const CAMERA_WIDGET_FRAME_MS = 1000;
const CAMERA_WIDGET_LIST_POLL_MS = 30000;
const CAMERA_WIDGET_THUMBNAIL_WIDTH = 640;
const CAMERA_WIDGET_THUMBNAIL_HEIGHT = 360;
const CAMERA_WIDGET_STATIC_WIDTH = 192;
const CAMERA_WIDGET_STATIC_HEIGHT = 108;
const CAMERA_WIDGET_STATIC_FRAME_MS = 85;

function renderNetworkCamerasWidget(container, widget) {
    container.innerHTML = `
        <div class="vd-cam">
            <div class="vd-cam-head">
                <span class="vd-cam-head-icon">${iconMarkup('camera', 'C', 'vd-cam-head-glyph', 14)}</span>
                <span class="vd-cam-name" data-cam="name"></span>
                <span class="vd-cam-counter" data-cam="counter"></span>
                <button type="button" class="vd-cam-hold" data-cam="hold" aria-pressed="false"></button>
            </div>
            <div class="vd-cam-stage" data-cam="stage">
                <img class="vd-cam-image" data-cam="image" alt="" decoding="async">
                <canvas class="vd-cam-static" data-cam="static" width="192" height="108" hidden aria-hidden="true"></canvas>
                <div class="vd-cam-placeholder" data-cam="placeholder" hidden></div>
            </div>
            <div class="vd-cam-bar">
                <button type="button" class="vd-cam-nav" data-cam="prev">${iconMarkup('chevron-left', '<', 'vd-cam-nav-glyph', 14)}</button>
                <button type="button" class="vd-cam-nav" data-cam="next">${iconMarkup('chevron-right', '>', 'vd-cam-nav-glyph', 14)}</button>
                <button type="button" class="vd-cam-open" data-cam="open">${iconMarkup('camera', 'C', 'vd-cam-open-glyph', 14)}<span data-cam="open-label"></span></button>
            </div>
        </div>`;

    const refs = {
        root: container.querySelector('.vd-cam'),
        stage: container.querySelector('[data-cam="stage"]'),
        name: container.querySelector('[data-cam="name"]'),
        counter: container.querySelector('[data-cam="counter"]'),
        image: container.querySelector('[data-cam="image"]'),
        static: container.querySelector('[data-cam="static"]'),
        placeholder: container.querySelector('[data-cam="placeholder"]'),
        hold: container.querySelector('[data-cam="hold"]'),
        prev: container.querySelector('[data-cam="prev"]'),
        next: container.querySelector('[data-cam="next"]'),
        open: container.querySelector('[data-cam="open"]')
    };

    const config = widget && widget.config && typeof widget.config === 'object' && !Array.isArray(widget.config) ? widget.config : {};
    const state = {
        cameras: [],
        index: 0,
        held: config.camera_held === true,
        heldId: String(config.camera_id || ''),
        loading: true,
        frameFailed: false,
        disposed: false
    };

    let rotateTimer = 0;
    let frameTimer = 0;
    let frameCameraId = '';
    let listTimer = 0;
    let refreshTimer = 0;
    let staticTimer = 0;
    let refreshing = false;
    const retries = new Map();
    const previewID = window.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);

    refs.prev.setAttribute('aria-label', t('desktop.widget_cameras_prev'));
    refs.next.setAttribute('aria-label', t('desktop.widget_cameras_next'));
    refs.open.setAttribute('aria-label', t('desktop.widget_cameras_open'));
    refs.open.querySelector('[data-cam="open-label"]').textContent = t('desktop.widget_cameras_open');
    refs.hold.setAttribute('aria-label', t('desktop.widget_cameras_hold'));

    function currentCamera() {
        return state.cameras[state.index] || null;
    }

    function cameraName(camera) {
        if (!camera) return '';
        return String(camera.name || camera.id || '');
    }

    // The server cache starts when capture finishes, so a one-second TTL can
    // still serve the previous frame on the next tick.
    function thumbnailURL(camera) {
        return '/api/desktop/integrations/go2rtc/thumbnail/' + encodeURIComponent(camera.id) + '.jpg' +
            '?width=' + CAMERA_WIDGET_THUMBNAIL_WIDTH +
            '&height=' + CAMERA_WIDGET_THUMBNAIL_HEIGHT +
            '&cache=0&t=' + Date.now() + '&preview=' + encodeURIComponent(previewID);
    }

    // Analog-TV static: a low-resolution noise canvas scaled up by CSS to
    // the stage size, so the outage picture fills exactly the same rectangle
    // as the camera image. One rolling hum band, scanline darkening, an
    // occasional dark tear row and a few coloured speckles sell the look.
    // The timer only runs while the static is on screen; reduced motion and
    // disabled desktop animations get a single still noise frame.
    const staticCtx = refs.static && typeof refs.static.getContext === 'function' ? refs.static.getContext('2d') : null;
    let staticImage = null;
    let staticFrameCount = 0;

    function animationsDisabled() {
        if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
        return !!(document.body && document.body.dataset && document.body.dataset.animations === 'false');
    }

    function drawStaticFrame() {
        if (!staticCtx) return;
        const w = CAMERA_WIDGET_STATIC_WIDTH;
        const h = CAMERA_WIDGET_STATIC_HEIGHT;
        if (!staticImage) staticImage = staticCtx.createImageData(w, h);
        const data = staticImage.data;
        staticFrameCount++;
        const bandY = (staticFrameCount * 3) % (h + 24) - 12;
        const tearY = Math.floor(Math.random() * h);
        for (let y = 0; y < h; y++) {
            const band = Math.abs(y - bandY) < 3 ? 36 : 0;
            const tear = y === tearY ? 0.45 : 1;
            const scanline = y % 3 === 2 ? 0.82 : 1;
            for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4;
                let v = (52 + Math.random() * 168 + band) * tear * scanline;
                if (v > 255) v = 255;
                if (Math.random() < 0.05) {
                    data[i] = Math.max(0, Math.min(255, v + (Math.random() - 0.5) * 90));
                    data[i + 1] = v;
                    data[i + 2] = Math.max(0, Math.min(255, v + (Math.random() - 0.5) * 90));
                } else {
                    data[i] = v;
                    data[i + 1] = v;
                    data[i + 2] = v;
                }
                data[i + 3] = 255;
            }
        }
        staticCtx.putImageData(staticImage, 0, 0);
    }

    // The stage keeps the camera frame's own aspect ratio (--vd-cam-aspect), so
    // the picture rectangle is identical whether the image shows or the static
    // outage picture replaces it. Until the first frame arrives the stylesheet
    // default (16:9, the requested thumbnail format) applies, and a frame that
    // reports no natural size leaves the last known ratio alone.
    function applyFrameAspect() {
        const width = Number(refs.image && refs.image.naturalWidth) || 0;
        const height = Number(refs.image && refs.image.naturalHeight) || 0;
        if (!width || !height || !refs.stage || !refs.stage.style) return;
        const ratio = width + ' / ' + height;
        if (refs.stage.style.getPropertyValue('--vd-cam-aspect') !== ratio) {
            refs.stage.style.setProperty('--vd-cam-aspect', ratio);
        }
    }

    function stopStaticTimer() {
        if (staticTimer) clearInterval(staticTimer);
        staticTimer = 0;
    }

    function startStatic() {
        stopStaticTimer();
        if (!staticCtx || state.disposed) return;
        drawStaticFrame();
        if (animationsDisabled()) return;
        staticTimer = setInterval(() => {
            if (state.disposed || document.hidden || !refs.static || refs.static.hidden) {
                stopStaticTimer();
                return;
            }
            drawStaticFrame();
        }, CAMERA_WIDGET_STATIC_FRAME_MS);
    }

    function hideStatic() {
        stopStaticTimer();
        if (refs.static) refs.static.hidden = true;
        if (refs.stage) refs.stage.classList.remove('has-static');
    }

    function showStatic() {
        refs.image.hidden = true;
        if (refs.static) refs.static.hidden = false;
        if (refs.stage) refs.stage.classList.add('has-static');
        refs.placeholder.textContent = t('desktop.widget_cameras_unavailable');
        refs.placeholder.hidden = false;
        startStatic();
    }

    function showPlaceholder(text) {
        state.frameFailed = false;
        hideStatic();
        refs.placeholder.textContent = text;
        refs.placeholder.hidden = false;
        refs.image.hidden = true;
    }

    function showFrame() {
        state.frameFailed = false;
        hideStatic();
        refs.placeholder.hidden = true;
        refs.image.hidden = false;
    }

    function renderCurrent() {
        const camera = currentCamera();
        const total = state.cameras.length;
        refs.name.textContent = camera ? cameraName(camera) : '';
        refs.counter.textContent = total ? (state.index + 1) + ' / ' + total : '';
        refs.hold.classList.toggle('is-active', state.held);
        refs.hold.setAttribute('aria-pressed', state.held ? 'true' : 'false');
        refs.hold.title = state.held ? t('desktop.widget_cameras_hold_active') : t('desktop.widget_cameras_hold');
        refs.hold.setAttribute('aria-label', state.held ? t('desktop.widget_cameras_hold_active') : t('desktop.widget_cameras_hold'));
        refs.prev.disabled = total < 2;
        refs.next.disabled = total < 2;

        if (!camera || camera.enabled === false) {
            frameCameraId = '';
            refs.image.removeAttribute('src');
            if (camera) showPlaceholder(t('desktop.widget_cameras_disabled'));
            else showPlaceholder(state.loading ? t('desktop.widget_cameras_loading') : t('desktop.widget_cameras_empty'));
            return;
        }
        // Holding the camera or updating its metadata should not restart a frame.
        if (frameCameraId === camera.id) return;
        showFrame();
        refreshFrame();
    }

    function scheduleRotation() {
        clearTimeout(rotateTimer);
        rotateTimer = 0;
        if (state.disposed || state.held || state.cameras.length < 2) return;
        rotateTimer = setTimeout(() => {
            if (state.disposed) return;
            if (document.hidden) {
                scheduleRotation();
                return;
            }
            move(1);
        }, CAMERA_WIDGET_ROTATE_MS);
    }

    function refreshFrame() {
        clearTimeout(frameTimer);
        frameTimer = 0;
        const camera = currentCamera();
        if (state.disposed || document.hidden || !camera || camera.enabled === false) return;
        const remaining = (retries.get(camera.id)?.until || 0) - Date.now();
        if (remaining > 0) {
            if (frameCameraId !== camera.id) {
                frameCameraId = camera.id;
                refs.image.removeAttribute('src');
            }
            state.frameFailed = true;
            showStatic();
            frameTimer = setTimeout(refreshFrame, remaining);
            return;
        }
        frameTimer = setTimeout(refreshFrame, CAMERA_WIDGET_FRAME_MS);
        // Replacing a pending src every second can starve a slow camera.
        // Failed images are complete too, so the next tick retries them.
        if (frameCameraId === camera.id && !refs.image.complete) return;
        frameCameraId = camera.id;
        refs.image.src = thumbnailURL(camera);
    }

    // The held camera survives a reload: the widget config keeps its id and the
    // hold flag, so the desktop comes back to the same picture. The record this
    // runtime was created with goes stale as soon as the widget is dragged or
    // the bootstrap reloads, so the live card record and its geometry are sent
    // along: saving the hold state must never move the widget.
    async function persistState() {
        const card = container.closest('.vd-widget');
        const record = (card && card._widgetData) || widget;
        if (!record || !record.id) return;
        if (typeof desktopReadonly === 'function' && desktopReadonly()) return;
        const camera = currentCamera();
        const patch = { camera_held: state.held, camera_id: state.held && camera ? camera.id : '' };
        const extras = { config: Object.assign(widgetConfig(record), patch) };
        if (card) {
            extras.x = parseInt(card.style.left, 10) || record.x || 0;
            extras.y = parseInt(card.style.top, 10) || record.y || 0;
            extras.w = Math.round(card.offsetWidth) || record.w || 0;
            extras.h = Math.round(card.offsetHeight) || record.h || 0;
        }
        try {
            await persistWidgetRecord(record, extras, { skipReload: true });
        } catch (error) {
            // The widget keeps working without persistence.
        }
    }

    function move(delta) {
        const total = state.cameras.length;
        if (!total) return;
        state.index = (state.index + delta + total) % total;
        const camera = currentCamera();
        if (state.held) state.heldId = camera ? camera.id : '';
        renderCurrent();
        scheduleRotation();
        if (state.held) persistState();
    }

    function toggleHold() {
        state.held = !state.held;
        const camera = currentCamera();
        state.heldId = state.held && camera ? camera.id : '';
        renderCurrent();
        scheduleRotation();
        persistState();
    }

    // The list mirrors the Network Cameras app: the active streams plus the
    // disabled ones the signed-in user is allowed to manage.
    function cameraList(data) {
        const list = [];
        const active = Array.isArray(data && data.streams) ? data.streams : [];
        active.forEach(stream => {
            const id = String(stream && stream.id || '');
            if (!id) return;
            list.push({ id: id, name: String(stream.name || id), enabled: true, revision: stream.revision });
        });
        const disabled = Array.isArray(data && data.disabled_streams) ? data.disabled_streams : [];
        disabled.forEach(stream => {
            const id = String(stream && stream.id || '');
            if (!id || list.some(camera => camera.id === id)) return;
            list.push({ id: id, name: String(stream.name || id), enabled: false });
        });
        return list;
    }

    function applyCameras(list) {
        const previous = currentCamera();
        for (const [id, retry] of retries) {
            if (!list.some(camera => camera.id === id && camera.enabled && camera.revision === retry.revision)) retries.delete(id);
        }
        if (previous && list.some(camera => camera.id === previous.id && camera.revision !== previous.revision)) frameCameraId = '';
        state.cameras = list;
        state.loading = false;
        if (!list.length) {
            state.index = 0;
            renderCurrent();
            scheduleRotation();
            return;
        }
        const wanted = state.held ? state.heldId : (previous ? previous.id : '');
        const index = list.findIndex(camera => camera.id === wanted);
        state.index = index >= 0 ? index : 0;
        renderCurrent();
        scheduleRotation();
    }

    async function refreshList() {
        if (state.disposed || refreshing) return;
        refreshing = true;
        try {
            const data = await api('/api/desktop/integrations/go2rtc/app/state');
            if (!state.disposed) applyCameras(cameraList(data || {}));
        } catch (error) {
            if (state.disposed) return;
            state.loading = false;
            if (!state.cameras.length) {
                state.index = 0;
                renderCurrent();
                showPlaceholder(t('desktop.widget_cameras_unavailable'));
            }
        } finally {
            refreshing = false;
        }
    }

    function scheduleListRefresh(delay) {
        clearTimeout(refreshTimer);
        refreshTimer = 0;
        if (state.disposed) return;
        refreshTimer = setTimeout(() => {
            if (state.disposed) return;
            refreshList();
        }, typeof delay === 'number' ? delay : 250);
    }

    refs.prev.addEventListener('click', () => move(-1));
    refs.next.addEventListener('click', () => move(1));
    refs.hold.addEventListener('click', () => toggleHold());
    refs.open.addEventListener('click', () => {
        if (typeof openApp === 'function') openApp('network-cameras');
    });
    refs.image.addEventListener('error', () => {
        if (state.disposed) return;
        const camera = currentCamera();
        if (!camera) return;
        if (camera.enabled === false) {
            showPlaceholder(t('desktop.widget_cameras_disabled'));
            return;
        }
        const delay = Math.min(30000, (retries.get(camera.id)?.delay || CAMERA_WIDGET_FRAME_MS / 2) * 2);
        retries.set(camera.id, { revision: camera.revision, delay, until: Date.now() + delay });
        clearTimeout(frameTimer);
        frameTimer = setTimeout(refreshFrame, delay);
        state.frameFailed = true;
        showStatic();
    });
    refs.image.addEventListener('load', () => {
        if (state.disposed) return;
        const camera = currentCamera();
        if (!camera || camera.enabled === false) return;
        retries.delete(camera.id);
        applyFrameAspect();
        state.frameFailed = false;
        hideStatic();
        refs.placeholder.hidden = true;
        refs.image.hidden = false;
    });

    const onVisible = () => {
        if (document.hidden) return;
        scheduleListRefresh(0);
        refreshFrame();
        if (state.frameFailed) startStatic();
    };
    document.addEventListener('visibilitychange', onVisible);

    renderCurrent();
    showPlaceholder(t('desktop.widget_cameras_loading'));
    refreshList();
    listTimer = setInterval(() => {
        if (!document.hidden) scheduleListRefresh(0);
    }, CAMERA_WIDGET_LIST_POLL_MS);

    registerWidgetCleanup(() => {
        state.disposed = true;
        stopStaticTimer();
        document.removeEventListener('visibilitychange', onVisible);
        clearTimeout(rotateTimer);
        clearTimeout(frameTimer);
        clearInterval(listTimer);
        clearTimeout(refreshTimer);
        rotateTimer = 0;
        frameTimer = 0;
        listTimer = 0;
        refreshTimer = 0;
        if (refs.image) refs.image.removeAttribute('src');
    });
}
