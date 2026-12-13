// The opaque player has no credentials, filesystem handles or network access.
(function () {
    'use strict';
    const R = globalThis.WasBasRuntime;
    R.modules.host = function (host, opts) {
        const info = opts.hostInfo || { mode: 'offline' };
        const jobs = new Map();
        const str = text => host.writeStr(text || '');
        const can = name => info.capabilities?.includes(name) ? -1 : 0;
        let next = 0;
        function close(id) {
            const job = jobs.get(id);
            jobs.delete(id);
            if (job?.state === 'pending') opts.hostRequest({ id, op: 'cancel' });
        }
        function start(op, capability, args) {
            if (jobs.size >= 32 || next >= 2147483647) return 0;
            const id = ++next;
            const error = !can(capability) || !opts.hostRequest ? 'unavailable'
                : args.some(a => a.length > 1500000) ? 'too_large' : '';
            jobs.set(id, { state: error ? 'error' : 'pending', error });
            if (!error) opts.hostRequest({ id, op, args });
            return id;
        }
        host.serviceReply = result => {
            const job = jobs.get(result.id);
            if (job?.state !== 'pending') return;
            job.state = result.error ? 'error' : 'done';
            job.error = result.error || '';
            job.value = result.value || '';
        };
        host.imports.wb_host = {};
        const def = (name, sig, fn) => R.defineImport(host, 'wb_host', name, sig, fn);
        def('host_can', 's', can);
        def('host_mode', '', () => str(info.mode));
        def('host_version', '', () => str('1'));
        def('host_state', 'i', id => str(jobs.get(id)?.state || 'closed'));
        def('host_result', 'i', id => str(jobs.get(id)?.value));
        def('host_error', 'i', id => str(id === 0 ? 'limit' : jobs.get(id)?.error));
        def('host_close', 'i', close);
        def('agent_ask', 's', (...args) => start('agent_ask', 'agent', args));
        def('decide', 's', (...args) => start('decide', 'decisions', args));
        def('file_read', 's', (...args) => start('file_read', 'files.read', args));
        def('file_write', 'ss', (...args) => start('file_write', 'files.write', args));
        def('file_append', 'ss', (...args) => start('file_append', 'files.write', args));
        def('file_exists', 's', (...args) => start('file_exists', 'files.read', args));
        def('file_list', 's', (...args) => start('file_list', 'files.read', args));
        def('file_delete', 's', (...args) => start('file_delete', 'files.delete', args));
        def('folder_create', 's', (...args) => start('folder_create', 'files.write', args));
        def('file_read_bytes', 's', (...args) => start('file_read_bytes', 'files.read', args));
        def('file_write_bytes', 'ss', (...args) => start('file_write_bytes', 'files.write', args));
        def('db_open', 's', (...args) => start('db_open', 'database.open', args));
        def('db_close', 's', (...args) => start('db_close', 'database.open', args));
        def('db_create_table', 'sss', (...args) => start('db_create_table', 'database.create', args));
        def('db_insert', 'sss', (...args) => start('db_insert', 'database.insert', args));
        def('db_select', 'sss', (...args) => start('db_select', 'database.read', args));
        def('db_update', 'ssss', (...args) => start('db_update', 'database.update', args));
        def('db_delete', 'sss', (...args) => start('db_delete', 'database.delete', args));
        def('db_query', 'sss', (...args) => start('db_query', 'database.named_queries', args));
        def('docx_create', 'ss', (...args) => start('docx_create', 'docx', args));
        def('xlsx_create', 'ss', (...args) => start('xlsx_create', 'xlsx', args));
        def('pdf_create', 'ss', (...args) => start('pdf_create', 'pdf', args));
        def('server_call', 'ss', (...args) => start('server_call', 'server', args));
        def('server_user', '', () => str(info.user));
        def('server_role', '', () => str(info.role));
        def('service_request', 'ss', (...args) => start('service_request', 'network.https', args));
        def('service_socket_open', 's', (...args) => start('service_socket_open', 'network.wss', args));
        def('service_socket_send', 'ss', (...args) => start('service_socket_send', 'network.wss', args));
        def('service_socket_receive', 's', (...args) => start('service_socket_receive', 'network.wss', args));
        def('service_socket_close', 's', (...args) => start('service_socket_close', 'network.wss', args));
        def('channel_open', 's', (...args) => start('channel_open', 'channels', args));
        def('channel_send', 'ss', (...args) => start('channel_send', 'channels', args));
        def('channel_receive', 's', (...args) => start('channel_receive', 'channels', args));
        def('channel_broadcast', 'ss', (...args) => start('channel_broadcast', 'channels.broadcast', args));
        def('channel_close', 's', (...args) => start('channel_close', 'channels', args));
    };
})();
