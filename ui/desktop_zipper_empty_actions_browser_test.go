package ui

import "testing"

func TestDesktopZipperExtractWithoutArchiveBrowser(t *testing.T) {
	page := desktopAuditBrowser(t)
	page.MustEval(`()=>auditTest.openApp('zipper')`)
	page.MustWait(`()=>!!window.ZipperApp?.render`)

	result, err := page.Eval(`async () => {
        const pause = () => new Promise(resolve => setTimeout(resolve, 5));
        const waitFor = async predicate => {
            for (let attempt = 0; attempt < 40; attempt++) {
                if (predicate()) return;
                await pause();
            }
            throw new Error('timed out waiting for zipper action');
        };
        const mount = (picker, apiOverride, initialPath, saveFileDialog) => {
            const host = document.createElement('div');
            document.body.append(host);
            const calls = [];
            const pickerCalls = [];
            const notices = [];
            const id = 'zipper-audit-' + Math.random();
            window.ZipperApp.render(host, id, {
                path: initialPath || '',
                t: key => key === 'zipper.items' ? '{{count}} items' : key,
                esc: value => String(value == null ? '' : value),
                iconMarkup: () => '',
                notify: value => notices.push(value),
                saveFileDialog,
                openFileDialog: async options => {
                    pickerCalls.push(options);
                    return picker(options);
                },
                api: async (url, options = {}) => {
                    calls.push({url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null});
                    if (apiOverride) return apiOverride(url, options);
                    return url.startsWith('/api/desktop/archive/list') ? {entries: [], format: 'zip'} : {};
                }
            });
            return {id, host, calls, pickerCalls, notices};
        };

        const empty = mount(() => ({canceled: true}));
        const checkEmpty = fixture => {
            if (fixture.host.textContent.split('zipper.no_archive').length !== 2 ||
                !fixture.host.querySelector('.zipper-empty')?.textContent.includes('zipper.no_archive') ||
                fixture.host.querySelector('.zipper-path').textContent || fixture.host.querySelector('[data-status]').textContent) {
                throw new Error('Zipper must explain the empty state once next to its open action');
            }
        };
        checkEmpty(empty);
        const emptyButton = empty.host.querySelector('[data-action="open-empty"]');
        if (!emptyButton || emptyButton.textContent.trim() !== 'zipper.open') throw new Error('empty archive area has no open action');
        emptyButton.click();
        await waitFor(() => empty.pickerCalls.length === 1);
        empty.host.querySelector('[data-sort="size"]').click();
        checkEmpty(empty);

        const status = fixture => fixture.host.querySelector('[data-status]').textContent.split('·')[0].trim();
        const blank = mount(null, () => ({entries: []}), 'Documents/blank.zip');
        const single = mount(null, () => ({entries: [{name: 'Only/', is_dir: true}]}), 'Documents/single.zip');
        await waitFor(() => single.host.querySelector('tr[data-idx]'));
        if (status(blank) !== '0 items' || status(single) !== 'desktop.fm.items_one') {
            throw new Error('Zipper must distinguish an empty archive from a single empty folder');
        }

        const folders = mount(null, () => ({format: 'zip', entries: [
            {name: 'Empty/', is_dir: true}, {name: 'Native', is_dir: true}, {name: 'Other/file.txt'}
        ]}), 'Documents/folders.zip');
        const rows = () => [...folders.host.querySelectorAll('tr[data-idx]')];
        await waitFor(() => rows().length === 3);
        if (status(folders) !== '4 items') throw new Error('archive total must include explicit and implicit folders');
        for (const index of [0, 1]) {
            rows()[index].dispatchEvent(new MouseEvent('dblclick'));
            if (rows().length || folders.host.querySelector('.zipper-empty')?.textContent !== 'desktop.fm.empty_folder') {
                throw new Error('an empty folder must not list itself or describe the entire archive as empty');
            }
            folders.host.querySelector('.zipper-crumb[data-dir=""]').click();
        }
        rows()[2].dispatchEvent(new MouseEvent('dblclick'));
        if (rows().length !== 1 || !rows()[0].textContent.includes('file.txt')) {
            throw new Error('an implicit folder must list only its direct children');
        }

        const updated = [];
        const original = window.FileManager;
        window.FileManager = {refreshLocalDirectory: async dest => { updated.push(dest); throw new Error('listing unavailable'); }};
        const here = mount(() => ({path: 'Documents/demo.zip'}));
        here.host.querySelector('[data-action="extract-here"]').click();
        await waitFor(() => here.calls.some(call => call.method === 'POST'));
        const herePost = here.calls.find(call => call.method === 'POST');
        if (here.host.querySelector('.zipper-path').textContent !== 'Documents/demo.zip' ||
            !here.host.querySelector('.zipper-empty')?.textContent.includes('zipper.empty_archive') ||
            here.host.querySelector('[data-status]').textContent !== 'zipper.extracted') {
            throw new Error('a loaded empty archive must show its path and extraction result');
        }
        if (herePost.url !== '/api/desktop/extract' || herePost.body.path !== 'Documents/demo.zip' || herePost.body.dest !== 'Documents') {
            throw new Error('extract here did not continue with the selected archive parent');
        }

        const to = mount(options => options.mode === 'select-folder'
            ? {path: 'Documents/extracted'}
            : {path: 'Documents/other.zip'});
        to.host.querySelector('[data-action="extract-to"]').click();
        await waitFor(() => to.calls.some(call => call.method === 'POST'));
        const toPost = to.calls.find(call => call.method === 'POST');
        if (toPost.body.path !== 'Documents/other.zip' || toPost.body.dest !== 'Documents/extracted') {
            throw new Error('extract to did not continue with the selected archive and destination');
        }
        const saved = [];
        window.FileManager = {refreshLocalFileMetadata: async path => saved.push(path)};
        let saveOptions;
        const pack = mount(() => ({paths: ['Documents/input.txt']}), async url => url === '/api/desktop/archive'
            ? {path: 'Documents/data (1).zip'} : {entries: [], format: 'zip'}, '', options => {
                saveOptions = options;
                return {path: 'Documents/data.zip', overwrite: true};
            });
        pack.host.querySelector('[data-action="new-archive"]').click();
        await waitFor(() => pack.calls.some(call => call.url.startsWith('/api/desktop/archive/list')));
        if (saveOptions.confirmOverwrite !== false || saved.join('|') !== 'Documents/data (1).zip' || pack.host.querySelector('.zipper-path').textContent !== saved[0]) {
            throw new Error('conflict handling must open and refresh only the saved copy, with one overwrite decision');
        }
        window.FileManager = original;
        if (updated.join('|') !== 'Documents|Documents/extracted' || to.host.querySelector('[data-status]').textContent !== 'zipper.extracted') {
            throw new Error('successful extraction must refresh its directory even if a listing is unavailable');
        }
        if (!to.pickerCalls.some(options => options.mode === 'select-folder')) throw new Error('extract to skipped destination selection');

        let resolvePendingList;
        const pending = mount(() => ({canceled: true}), url => url.startsWith('/api/desktop/archive/list')
            ? new Promise(resolve => { resolvePendingList = resolve; })
            : {}, 'Documents/pending.zip');
        pending.host.querySelector('[data-action="extract-here"]').click();
        await waitFor(() => typeof resolvePendingList === 'function');
        await pause();
        if (pending.calls.some(call => call.method === 'POST')) throw new Error('extraction began before the open archive finished loading');
        resolvePendingList({entries: [], format: 'zip'});
        await waitFor(() => pending.calls.some(call => call.method === 'POST'));

        const canceled = mount(() => ({canceled: true}));
        canceled.host.querySelector('[data-action="extract-here"]').click();
        await waitFor(() => canceled.pickerCalls.length === 1);
        await pause();
        if (canceled.calls.some(call => call.method === 'POST')) throw new Error('cancelled archive selection extracted files');

        const failed = mount(() => { throw new Error('dialog unavailable'); });
        failed.host.querySelector('[data-action="extract-to"]').click();
        await waitFor(() => failed.pickerCalls.length === 1);
        await pause();
        checkEmpty(failed);
        if (failed.calls.some(call => call.method === 'POST') || failed.notices.length !== 1) {
            throw new Error('failed archive selection was not reported safely');
        }

        const broken = mount(() => ({path: 'Documents/broken.zip'}), async url => {
            if (url.startsWith('/api/desktop/archive/list')) throw new Error('archive list unavailable');
            return {};
        });
        broken.host.querySelector('[data-action="extract-here"]').click();
        await waitFor(() => broken.notices.length === 1);
        if (broken.calls.some(call => call.method === 'POST')) throw new Error('failed archive load still started extraction');

        let resolveSlowList;
        let pickerIndex = 0;
        const switching = mount(() => ({path: pickerIndex++ === 0 ? 'Documents/slow.zip' : 'Documents/current.zip'}), async url => {
            if (url.includes(encodeURIComponent('slow.zip'))) return new Promise(resolve => { resolveSlowList = resolve; });
            if (url.includes(encodeURIComponent('current.zip'))) return {entries: [{name: 'current.txt'}], format: 'CURRENT'};
            return {};
        });
        switching.host.querySelector('[data-action="extract-here"]').click();
        await waitFor(() => typeof resolveSlowList === 'function');
        switching.host.querySelector('[data-action="open"]').click();
        await waitFor(() => switching.host.querySelector('[data-status]').textContent.includes('CURRENT'));
        resolveSlowList({entries: [{name: 'stale.txt'}], format: 'STALE'});
        await pause();
        if (switching.calls.some(call => call.method === 'POST') || !switching.host.querySelector('[data-tbody]').textContent.includes('current.txt') || switching.host.querySelector('[data-status]').textContent.includes('STALE')) {
            throw new Error('stale archive listing replaced the current selection or started extraction');
        }

        for (const fixture of [empty, blank, single, folders, pack, here, to, pending, canceled, failed, broken, switching]) {
            window.ZipperApp.dispose(fixture.id);
            fixture.host.remove();
        }
        return {empty: true, here: herePost.body, to: toPost.body, loadBeforeExtract: true, cancelSafe: true, failureSafe: true, staleSafe: true};
    }`)
	if err != nil {
		t.Fatal(err)
	}
	if result.Value.Get("cancelSafe").Bool() != true {
		t.Fatal("zipper did not preserve the canceled selection")
	}
}
