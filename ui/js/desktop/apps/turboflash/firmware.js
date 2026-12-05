(function () {
    'use strict';

    const TF = globalThis.AuraTurboFlash ||= {};
    const maxFiles = 16;
    const maxFileBytes = 32 * 1024 * 1024;
    const maxImageBytes = 16 * 1024 * 1024;

    class FlashError extends Error {
        constructor(code, detail = '') {
            super(detail || code);
            this.code = code;
        }
    }

    function mergeSegments(input) {
        const sorted = [...input].sort((a, b) => a.address - b.address);
        const groups = [];
        let total = 0;
        for (const { address, bytes } of sorted) {
            const end = address + bytes.length;
            total += bytes.length;
            if (!Number.isSafeInteger(address) || address < 0 || !bytes.length || end > 0x100000000 || total > maxImageBytes) {
                throw new FlashError('range');
            }
            const group = groups.at(-1);
            if (group && address < group.end) throw new FlashError('overlap');
            if (group && address === group.end) {
                group.parts.push(bytes);
                group.end = end;
            } else {
                groups.push({ address, end, parts: [bytes] });
            }
        }
        if (!groups.length) throw new FlashError('empty');
        return groups.map(({ address, end, parts }) => {
            if (parts.length === 1) return { address, bytes: parts[0] };
            const bytes = new Uint8Array(end - address);
            let offset = 0;
            for (const part of parts) {
                bytes.set(part, offset);
                offset += part.length;
            }
            return { address, bytes };
        });
    }

    function parseHEX(text) {
        const records = [];
        let base = 0;
        let eof = false;
        for (const raw of text.split(/\r?\n/)) {
            const line = raw.trim();
            if (!line) continue;
            if (eof || line.length < 11 || line.length > 521 || line.length % 2 !== 1 || !/^:[a-f0-9]+$/i.test(line)) {
                throw new FlashError('hex');
            }
            const record = Uint8Array.from(line.slice(1).match(/../g), value => Number.parseInt(value, 16));
            const [size, high, low, type] = record;
            const address = high * 256 + low;
            if (size !== record.length - 5 || (record.reduce((sum, byte) => sum + byte, 0) & 255) !== 0) {
                throw new FlashError('hex');
            }
            if (type === 0) {
                if (!size || address + size > 65536) throw new FlashError('hex');
                records.push({ address: base + address, bytes: record.subarray(4, -1) });
                continue;
            }
            if (address !== 0) throw new FlashError('hex');
            switch (type) {
                case 1:
                    if (size !== 0) throw new FlashError('hex');
                    eof = true;
                    break;
                case 2:
                case 4:
                    if (size !== 2) throw new FlashError('hex');
                    base = (record[4] * 256 + record[5]) * (type === 2 ? 16 : 65536);
                    break;
                case 3:
                case 5:
                    if (size !== 4) throw new FlashError('hex');
                    break;
                default:
                    throw new FlashError('hex');
            }
        }
        if (!eof || !records.length) throw new FlashError('hex');
        return mergeSegments(records);
    }

    function fileKind(file) {
        return file.name.toLowerCase().endsWith('.hex') ? 'hex'
            : file.name.toLowerCase().endsWith('.bin') ? 'bin' : '';
    }

    function validateFiles(profile, files) {
        if (!files.length) throw new FlashError('empty');
        if (files.length > (profile.driver === 'esp' ? maxFiles : 1)) throw new FlashError('count');
        if (files.some(file => !profile.formats.includes(fileKind(file)))) throw new FlashError('format');
        if (files.some(file => !file.size) || files.reduce((total, file) => total + file.size, 0) > maxFileBytes) {
            throw new FlashError('size');
        }
    }

    function parseAddress(value) {
        if (!/^(?:0x[a-f0-9]{1,8}|\d{1,10})$/i.test(value)) throw new FlashError('address');
        const address = Number(value);
        if (address > 0xffffffff) throw new FlashError('address');
        return address;
    }

    async function readFirmware(profile, files, addresses) {
        validateFiles(profile, files);
        const segments = [];
        for (const [index, file] of files.entries()) {
            if (fileKind(file) === 'hex') {
                for (const segment of parseHEX(await file.text())) segments.push(segment);
            } else {
                const address = parseAddress(addresses[index] || '');
                const bytes = new Uint8Array(await file.arrayBuffer());
                if (profile.driver === 'esp' && address % profile.page !== 0) throw new FlashError('alignment');
                segments.push({ address, bytes });
            }
        }
        return planFirmware(profile, segments);
    }

    function pageAt(profile, address) {
        if (!profile.sectors) {
            return { address: profile.start + Math.floor((address - profile.start) / profile.page) * profile.page, size: profile.page };
        }
        let start = profile.start;
        for (const size of profile.sectors) {
            if (address < start + size) return { address: start, size };
            start += size;
        }
        throw new FlashError('range');
    }

    function planFirmware(profile, input) {
        const segments = mergeSegments(input);
        const pages = new Map();
        const end = profile.start + profile.size;
        for (const segment of segments) {
            const limit = segment.address + segment.bytes.length;
            if (segment.address < profile.start || limit > end) throw new FlashError('range');
            for (let cursor = segment.address; cursor < limit;) {
                const page = pageAt(profile, cursor);
                if (page.address + page.size > end) throw new FlashError('range');
                if (!pages.has(page.address)) pages.set(page.address, { ...page, parts: [], covered: 0 });
                const item = pages.get(page.address);
                const take = Math.min(limit - cursor, item.address + item.size - cursor);
                item.parts.push({ offset: cursor - item.address, bytes: segment.bytes.subarray(cursor - segment.address, cursor - segment.address + take) });
                item.covered += take;
                cursor += take;
            }
        }
        return { segments, pages: [...pages.values()] };
    }

    async function preparePages(plan, read, erased, beforePage) {
        const prepared = [];
        for (const page of plan.pages) {
            beforePage();
            let bytes;
            if (erased || page.covered === page.size) {
                bytes = new Uint8Array(page.size).fill(255);
            } else {
                const current = await read(page.address, page.size);
                if (current.length !== page.size) throw new FlashError('read');
                bytes = current.slice();
            }
            for (const part of page.parts) bytes.set(part.bytes, part.offset);
            prepared.push({ address: page.address, bytes });
        }
        return prepared;
    }

    function affectedRanges(profile, plan) {
        if (profile.eraseChip) return [{ start: profile.start, end: profile.start + profile.size }];
        const ranges = [];
        for (const page of plan.pages) {
            const previous = ranges.at(-1);
            const end = page.address + page.size;
            if (previous?.end === page.address) previous.end = end;
            else ranges.push({ start: page.address, end });
        }
        return ranges;
    }

    function sameBytes(left, right) {
        return left.length === right.length && left.every((value, i) => value === right[i]);
    }

    Object.assign(TF, {
        FlashError, validateFiles, fileKind, parseHEX, parseAddress, planFirmware, readFirmware,
        preparePages, mergeSegments, affectedRanges, sameBytes
    });
})();
