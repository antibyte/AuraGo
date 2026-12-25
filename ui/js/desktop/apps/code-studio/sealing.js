    // The key for what this browser keeps, see seal-model.js. The server hands it out to who is signed in; the page asks for it
    // once and has it in memory only. Without it nothing is stored that somebody typed or that names a file: it waits in the
    // page and is written as soon as the key is there.
    //
    //   sealTrouble()                 '' with the key, 'waiting' while it may still come, and why there is none: 'insecure',
    //                                 'no-vault', or 'readonly' for a login that may only read
    //   sealAsked()                   asks for it, and resolves when it is known for the first time whether there is one
    //   onSealKey(fn)                 fn() as soon as the key is there, at once when it is
    //   onSealTrouble(fn)             fn() each time when there is another reason why there is none
    //   sealText(about, text) / unsealText(about, sealed)     for the database
    //   sealNow(about, text)          a note without waiting, for localStorage; '' when that is not possible at the moment
    //   unsealNote(about, value)
    //   sealName(about)               the name of a record

    const SEAL = window.CodeStudioSealModel;
    const SEAL_WAITS_MS = [1000, 3000, 10000, 30000, 60000];
    const PAD_LEAST = 128 * 1024;
    const PAD_MOST = 3 * 1024 * 1024;

    const sealing = { key: null, trouble: 'waiting', asking: null, asked: null, tries: 0, timer: 0, waiting: [], troubled: [], names: new Map(), pad: null, padding: null };

    function sealTrouble() { return sealing.key ? '' : sealing.trouble; }

    function sealAsked() {
        sealing.asked = sealing.asked || askForSealKey().then(key => key || (sealing.trouble === 'waiting' ? new Promise(resolve => setTimeout(resolve, SEAL_WAITS_MS[0])).then(askForSealKey) : null));
        return sealing.asked;
    }

    function onSealKey(fn) {
        if (sealing.key) fn();
        else sealing.waiting.push(fn);
    }

    function onSealTrouble(fn) { sealing.troubled.push(fn); }

    // Over plain HTTP a browser has no WebCrypto, except for this computer itself.
    function askForSealKey() {
        if (sealing.key || sealing.asking) return sealing.asking || Promise.resolve(sealing.key);
        clearTimeout(sealing.timer);
        if (!window.crypto || !window.crypto.subtle) {
            setSealTrouble('insecure');
            return Promise.resolve(null);
        }
        sealing.asking = sendRequest('/api/code-studio/drafts/key', {}, 'local').then(answer => SEAL.importKey(window.crypto, answer)).then(key => {
            sealing.key = key;
            sealing.asking = null;
            keepPad();
            sealing.waiting.splice(0).forEach(fn => {
                try { fn(); } catch (err) { reportExtensionError('the key for drafts', err); }
            });
            emitToAll('drafts', {});
            return key;
        }, err => {
            sealing.asking = null;
            setSealTrouble(err.code === 'drafts_key_unavailable' || err.status === 404 ? 'no-vault' : err.status === 403 ? 'readonly' : 'waiting');
            sealing.timer = setTimeout(askForSealKey, SEAL_WAITS_MS[Math.min(sealing.tries, SEAL_WAITS_MS.length - 1)]);
            sealing.tries += 1;
            return null;
        });
        return sealing.asking;
    }

    function setSealTrouble(trouble) {
        if (sealing.trouble === trouble) return;
        sealing.trouble = trouble;
        sealing.troubled.forEach(fn => fn());
        emitToAll('drafts', {});
    }

    // Somebody has signed in again in another tab of the browser and comes back, or the desktop may be changed again.
    function askAgainForSealKey() { if (sealing.asked && !sealing.key && sealing.trouble !== 'insecure') askForSealKey(); }

    window.addEventListener('focus', askAgainForSealKey);
    document.addEventListener('aurago:desktop-policy', askAgainForSealKey);

    /* ---- Locking and opening ---- */

    function sealText(about, text) { return SEAL.seal(window.crypto, sealing.key, about, text); }

    function unsealText(about, sealed) { return SEAL.open(window.crypto, sealing.key, about, sealed); }

    function unsealNote(about, value) { return SEAL.openNote(window.crypto, sealing.key, about, value); }

    async function sealName(about) {
        const { names } = sealing;
        const place = JSON.stringify(about);
        if (!names.has(place)) names.set(place, await SEAL.nameOf(window.crypto, sealing.key, about));
        return names.get(place);
    }

    /* ---- Without waiting ---- */

    // room: so many bytes may be needed at once. A new pad is made while the old one still has some.
    function keepPad(room = PAD_LEAST) {
        const { key, pad } = sealing;
        const wanted = Math.min(PAD_MOST, Math.max(PAD_LEAST, room));
        if (!key || (pad && pad.stream.length - pad.at >= wanted)) return Promise.resolve();
        sealing.padding = sealing.padding || SEAL.makePad(window.crypto, key, Math.min(PAD_MOST, 2 * wanted)).then(fresh => { sealing.pad = fresh; }, () => {}).then(() => { sealing.padding = null; });
        return sealing.padding;
    }

    function sealNow(about, text) {
        const note = sealing.pad ? SEAL.note(sealing.pad, about, text, Date.now()) : '';
        keepPad(note ? PAD_LEAST : 3 * text.length + 64);
        return note;
    }
