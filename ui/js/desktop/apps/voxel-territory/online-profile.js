// The per-origin, non-extractable signing key never leaves IndexedDB.
// Credentials for one pinned server cannot be sent to a different host.
export const ruleVersion = typeof VT_RULE_VERSION === 'undefined' ? 'dev' : VT_RULE_VERSION;

async function request(server, path, body) {
    const response = await fetch(server + '/v1/' + path, {
        credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(7000),
        ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw Error(data?.code || 'offline');
    return data;
}

export async function serverInfo(server) {
    const info = await request(server, 'info');
    if (info.version !== ruleVersion) throw Error('version');
    return info;
}

async function keys(id, record, remove) {
    let db;
    try {
        db = await new Promise((resolve, reject) => {
            const open = indexedDB.open('voxel-territory-identity', 1);
            open.onupgradeneeded = () => open.result.createObjectStore('players');
            open.onerror = open.onblocked = reject;
            open.onsuccess = () => resolve(open.result);
        });
        return await new Promise((resolve, reject) => {
            const tx = db.transaction('players', record ? 'readwrite' : 'readonly');
            const players = tx.objectStore('players');
            const req = record ? players.put(record, id) : players.get(id);
            if (remove) players.delete(remove);
            tx.onabort = tx.onerror = reject;
            tx.oncomplete = () => resolve(req.result);
        });
    } catch { throw Error('key'); }
    finally { db?.close(); }
}

function encode(raw) {
    return btoa(String.fromCharCode(...new Uint8Array(raw))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export async function knownName(server) {
    const current = await keys(server);
    return current?.name || '';
}

export async function identify(server, op = 'login', name, recovery) {
    if (!globalThis.crypto?.subtle) throw Error('key');
    if (op === 'login') return prove(server, op, await keys(server));
    name = name.trim();
    const pending = server + '/pending/' + op + '/' + name;
    let identity = await keys(pending), data;
    if (identity) {
        // The server may have committed the previous request just before the connection failed.
        try { data = await prove(server, 'resume', identity); }
        catch (e) { if (e.message !== 'invalid') throw e; }
    } else {
        const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
        const key = encode(await crypto.subtle.exportKey('raw', pair.publicKey));
        await keys(pending, { privateKey: pair.privateKey, key, name });
        identity = await keys(pending);
    }
    data ??= await prove(server, op, identity, recovery);
    await keys(server, { ...identity, name: data.profile.name }, pending);
    return data;
}

async function prove(server, op, identity, recovery) {
    if (!identity || identity.privateKey.extractable) throw Error('key');
    const { nonce } = await request(server, 'challenge', {});
    const proof = ['VT1', op, nonce, identity.name, identity.key].join('\n');
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, identity.privateKey,
        new TextEncoder().encode(proof));
    return request(server, 'proof', {
        op, nonce, name: identity.name, key: identity.key, signature: encode(signature), recovery,
    });
}
