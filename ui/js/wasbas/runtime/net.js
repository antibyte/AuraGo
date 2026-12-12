// The program can request operations, never access fetch or WebSocket directly.
(function () {
    'use strict';
    const R = globalThis.WasBasRuntime;
    R.modules.net = function (host, opts) {
        const send = opts.network;
        const handles = new Map();
        let next = 0;
        function start(method, url, headers = '{}', body = '', timeout = 15000) {
            if (!send || handles.size >= 16) return 0;
            const id = ++next;
            const h = { state:'pending', messages:[], pending:0 };
            handles.set(id, h);
            if (url.length > 4096 || headers.length > 16384 || body.length > 1048576 || method.length > 12) {
                h.state = 'error';
                h.error = 'Request too large';
            } else {
                send({ op:'start', id, method, url, headers, body, timeout });
            }
            return id;
        }
        host.networkReply = m => {
            const h = handles.get(m.id);
            if (!h || !['pending', 'open'].includes(h.state)) return;
            if (m.state === 'message') {
                if (h.state === 'open' && typeof m.text === 'string') h.messages.push(m.text);
            } else if (m.state === 'sent') {
                h.pending = Math.max(0, h.pending - 1);
            } else if (['open', 'error', 'done', 'closed'].includes(m.state)) {
                h.state = m.state;
                h.error = m.error;
                h.body = m.body;
                h.status = m.status;
                h.headers = m.headers;
            }
        };
        const str = s => host.writeStr(typeof s === 'string' ? s : '');
        host.imports.wb_net = {};
        const def = (name, sig, f) => R.defineImport(host, 'wb_net', name, sig, f);
        def('http_get', 's', url => start('GET', url));
        def('http_post', 'ss', (url, body) => start('POST', url, '{}', body));
        def('http_request', 'ssssi', (method, url, headers, body, timeout) =>
            start(method.toUpperCase() === 'WS' ? '' : method.toUpperCase(), url, headers, body, timeout));
        def('http_status', 'i', id => handles.get(id)?.status || 0);
        def('http_body', 'i', id => str(handles.get(id)?.body));
        def('http_header', 'is', (id, name) => str(handles.get(id)?.headers?.[name.toLowerCase()]));
        def('socket_open', 's', url => start('WS', url));
        def('socket_send', 'is', (id, text) => {
            const h = handles.get(id);
            if (h?.state !== 'open' || h.pending >= 16 || text.length > 65536) return 0;
            h.pending++;
            send({ op:'send', id, text });
            return 1;
        });
        def('socket_available', 'i', id => handles.get(id)?.messages.length || 0);
        def('socket_receive', 'i', id => {
            const h = handles.get(id);
            if (!h?.messages.length) return 0;
            if (h.state === 'open') send({ op:'read', id });
            return str(h.messages.shift());
        });
        def('net_state', 'i', id => str(id === 0 ? 'offline' : handles.get(id)?.state || 'closed'));
        def('net_error', 'i', id => str(id === 0 ? (send ? 'Handle limit' : 'Network unavailable') : handles.get(id)?.error));
        def('net_close', 'i', id => {
            if (handles.delete(id)) send({ op:'close', id });
            return 0;
        });
    };
})();
