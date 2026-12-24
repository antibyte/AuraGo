(function () {
    'use strict';

    const REQUEST_TYPE = 'aurago.desktop.request';
    const RESPONSE_TYPE = 'aurago.desktop.response';
    const MENU_ACTION_TYPE = 'aurago.desktop.menu-action';
    const CONTEXT_MENU_ACTION_TYPE = 'aurago.desktop.context-menu-action';
    const CONTEXT_MENU_STATE_TYPE = 'aurago.desktop.context-menu-state';
    const ACTIVITY_TYPE = 'aurago.desktop.activity';
    const ACTIVITY_PING_MS = 5000;
    const RUNTIME = 'aura-desktop-sdk@1';
    const VERSION = '1.0.0';
    let requestSeq = 0;
    let contextPromise = null;
    let iconContextPromise = null;
    let iconEpoch = 0;
    let latestIconAppearance = null;
    let iconManifestPromise = null;
    const pending = new Map();
    const menuActionHandlers = new Map();
    const menuDirectActions = new Map();
    const contextMenuActionHandlers = new Map();
    const contextMenuDirectActions = new Map();
    let menuActionSeq = 0;
    let contextMenuActionSeq = 0;
    let contextMenuDisposer = null;
    let contextMenuOpen = false;
    let parentPort = null;
    let widgetAutoResizeStarted = false;
    let widgetAutoResizeFrame = 0;
    let widgetAutoResizeObserver = null;
    let lastWidgetResizePayload = null;
    let lastWidgetResizePostAt = 0;
    let lastActivityPingAt = 0;

    function rejectPendingForPort(port) {
        for (const [id, item] of pending) {
            if (item.port !== port) continue;
            pending.delete(id);
            window.clearTimeout(item.timer);
            const error = new Error('Desktop bridge connection changed before the request completed');
            error.status = 0;
            item.reject(error);
        }
    }

    function receiveParentMessage(event, port) {
        const msg = event && event.data;
        if (!msg || port !== parentPort) return;
        if (msg.type === 'aurago.desktop.appearance') {
            const appearance = msg.payload;
            if (!appearance || !Number.isInteger(appearance.revision) || (latestIconAppearance && appearance.revision <= latestIconAppearance.revision)) return;
            latestIconAppearance = appearance;
            invalidateIconContext();
            return;
        }
        if (msg.type === MENU_ACTION_TYPE) {
            dispatchMenuAction(msg.actionId);
            return;
        }
        if (msg.type === CONTEXT_MENU_STATE_TYPE) {
            contextMenuOpen = msg.open === true;
            return;
        }
        if (msg.type === CONTEXT_MENU_ACTION_TYPE) {
            dispatchContextMenuAction(msg.actionId);
            return;
        }
        if (msg.type !== RESPONSE_TYPE || !pending.has(msg.id)) return;
        const item = pending.get(msg.id);
        if (item.port !== port) return;
        pending.delete(msg.id);
        window.clearTimeout(item.timer);
        if (msg.ok) {
            item.resolve(msg.payload);
        } else {
            const error = new Error(msg.error || 'Desktop bridge request failed');
            error.status = Number(msg.status) || 0;
            item.reject(error);
        }
    }

    function sendPendingRequest(id, item) {
        if (!parentPort || item.sent) return;
        item.sent = true;
        item.port = parentPort;
        try {
            parentPort.postMessage({
                type: REQUEST_TYPE,
                id,
                action: item.action,
                payload: item.payload
            });
        } catch (error) {
            pending.delete(id);
            window.clearTimeout(item.timer);
            item.reject(error);
        }
    }

    function connectParentPort(port) {
        if (!port || typeof port.postMessage !== 'function') return;
        const previous = parentPort;
        if (previous && previous !== port) rejectPendingForPort(previous);
        parentPort = port;
        port.addEventListener('message', event => receiveParentMessage(event, port));
        port.addEventListener('messageerror', () => rejectPendingForPort(port));
        port.start();
        if (previous !== port) {
            latestIconAppearance = null;
            invalidateIconContext();
        }
        for (const [id, item] of pending) sendPendingRequest(id, item);
    }

    const channelBridge = window.__AURAGO_DESKTOP_SDK_CHANNEL__;
    if (channelBridge && typeof channelBridge.onPort === 'function') {
        channelBridge.onPort(connectParentPort);
    }

    function parentRequest(action, payload) {
        const id = 'sdk-' + Date.now() + '-' + (++requestSeq);
        return new Promise((resolve, reject) => {
            const timer = window.setTimeout(() => {
                pending.delete(id);
                reject(new Error('Desktop bridge request timed out'));
            }, 15000);
            const item = { resolve, reject, timer, action, payload: payload || {}, sent: false, port: null };
            pending.set(id, item);
            sendPendingRequest(id, item);
        });
    }

    function dispatchMenuAction(actionId) {
        const id = String(actionId || '');
        const direct = menuDirectActions.get(id);
        if (typeof direct === 'function') {
            direct(id);
            return;
        }
        menuActionHandlers.forEach(handler => {
            if (typeof handler === 'function') handler(id);
        });
    }

    function dispatchContextMenuAction(actionId) {
        const id = String(actionId || '');
        const direct = contextMenuDirectActions.get(id);
        if (typeof direct === 'function') {
            direct(id);
            return;
        }
        contextMenuActionHandlers.forEach(handler => {
            if (typeof handler === 'function') handler(id);
        });
    }

    function context() {
        if (!contextPromise) contextPromise = parentRequest('desktop:context').then(ctx => {
            const appearance = latestIconAppearance;
            if (appearance && appearance.revision > ((ctx.icon_appearance || {}).revision || 0)) {
                ctx = { ...ctx, icon_appearance: appearance, bootstrap: { ...ctx.bootstrap, settings: { ...((ctx.bootstrap || {}).settings || {}), ...appearance.settings } } };
            }
            return ctx;
        });
        return contextPromise;
    }

    function widgetIdFromLocation() {
        try {
            return new URLSearchParams(window.location.search).get('widget_id') || '';
        } catch (_) {
            return '';
        }
    }

    function measureWidgetContentSize() {
        const doc = document.documentElement;
        const body = document.body;
        let contentWidth = 0;
        let contentHeight = 0;
        const viewportWidth = window.innerWidth || doc.clientWidth || (body && body.clientWidth) || 0;
        const viewportHeight = window.innerHeight || doc.clientHeight || (body && body.clientHeight) || 0;
        const include = node => {
            if (!node) return;
            const rect = typeof node.getBoundingClientRect === 'function' ? node.getBoundingClientRect() : null;
            const left = rect ? rect.left + (window.scrollX || 0) : 0;
            const top = rect ? rect.top + (window.scrollY || 0) : 0;
            contentWidth = Math.max(contentWidth, node.scrollWidth || 0, node.offsetWidth || 0, node.clientWidth || 0, rect ? rect.right + (window.scrollX || 0) : 0, left + (node.scrollWidth || 0));
            if (node === doc || node === body) return;
            const nodeHeight = Math.max(node.clientHeight || 0, node.offsetHeight || 0, rect ? rect.height : 0);
            const fillsViewport = viewportHeight > 0 && nodeHeight >= viewportHeight - 2 && (node.scrollHeight || 0) <= nodeHeight + 2 && node.children && node.children.length;
            if (fillsViewport) return;
            contentHeight = Math.max(contentHeight, node.scrollHeight || 0, node.offsetHeight || 0, node.clientHeight || 0, rect ? rect.bottom + (window.scrollY || 0) : 0, top + (node.scrollHeight || 0));
        };
        include(doc);
        include(body);
        if (body) body.querySelectorAll('*').forEach(include);
        const documentScrollHeight = Math.max(doc.scrollHeight || 0, body ? body.scrollHeight || 0 : 0, body ? body.offsetHeight || 0 : 0);
        const contentOverflowsViewport = viewportHeight > 0 && documentScrollHeight > viewportHeight + 2;
        if (contentOverflowsViewport) contentHeight = Math.max(contentHeight, documentScrollHeight);
        return {
            width: Math.ceil(contentWidth),
            height: Math.ceil(Math.max(contentHeight, 1)),
            viewportWidth: Math.ceil(viewportWidth),
            viewportHeight: Math.ceil(viewportHeight)
        };
    }

    function normalizeWidgetResizePayload(options) {
        const measured = measureWidgetContentSize();
        const data = options && typeof options === 'object' ? options : measured;
        return {
            width: Math.ceil(Number(data.width || data.w || measured.width || 0)),
            height: Math.ceil(Number(data.height || data.h || measured.height || 0)),
            viewportWidth: Math.ceil(Number(data.viewportWidth || data.viewport_width || measured.viewportWidth || 0)),
            viewportHeight: Math.ceil(Number(data.viewportHeight || data.viewport_height || measured.viewportHeight || 0))
        };
    }

    function shouldSendWidgetResize(next) {
        if (!next) return false;
        const now = Date.now();
        if (lastWidgetResizePayload && now - lastWidgetResizePostAt < 250) return false;
        if (!lastWidgetResizePayload) {
            lastWidgetResizePayload = next;
            lastWidgetResizePostAt = now;
            return true;
        }
        const changed = Math.abs(next.width - lastWidgetResizePayload.width) > 2 ||
            Math.abs(next.height - lastWidgetResizePayload.height) > 2;
        if (changed) {
            lastWidgetResizePayload = next;
            lastWidgetResizePostAt = now;
        }
        return changed;
    }

    function queueWidgetAutoResize() {
        if (!widgetAutoResizeStarted) return;
        if (widgetAutoResizeFrame) window.cancelAnimationFrame(widgetAutoResizeFrame);
        widgetAutoResizeFrame = window.requestAnimationFrame(() => {
            widgetAutoResizeFrame = 0;
            const payload = normalizeWidgetResizePayload(measureWidgetContentSize());
            if (!shouldSendWidgetResize(payload)) return;
            widgets.resize(payload).catch(() => {});
        });
    }

    function startWidgetAutoResize() {
        if (widgetAutoResizeStarted || !widgetIdFromLocation()) return;
        widgetAutoResizeStarted = true;
        queueWidgetAutoResize();
        if (window.ResizeObserver) {
            widgetAutoResizeObserver = new ResizeObserver(queueWidgetAutoResize);
            if (document.documentElement) widgetAutoResizeObserver.observe(document.documentElement);
            if (document.body) widgetAutoResizeObserver.observe(document.body);
        }
        window.addEventListener('load', queueWidgetAutoResize, { once: true });
        window.addEventListener('resize', queueWidgetAutoResize);
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(queueWidgetAutoResize).catch(() => {});
        }
    }

    function append(parent, child) {
        if (child == null || child === false) return;
        if (Array.isArray(child)) {
            child.forEach(item => append(parent, item));
            return;
        }
        if (child instanceof Node) {
            parent.appendChild(child);
            return;
        }
        parent.appendChild(document.createTextNode(String(child)));
    }

    function el(tag, attrs, children) {
        const node = document.createElement(tag);
        Object.entries(attrs || {}).forEach(([key, value]) => {
            if (value == null || value === false) return;
            if (key === 'className') node.className = value;
            else if (key === 'text') node.textContent = value;
            else if (key === 'html') node.innerHTML = value;
            else if (key === 'dataset') Object.entries(value).forEach(([name, data]) => { node.dataset[name] = data; });
            else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
            else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
            else if (value === true) node.setAttribute(key, '');
            else node.setAttribute(key, String(value));
        });
        append(node, children);
        return node;
    }

    function loadIcons() {
        if (!iconManifestPromise) {
            iconManifestPromise = loadIconContext()
                .then(ctx => ctx.sprite || null)
                .catch(() => null);
        }
        return iconManifestPromise;
    }

    function invalidateIconContext() {
        iconEpoch++;
        contextPromise = null;
        iconContextPromise = null;
        iconManifestPromise = null;
        document.querySelectorAll('[data-ad-icon-key]').forEach(refreshSDKIcon);
    }

    function loadIconContext() {
        if (!iconContextPromise) {
            iconContextPromise = context().then(ctx => ({
                sprite: ctx.icon_manifest || null,
                themes: ctx.icon_theme_manifests || (ctx.papirus_icon_manifest ? { papirus: ctx.papirus_icon_manifest } : {}),
                settings: { ...((ctx.bootstrap || {}).settings || {}), ...((latestIconAppearance || ctx.icon_appearance || {}).settings || {}) },
                scheme: (latestIconAppearance || ctx.icon_appearance || {}).scheme || 'light',
                version: ctx.build_version || 'dev'
            })).catch(() => ({ sprite: null, themes: {}, settings: {}, scheme: 'light', version: 'dev' }));
        }
        return iconContextPromise;
    }

    function normalizeIconName(name) {
        return String(name || '').trim().toLowerCase().replace(/[^a-z0-9:_-]+/g, '_');
    }

    function themeIconPath(iconContext, name, usage) {
        return window.AuraDesktopIcons.path(iconContext.themes, iconContext.settings || {}, iconContext.scheme, name, usage);
    }

    function spriteIconName(name) {
        const normalized = normalizeIconName(name);
        return normalized.startsWith('sprite:') ? normalized.slice('sprite:'.length) : normalized;
    }

    function resolveIconSource(name, iconContext, usage) {
        iconContext = iconContext || {};
        const normalized = normalizeIconName(name);
        if (!normalized) return { type: 'fallback' };
        if (!normalized.startsWith('sprite:')) {
            const path = themeIconPath(iconContext, normalized, usage);
            if (path) return { type: 'theme', path };
        }
        const spriteName = spriteIconName(normalized);
        const manifest = iconContext.sprite;
        const exists = manifest && Array.isArray(manifest.icons) && manifest.icons.some(item => item.name === spriteName);
        return exists ? { type: 'sprite', name: spriteName } : { type: 'fallback' };
    }

    function applySpriteIcon(span, manifest, name, size) {
        if (!manifest || !Array.isArray(manifest.icons)) {
            span.textContent = String(name || 'app').slice(0, 2).toUpperCase();
            span.classList.add('ad-icon-fallback');
            return;
        }
        const icon = manifest.icons.find(item => item.name === name);
        if (!icon) {
            span.textContent = String(name || 'app').slice(0, 2).toUpperCase();
            span.classList.add('ad-icon-fallback');
            return;
        }
        const iconSize = manifest.icon_size || 128;
        const scale = size / iconSize;
        span.style.backgroundImage = "url('/img/desktop-icons-sprite.png')";
        span.style.backgroundSize = `${Math.round((manifest.width || 1536) * scale)}px ${Math.round((manifest.height || 1536) * scale)}px`;
        span.style.backgroundPosition = `${Math.round(-icon.x * scale)}px ${Math.round(-icon.y * scale)}px`;
    }

    function applyResolvedIcon(span, iconContext, name, size, usage) {
        span.replaceChildren();
        span.classList.remove('ad-theme-icon', 'ad-papirus-icon', 'ad-icon-fallback');
        span.style.backgroundImage = 'none';
        span.style.backgroundPosition = '';
        span.style.backgroundSize = '';
        const source = resolveIconSource(name, iconContext, usage);
        if (source.type === 'theme') {
            const image = document.createElement('img');
            image.alt = '';
            image.draggable = false;
            image.style.cssText = 'width:100%;height:100%;object-fit:contain;pointer-events:none';
            image.addEventListener('error', () => {
                if (image.parentNode !== span) return;
                span.textContent = String(name || '?').slice(0, 2).toUpperCase();
                span.classList.add('ad-icon-fallback');
            });
            image.src = source.path + '?v=' + encodeURIComponent(iconContext.version || 'dev');
            span.classList.add('ad-theme-icon', 'ad-papirus-icon');
            span.appendChild(image);
            return;
        }
        applySpriteIcon(span, iconContext && iconContext.sprite, source.name || name, size);
    }

    function refreshSDKIcon(span) {
        const epoch = iconEpoch;
        span.__adIconEpoch = epoch;
        const { adIconKey: name, adIconSize: size, adIconUsage: usage } = span.dataset;
        // Clear old artwork even when the next context or asset cannot be loaded.
        applyResolvedIcon(span, {}, name, Number(size), usage);
        loadIconContext().then(iconContext => {
            if (epoch !== iconEpoch) { if (span.__adIconEpoch === epoch) refreshSDKIcon(span); return; }
            applyResolvedIcon(span, iconContext, name, Number(size), usage);
        });
    }

    function desktopIcon(name, options) {
        const size = Math.max(8, Math.min(256, Number((options && options.size) || 22) || 22));
        const usage = options && options.usage || 'icon';
        const span = el('span', {
            className: 'ad-icon',
            'aria-hidden': 'true',
            'data-ad-icon-key': name,
            'data-ad-icon-size': size,
            'data-ad-icon-usage': usage,
            style: { width: size + 'px', height: size + 'px' }
        });
        refreshSDKIcon(span);
        return span;
    }

    function spriteIcon(name, options) {
        return desktopIcon('sprite:' + name, options);
    }

    const ui = {};

    ui.icon = function icon(name, options) {
        return desktopIcon(name, options);
    };

    ui.button = function button(options) {
        options = options || {};
        const className = ['ad-button', options.variant ? 'ad-button-' + options.variant : ''].filter(Boolean).join(' ');
        const buttonEl = el('button', {
            className,
            type: options.type || 'button',
            title: options.title || options.label || '',
            onclick: options.onClick
        }, [
            options.icon ? ui.icon(options.icon, { size: options.iconSize || 20, usage: 'action' }) : null,
            options.label ? el('span', { className: 'ad-button-label', text: options.label }) : null
        ]);
        return buttonEl;
    };

    ui.toolbar = function toolbar(items) {
        return el('div', { className: 'ad-toolbar' }, items || []);
    };

    function serializeMenuItems(items) {
        return (Array.isArray(items) ? items : []).map((item, index) => {
            if (!item) return null;
            if (item.type === 'separator' || item.separator) return { type: 'separator' };
            const actionId = item.actionId || (typeof item.action === 'string' ? item.action : '') || item.id || ('item-' + index);
            const serialized = {
                id: item.id || actionId,
                label: item.label || '',
                labelKey: item.labelKey || '',
                icon: item.icon || '',
                fallback: item.fallback || '',
                shortcut: item.shortcut || '',
                disabled: !!item.disabled,
                checked: !!item.checked,
                hidden: !!item.hidden
            };
            const children = item.items || item.children;
            if (children) {
                serialized.items = serializeMenuItems(children);
            } else {
                serialized.actionId = actionId;
                if (typeof item.action === 'function') menuDirectActions.set(actionId, item.action);
            }
            return serialized;
        }).filter(Boolean);
    }

    function serializeMenus(menus) {
        menuDirectActions.clear();
        return (Array.isArray(menus) ? menus : []).map((menu, index) => ({
            id: menu && menu.id || ('menu-' + index),
            label: menu && menu.label || '',
            labelKey: menu && menu.labelKey || '',
            hidden: !!(menu && menu.hidden),
            items: serializeMenuItems(menu && menu.items)
        }));
    }

    function serializeContextMenuItems(items) {
        return (Array.isArray(items) ? items : []).map((item, index) => {
            if (!item) return null;
            if (item.type === 'separator' || item.separator) return { type: 'separator' };
            const actionId = item.actionId || (typeof item.action === 'string' ? item.action : '') || item.id || ('context-item-' + index);
            const serialized = {
                id: item.id || actionId,
                label: item.label || '',
                labelKey: item.labelKey || '',
                icon: item.icon || '',
                fallback: item.fallback || '',
                shortcut: item.shortcut || '',
                disabled: !!item.disabled,
                checked: !!item.checked,
                hidden: !!item.hidden
            };
            const children = item.items || item.children;
            if (children) {
                serialized.items = serializeContextMenuItems(children);
            } else {
                serialized.actionId = actionId;
                if (typeof item.action === 'function') contextMenuDirectActions.set(actionId, item.action);
            }
            return serialized;
        }).filter(Boolean);
    }

    function contextMenuPoint(eventOrPoint) {
        if (eventOrPoint && typeof eventOrPoint.preventDefault === 'function') {
            eventOrPoint.preventDefault();
            if (typeof eventOrPoint.stopPropagation === 'function') eventOrPoint.stopPropagation();
            return { x: eventOrPoint.clientX || 0, y: eventOrPoint.clientY || 0 };
        }
        if (eventOrPoint && typeof eventOrPoint === 'object') {
            return { x: Number(eventOrPoint.x || eventOrPoint.clientX || 0), y: Number(eventOrPoint.y || eventOrPoint.clientY || 0) };
        }
        return { x: Math.round(window.innerWidth / 2), y: Math.round(window.innerHeight / 2) };
    }

    ui.menu = {
        set(menus) {
            return parentRequest('desktop:menu:set', { menus: serializeMenus(menus) });
        },
        clear() {
            menuDirectActions.clear();
            return parentRequest('desktop:menu:clear');
        },
        onAction(handler) {
            const id = 'handler-' + (++menuActionSeq);
            menuActionHandlers.set(id, handler);
            return () => menuActionHandlers.delete(id);
        }
    };

    ui.contextMenu = {
        set(itemsOrFactory) {
            if (contextMenuDisposer) {
                contextMenuDisposer();
                contextMenuDisposer = null;
            }
            contextMenuDirectActions.clear();
            parentRequest('desktop:context-menu:clear').catch(() => {});
            const handler = event => {
                const items = typeof itemsOrFactory === 'function' ? itemsOrFactory(event) : itemsOrFactory;
                if (!items || (Array.isArray(items) && !items.length)) {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                }
                ui.contextMenu.show(items, event);
            };
            document.addEventListener('contextmenu', handler);
            contextMenuDisposer = () => document.removeEventListener('contextmenu', handler);
            return contextMenuDisposer;
        },
        show(items, eventOrPoint) {
            contextMenuDirectActions.clear();
            const point = contextMenuPoint(eventOrPoint);
            return parentRequest('desktop:context-menu:show', {
                x: point.x,
                y: point.y,
                items: serializeContextMenuItems(items)
            });
        },
        clear() {
            if (contextMenuDisposer) {
                contextMenuDisposer();
                contextMenuDisposer = null;
            }
            contextMenuDirectActions.clear();
            return parentRequest('desktop:context-menu:clear');
        },
        onAction(handler) {
            const id = 'context-handler-' + (++contextMenuActionSeq);
            contextMenuActionHandlers.set(id, handler);
            return () => contextMenuActionHandlers.delete(id);
        }
    };

    ui.clipboard = {
        readText() {
            return parentRequest('desktop:clipboard:read-text').then(body => body && body.text || '');
        },
        writeText(text) {
            return parentRequest('desktop:clipboard:write-text', { text: String(text == null ? '' : text) });
        }
    };

    ui.panel = function panel(children, options) {
        return el('section', { className: 'ad-panel' + ((options && options.compact) ? ' ad-panel-compact' : '') }, children || []);
    };

    ui.card = function card(options) {
        options = options || {};
        return el('article', { className: 'ad-card' }, [
            options.icon ? ui.icon(options.icon, { size: 28 }) : null,
            el('div', { className: 'ad-card-content' }, [
                options.title ? el('h3', { text: options.title }) : null,
                options.body ? el('p', { text: options.body }) : null,
                options.content || null
            ])
        ]);
    };

    ui.emptyState = function emptyState(options) {
        options = options || {};
        return el('div', { className: 'ad-empty' }, [
            options.icon ? ui.icon(options.icon, { size: 34 }) : null,
            options.title ? el('strong', { text: options.title }) : null,
            options.body ? el('span', { text: options.body }) : null
        ]);
    };

    ui.input = function input(options) {
        options = options || {};
        return el('input', {
            className: 'ad-input',
            type: options.type || 'text',
            placeholder: options.placeholder || '',
            value: options.value || '',
            oninput: options.onInput
        });
    };

    ui.textarea = function textarea(options) {
        options = options || {};
        const node = el('textarea', {
            className: 'ad-textarea',
            placeholder: options.placeholder || '',
            spellcheck: options.spellcheck === true ? 'true' : 'false',
            oninput: options.onInput
        });
        node.value = options.value || '';
        return node;
    };

    ui.select = function select(options) {
        options = options || {};
        return el('select', { className: 'ad-select', onchange: options.onChange },
            (options.options || []).map(item => el('option', {
                value: item.value,
                selected: item.value === options.value
            }, item.label || item.value))
        );
    };

    ui.field = function field(options) {
        options = options || {};
        return el('label', { className: 'ad-field' }, [
            options.label ? el('span', { className: 'ad-field-label', text: options.label }) : null,
            options.control || null,
            options.hint ? el('small', { text: options.hint }) : null
        ]);
    };

    ui.toggle = function toggle(options) {
        options = options || {};
        return el('label', { className: 'ad-toggle' }, [
            el('input', {
                type: 'checkbox',
                checked: !!options.checked,
                onchange: options.onChange
            }),
            el('span', { className: 'ad-toggle-track' }),
            options.label ? el('span', { className: 'ad-toggle-label', text: options.label }) : null
        ]);
    };

    ui.tabs = function tabs(options) {
        options = options || {};
        const host = el('div', { className: 'ad-tabs' });
        (options.tabs || []).forEach(tab => {
            host.appendChild(el('button', {
                className: 'ad-tab' + (tab.id === options.active ? ' active' : ''),
                type: 'button',
                onclick: () => options.onChange && options.onChange(tab.id)
            }, tab.label || tab.id));
        });
        return host;
    };

    ui.list = function list(items, renderItem) {
        return el('div', { className: 'ad-list' }, (items || []).map((item, index) => {
            const rendered = renderItem ? renderItem(item, index) : String(item);
            return el('div', { className: 'ad-list-row' }, rendered);
        }));
    };

    ui.toast = function toast(message) {
        const node = el('div', { className: 'ad-toast', text: message || '' });
        document.body.appendChild(node);
        window.setTimeout(() => node.remove(), 3600);
        return node;
    };

    const fs = {};
    fs.list = path => parentRequest('fs:list', { path: path || '' });
    fs.read = path => parentRequest('fs:read', { path: path || '' });
    fs.write = (path, content, versionOrOptions) => {
        const options = typeof versionOrOptions === 'string'
            ? { version: versionOrOptions }
            : (versionOrOptions && typeof versionOrOptions === 'object' ? versionOrOptions : {});
        return parentRequest('fs:write', {
            path: path || '',
            content: content || '',
            ...(options.version ? { version: String(options.version) } : {})
        });
    };

    const dialogs = {};
    dialogs.openFile = options => parentRequest('dialog:open-file', options || {});
    dialogs.saveFile = options => parentRequest('dialog:save-file', options || {});
    dialogs.importFiles = options => parentRequest('dialog:import-files', options || {});
    dialogs.exportFile = options => parentRequest('dialog:export-file', typeof options === 'string' ? { path: options } : (options || {}));

    const widgets = {};
    widgets.register = definition => parentRequest('widget:upsert', definition || {});
    widgets.resize = options => parentRequest('desktop:widget:resize', normalizeWidgetResizePayload(options));

    const notifications = {};
    notifications.show = options => parentRequest('notification:show', options || {});

    const desktop = {};
    desktop.openApp = appID => parentRequest('app:open', { app_id: appID });
    desktop.context = context;

    function app(options) {
        options = options || {};
        const root = typeof options.root === 'string'
            ? document.querySelector(options.root)
            : (options.root || document.getElementById('app') || document.body);
        root.classList.add('ad-app');
        return {
            root,
            context,
            mount(content) {
                root.replaceChildren();
                append(root, content);
                return root;
            },
            toolbar(items) {
                const bar = ui.toolbar(items);
                root.prepend(bar);
                return bar;
            },
            notify(message, title) {
                return notifications.show({ title: title || options.title || '', message });
            }
        };
    }

    window.AuraDesktop = {
        version: VERSION,
        runtime: RUNTIME,
        request: parentRequest,
        context,
        app,
        el,
        ui,
        menu: ui.menu,
        contextMenu: ui.contextMenu,
        clipboard: ui.clipboard,
        fs,
        dialogs,
        widgets,
        notifications,
        desktop,
        icons: {
            resolve: name => loadIconContext().then(iconContext => resolveIconSource(name, iconContext)),
            sprite: spriteIcon,
            icon: desktopIcon,
            catalog: () => context().then(ctx => ctx && ctx.bootstrap ? ctx.bootstrap.icon_catalog || null : null),
            load: loadIcons
        }
    };
    function pingParentActivity() {
        const now = Date.now();
        if (now - lastActivityPingAt < ACTIVITY_PING_MS) return;
        lastActivityPingAt = now;
        try { window.parent.postMessage({ type: ACTIVITY_TYPE }, '*'); } catch (_) {}
    }

    // The shell draws the context menu but never receives input that lands in this frame, so the frame reports it.
    // Closing needs no state here. Only the Escape press that an open menu uses up is kept from the app.
    function dismissContextMenu(event) {
        if (!event.isTrusted || !parentPort || (event.type === 'keydown' && event.key !== 'Escape')) return;
        if (event.type === 'keydown' && contextMenuOpen) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
        parentRequest('desktop:context-menu:clear').catch(() => {});
    }

    if (window.parent && window.parent !== window) {
        ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach(type => {
            window.addEventListener(type, pingParentActivity, { capture: true, passive: true });
        });
        window.addEventListener('pointerdown', dismissContextMenu, true);
        window.addEventListener('keydown', dismissContextMenu, true);
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startWidgetAutoResize, { once: true });
    } else {
        startWidgetAutoResize();
    }
})();
