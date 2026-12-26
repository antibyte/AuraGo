// Runs first in every page that Code Studio shows below a path of AuraGo.
//
// The server behind the page believes that it stands at the root of its host, but the
// page lives below a prefix, and its sandbox gives it no origin. This script adds the
// prefix to what the scripts of the page ask for, and replaces what a page without an
// origin does not have. It protects nothing: the sandbox does that without it.
(() => {
    'use strict';
    const tag = document.currentScript;
    const mark = Symbol.for('aurago.port');
    if (!tag || window[mark]) return;
    Object.defineProperty(window, mark, { value: true });
    const prefix = tag.dataset.prefix;
    const port = tag.dataset.port;
    tag.remove(); // a framework that takes the document over expects its own elements only

    // ---- addresses ----

    const hosts = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].map((name) => port === '80' ? name : `${name}:${port}`));
    hosts.add(location.host); // scripts build addresses from location

    const prefixed = (path) => path === prefix || path.startsWith(prefix + '/');

    // The same rules as codeStudioPortURLs.page, for one more host: that of the page.
    function page(value) {
        const text = String(value);
        const target = text.trimStart();
        if (/^\/(?![/\\])/.test(target)) return prefixed(target) ? target : prefix + target;
        if (!/^(?:https?:|wss?:)?\/\//i.test(target)) return text;
        let url;
        try { url = new URL(target, location.href); } catch { return text; }
        if (!hosts.has(url.host)) return text;
        const secure = location.protocol === 'https:' ? 's' : '';
        const scheme = (/^ws/.test(url.protocol) ? 'ws' : 'http') + secure;
        const path = prefixed(url.pathname) ? url.pathname : prefix + url.pathname;
        return `${scheme}://${location.host}${path}${url.search}${url.hash}`;
    }

    const own = (value) => {
        try {
            const url = new URL(page(value), document.baseURI);
            return url.host === location.host && prefixed(url.pathname);
        } catch { return false; }
    };

    const css = (text) => String(text).replace(/(\burl\(\s*["']?|@import\s+["'])([^"')\s]+)/gi, (_, start, target) => start + page(target));

    const srcset = (value) => String(value).replace(/([^\s,]\S*[^\s,]|[^\s,])(\s+[^,]*)?(,|$)/g,
        (_, target, size = '', end) => page(target) + size + end);

    // What the page reads back is what it has written.
    const written = (value) => typeof value === 'string' && value.startsWith(prefix + '/') ? value.slice(prefix.length) : value;

    // ---- requests ----

    const wrap = (name, change) => {
        const real = window[name];
        if (typeof real !== 'function') return;
        window[name] = new Proxy(real, {
            construct: (target, args, self) => Reflect.construct(target, change(args), self === window[name] ? target : self),
        });
    };

    const RealRequest = window.Request;
    // The browser would refuse the answer to a request with credentials, and those of
    // AuraGo never belong to this page.
    const options = (input, init) => {
        if (init instanceof RealRequest || !own(input instanceof RealRequest ? input.url : input)) return init;
        const changed = { ...init, referrerPolicy: 'no-referrer' };
        if ((init?.credentials ?? input?.credentials) === 'include') changed.credentials = 'omit';
        if ((init?.mode ?? input?.mode) === 'same-origin') changed.mode = 'cors';
        return changed;
    };
    const address = (input) => input instanceof RealRequest ? input : page(input);
    wrap('Request', ([input, init, ...rest]) => [address(input), options(input, init), ...rest]);
    const realFetch = window.fetch;
    window.fetch = function fetch(input, init) {
        return Reflect.apply(realFetch, this ?? window, [address(input), options(input, init)]);
    };
    wrap('WebSocket', ([url, ...rest]) => [page(url), ...rest]);
    wrap('EventSource', ([url, init]) => own(url) ? [page(url)] : [url, init]);
    wrap('Audio', (args) => args.length ? [page(args[0])] : args);
    wrap('FontFace', ([family, source, ...rest]) => [family, typeof source === 'string' ? css(source) : source, ...rest]);

    const replace = (object, name, build) => {
        const found = object && Object.getOwnPropertyDescriptor(object, name);
        if (typeof found?.value === 'function') Object.defineProperty(object, name, { ...found, value: build(found.value) });
    };

    const requests = new WeakMap(); // XMLHttpRequest -> { own, credentials }
    const credentials = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'withCredentials');
    replace(XMLHttpRequest.prototype, 'open', (real) => function open(method, url, ...rest) {
        const state = { own: own(url), credentials: requests.get(this)?.credentials ?? credentials.get.call(this) };
        real.call(this, method, page(url), ...(rest.length ? rest : [true]));
        requests.set(this, state);
        credentials.set.call(this, state.credentials && !state.own);
    });
    Object.defineProperty(XMLHttpRequest.prototype, 'withCredentials', {
        ...credentials,
        get() { return requests.get(this)?.credentials ?? credentials.get.call(this); },
        set(value) {
            const state = requests.get(this);
            if (state) state.credentials = Boolean(value);
            credentials.set.call(this, state?.own ? false : value);
        },
    });
    replace(Navigator.prototype, 'sendBeacon', (real) => function sendBeacon(url, data) {
        if (!own(url)) return real.call(this, url, data);
        realFetch(page(url), { method: 'POST', body: data, keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => {});
        return true;
    });

    // ---- what a page without an origin does not have ----

    function memoryStorage() {
        const items = new Map();
        const methods = {
            getItem: (key) => items.get(String(key)) ?? null,
            setItem: (key, value) => { items.set(String(key), String(value)); },
            removeItem: (key) => { items.delete(String(key)); },
            clear: () => { items.clear(); },
            key: (index) => [...items.keys()][index] ?? null,
        };
        return new Proxy(Object.create(Storage.prototype), {
            get: (target, key) => {
                if (key === 'length') return items.size;
                if (typeof key === 'symbol') return Reflect.get(Object.prototype, key);
                return Object.hasOwn(methods, key) ? methods[key] : items.get(key);
            },
            set: (_, key, value) => { methods.setItem(key, value); return true; },
            has: (target, key) => items.has(key) || key in target,
            deleteProperty: (_, key) => { items.delete(key); return true; },
            ownKeys: () => [...items.keys()],
            defineProperty: (_, key, { value }) => { methods.setItem(key, value); return true; },
            getOwnPropertyDescriptor: (_, key) => items.has(key)
                ? { value: items.get(key), writable: true, enumerable: true, configurable: true } : undefined,
        });
    }
    for (const name of ['localStorage', 'sessionStorage']) {
        const storage = memoryStorage();
        Object.defineProperty(window, name, { configurable: true, enumerable: true, get: () => storage });
    }
    Object.defineProperty(document, 'cookie', { configurable: true, enumerable: true, get: () => '', set: () => {} });
    delete Navigator.prototype.serviceWorker; // pages ask whether it is there

    for (const name of ['pushState', 'replaceState']) {
        replace(History.prototype, name, (real) => function (state, title, url) {
            try {
                return url == null ? real.call(this, state, title) : real.call(this, state, title, page(url));
            } catch (error) {
                if (error?.name !== 'SecurityError') throw error;
                // Routers remember the address themselves and go on.
                return real.call(this, state, title);
            }
        });
    }

    // ---- elements ----

    const anyway = () => 'no-referrer'; // the address of the page holds its token
    const attributes = {
        href: page, src: page, action: page, formaction: page, poster: page, background: page, 'xlink:href': page,
        srcset, imagesrcset: srcset, style: css, referrerpolicy: anyway,
    };
    const changeFor = (element, name) => {
        const key = String(name).toLowerCase();
        if (key === 'data' && element.localName === 'object') return page;
        return Object.hasOwn(attributes, key) ? attributes[key] : null;
    };
    const { getAttribute, setAttribute } = Element.prototype;
    replace(Element.prototype, 'setAttribute', (real) => function (name, value) {
        const change = changeFor(this, name);
        return real.call(this, name, change ? change(value) : value);
    });
    replace(Element.prototype, 'setAttributeNS', (real) => function (space, name, value) {
        const change = changeFor(this, name);
        return real.call(this, space, name, change ? change(value) : value);
    });
    replace(Element.prototype, 'getAttribute', (real) => function (name) {
        const value = real.call(this, name);
        return changeFor(this, name) === page ? written(value) : value;
    });

    const properties = {
        HTMLAnchorElement: { href: page, referrerPolicy: anyway }, HTMLAreaElement: { href: page, referrerPolicy: anyway },
        HTMLBaseElement: { href: page }, HTMLButtonElement: { formAction: page }, HTMLEmbedElement: { src: page },
        HTMLFormElement: { action: page }, HTMLIFrameElement: { src: page, referrerPolicy: anyway },
        HTMLImageElement: { src: page, srcset, referrerPolicy: anyway }, HTMLInputElement: { src: page, formAction: page },
        HTMLLinkElement: { href: page, imageSrcset: srcset, referrerPolicy: anyway }, HTMLMediaElement: { src: page },
        HTMLObjectElement: { data: page }, HTMLScriptElement: { src: page, referrerPolicy: anyway },
        HTMLSourceElement: { src: page, srcset }, HTMLTrackElement: { src: page }, HTMLVideoElement: { poster: page },
        CSSStyleDeclaration: { cssText: css },
    };
    const setter = (object, name, change) => {
        const found = object && Object.getOwnPropertyDescriptor(object, name);
        if (found?.set) Object.defineProperty(object, name, { ...found, set(value) { found.set.call(this, change(value, this)); } });
    };
    for (const [type, changes] of Object.entries(properties)) {
        for (const [name, change] of Object.entries(changes)) setter(window[type]?.prototype, name, change);
    }
    // Without crossorigin, a canvas that shows an image of the server could not be read. An
    // image of another host may not have it: that host would have to allow it.
    const readable = new WeakSet();
    const guarded = new WeakSet();
    const plain = (image) => readable.delete(image) && (image.removeAttribute('crossorigin'), true);
    const guard = (event) => {
        // The server has sent the browser on to another host. Without the attribute the
        // browser loads the image again by itself.
        if (plain(event.target)) event.stopImmediatePropagation();
    };
    setter(HTMLImageElement.prototype, 'src', (value, image) => {
        if (!own(value)) {
            plain(image);
        } else if (!image.hasAttribute('crossorigin')) {
            readable.add(image);
            image.crossOrigin = 'anonymous';
            if (!guarded.has(image)) image.addEventListener('error', guard, true); // before those of the page
            guarded.add(image);
        }
        return value;
    });
    replace(CSSStyleDeclaration.prototype, 'setProperty', (real) => function (name, value, ...rest) {
        return real.call(this, name, typeof value === 'string' ? css(value) : value, ...rest);
    });
    for (const name of ['insertRule', 'replace', 'replaceSync']) {
        replace(CSSStyleSheet.prototype, name, (real) => function (text, ...rest) { return real.call(this, css(text), ...rest); });
    }

    function correct(element) {
        if (element.attributes.length > 1000) return; // like codeStudioPortAttributes
        for (const { name, value } of [...element.attributes]) {
            const change = changeFor(element, name);
            const right = change ? change(value) : value;
            if (right !== value) setAttribute.call(element, name, right);
        }
        if (element.localName === 'style' && css(element.textContent) !== element.textContent) element.textContent = css(element.textContent);
    }
    // done holds elements whose content is done, too: a page that grows from the outside to
    // the inside names every element once more with each one around it.
    const correctAll = (root, done = new Set()) => {
        if (!root.querySelectorAll || done.has(root)) return;
        for (const element of [root, ...root.querySelectorAll('*')]) {
            if (done.has(element)) continue;
            done.add(element);
            if (element.nodeType === Node.ELEMENT_NODE) correct(element);
        }
    };

    // HTML in a string is corrected before the browser loads the first image of it.
    const suspicious = /=\s*(?:["']\s*)?\/(?!\/)|url\(\s*["']?\/|(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0):/i;
    const markup = (value, element) => {
        const text = String(value ?? '');
        if (!suspicious.test(text) || element.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
            ['style', 'script', 'textarea', 'title', 'html'].includes(element.localName)) return value;
        const template = document.createElement('template');
        realInner.set.call(template, text);
        correctAll(template.content);
        return realInner.get.call(template);
    };
    const realInner = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    setter(Element.prototype, 'innerHTML', markup);
    setter(Element.prototype, 'outerHTML', (value, element) => markup(value, element.parentElement ?? element));
    replace(Element.prototype, 'insertAdjacentHTML', (real) => function (where, text) { return real.call(this, where, markup(text, this)); });
    for (const name of ['write', 'writeln']) { // can hold half an element
        replace(Document.prototype, name, (real) => function (...parts) {
            return real.apply(this, parts.map((part) => String(part).replace(/(\s(?:src|href|action|poster)\s*=\s*["']?)(\/[^"'\s>]*)/gi,
                (_, start, target) => start + page(target))));
        });
    }

    const observer = new MutationObserver((records) => {
        const done = new Set();
        for (const { type, target, addedNodes } of records) {
            if (type === 'childList') {
                addedNodes.forEach((node) => correctAll(node, done));
                if (target.localName === 'style') correct(target);
            } else if (type === 'attributes') {
                correct(target);
            } else if (target.parentNode?.localName === 'style') {
                correct(target.parentNode);
            }
        }
    });
    // Addresses in attributes are corrected as they are set. Only a single property of a
    // style cannot be caught before it is there.
    const watched = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style'] };
    observer.observe(document, watched);
    replace(Element.prototype, 'attachShadow', (real) => function (init) {
        const root = real.call(this, init);
        observer.observe(root, watched);
        return root;
    });

    // ---- navigation ----

    replace(window, 'open', (real) => function open(url, ...rest) {
        return real.call(this ?? window, url === undefined || url === '' ? url : page(url), ...rest);
    });
    const beforeLeaving = (event) => {
        for (const element of [...event.composedPath(), event.submitter]) if (element instanceof Element) correct(element);
    };
    addEventListener('click', beforeLeaving, true);
    addEventListener('auxclick', beforeLeaving, true);
    addEventListener('submit', beforeLeaving, true);
})();
