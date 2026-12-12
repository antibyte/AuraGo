// Standalone, opaque transport document. No program code runs here. A fresh
// private port from the trusted parent carries only approved operations.
(function () {
    'use strict';
    const jobs = new Map();
    const max = 1048576;
    let port;

    function close(id) {
        const job = jobs.get(id);
        if (!job) return;
        jobs.delete(id);
        clearTimeout(job.timer);
        job.controller.abort();
        job.socket?.close();
    }

    async function http(job, m) {
        const response = await fetch(m.url, {
            method:m.method, headers:m.headers, body:m.body || undefined,
            credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
            mode:'cors', cache:'no-store', signal:job.controller.signal
        });
        const reader = response.body?.getReader();
        let body = '', bytes = 0;
        if (reader) {
            const decoder = new TextDecoder();
            for (;;) {
                const part = await reader.read();
                if (part.done) break;
                bytes += part.value.length;
                if (bytes > max) return job.finish('error', { error:'Response too large' });
                body += decoder.decode(part.value, { stream:true });
            }
            body += decoder.decode();
        }
        job.finish('done', { body, status:response.status, headers:Object.fromEntries(response.headers) });
    }

    function start(m) {
        const id = m.id;
        if (jobs.has(id) || jobs.size >= 16) return;
        const job = { controller:new AbortController(), unread:[], bytes:0 };
        jobs.set(id, job);
        function notify(state, fields) {
            if (jobs.get(id) === job) port.postMessage({ id, state, ...fields });
        }
        job.finish = (state, fields) => {
            if (jobs.get(id) !== job) return;
            notify(state, fields);
            close(id);
        };
        job.fail = () => job.finish('error', { error:'Connection failed' });
        job.timer = setTimeout(() => job.finish('error', { error:'Timeout' }), m.timeout);
        if (m.method !== 'WS') {
            http(job, m).catch(job.fail);
            return;
        }
        try {
            const ws = job.socket = new WebSocket(m.url);
            ws.onopen = () => { clearTimeout(job.timer); notify('open'); };
            ws.onerror = job.fail;
            ws.onclose = e => e.wasClean ? job.finish('closed') : job.fail();
            ws.onmessage = ({ data }) => {
                if (typeof data !== 'string' || data.length > 65536 || job.unread.length >= 64 ||
                    job.bytes + data.length > max) {
                    job.finish('error', { error:'Unsupported message or queue full' });
                    return;
                }
                job.unread.push(data.length);
                job.bytes += data.length;
                notify('message', { text:data });
            };
        } catch { job.fail(); }
    }

    function handle({ data:m }) {
        if (m.op === 'start') return start(m);
        if (m.op === 'close') return close(m.id);
        const job = jobs.get(m.id);
        if (!job?.socket) return;
        if (m.op === 'read') job.bytes -= job.unread.shift() || 0;
        if (m.op === 'send') {
            const ws = job.socket;
            if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > max) return job.fail();
            try {
                ws.send(m.text);
                port.postMessage({ id:m.id, state:'sent' });
            } catch { job.fail(); }
        }
    }

    window.addEventListener('message', e => {
        const origin = document.documentElement.dataset.wbParent;
        if (port || window === window.parent || e.source !== window.parent || (origin && e.origin !== origin) ||
            e.data !== 'wb:transport' || e.ports.length !== 1) return;
        port = e.ports[0];
        port.onmessage = handle;
        port.postMessage({ ready:true });
    });
    window.addEventListener('pagehide', () => {
        for (const id of jobs.keys()) close(id);
        port?.close();
    });
})();
