/* Network cameras widget (builtin-network-cameras): shows the cameras that are
   configured in the Network Cameras app, one at a time. The rotation advances
   every CAMERA_WIDGET_ROTATE_MS; the hold toggle stops it, so the current
   camera stays on screen until the toggle is released again. The camera list
   comes from the same go2rtc app state the Network Cameras app reads, so both
   views stay in sync. Camera names are rendered as text, never as markup. */
const CAMERA_WIDGET_ROTATE_MS = 10000;
const CAMERA_WIDGET_FRAME_MS = 2500;
const CAMERA_WIDGET_LIST_POLL_MS = 30000;
const CAMERA_WIDGET_THUMBNAIL_WIDTH = 640;
const CAMERA_WIDGET_THUMBNAIL_HEIGHT = 360;

function renderNetworkCamerasWidget(container, widget) {
    container.innerHTML = `
        <div class="vd-cam">
            <div class="vd-cam-head">
                <span class="vd-cam-head-icon">${iconMarkup('camera', 'C', 'vd-cam-head-glyph', 14)}</span>
                <span class="vd-cam-name" data-cam="name"></span>
                <span class="vd-cam-counter" data-cam="counter"></span>
                <button type="button" class="vd-cam-hold" data-cam="hold" aria-pressed="false"></button>
            </div>
            <div class="vd-cam-stage">
                <img class="vd-cam-image" data-cam="image" alt="" decoding="async">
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
        name: container.querySelector('[data-cam="name"]'),
        counter: container.querySelector('[data-cam="counter"]'),
        image: container.querySelector('[data-cam="image"]'),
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
        disposed: false
    };

    let rotateTimer = 0;
    let frameTimer = 0;
    let listTimer = 0;
    let refreshTimer = 0;
    let refreshing = false;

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

    // The thumbnail endpoint serves the camera's current frame; the cache buster
    // forces a new request so the widget shows a moving picture.
    function thumbnailURL(camera) {
        return '/api/desktop/integrations/go2rtc/thumbnail/' + encodeURIComponent(camera.id) + '.jpg' +
            '?width=' + CAMERA_WIDGET_THUMBNAIL_WIDTH +
            '&height=' + CAMERA_WIDGET_THUMBNAIL_HEIGHT +
            '&cache=1&t=' + Date.now();
    }

    function showPlaceholder(text) {
        refs.placeholder.textContent = text;
        refs.placeholder.hidden = false;
        refs.image.hidden = true;
    }

    function showFrame() {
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

        if (!camera) {
            refs.image.removeAttribute('src');
            showPlaceholder(state.loading ? t('desktop.widget_cameras_loading') : t('desktop.widget_cameras_empty'));
            return;
        }
        if (camera.enabled === false) {
            refs.image.removeAttribute('src');
            showPlaceholder(t('desktop.widget_cameras_disabled'));
            return;
        }
        showFrame();
        refs.image.src = thumbnailURL(camera);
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

    function scheduleFrameRefresh() {
        clearTimeout(frameTimer);
        frameTimer = 0;
        if (state.disposed) return;
        frameTimer = setTimeout(() => {
            if (state.disposed) return;
            if (!document.hidden) refreshFrame();
            scheduleFrameRefresh();
        }, CAMERA_WIDGET_FRAME_MS);
    }

    function refreshFrame() {
        const camera = currentCamera();
        if (!camera || camera.enabled === false || refs.image.hidden) return;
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
            list.push({ id: id, name: String(stream.name || id), enabled: true });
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
        const camera = currentCamera();
        showPlaceholder(camera && camera.enabled === false ? t('desktop.widget_cameras_disabled') : t('desktop.widget_cameras_unavailable'));
    });

    const onVisible = () => {
        if (document.hidden) return;
        scheduleListRefresh(0);
        refreshFrame();
    };
    document.addEventListener('visibilitychange', onVisible);

    renderCurrent();
    showPlaceholder(t('desktop.widget_cameras_loading'));
    refreshList();
    scheduleFrameRefresh();
    listTimer = setInterval(() => {
        if (!document.hidden) scheduleListRefresh(0);
    }, CAMERA_WIDGET_LIST_POLL_MS);

    registerWidgetCleanup(() => {
        state.disposed = true;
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
