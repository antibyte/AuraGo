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
        const mount = picker => {
            const host = document.createElement('div');
            document.body.append(host);
            const calls = [];
            const pickerCalls = [];
            const notices = [];
            window.ZipperApp.render(host, 'zipper-audit-' + Math.random(), {
                t: key => key,
                esc: value => String(value == null ? '' : value),
                iconMarkup: () => '',
                notify: value => notices.push(value),
                openFileDialog: async options => {
                    pickerCalls.push(options);
                    return picker(options);
                },
                api: async (url, options = {}) => {
                    calls.push({url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null});
                    return url.startsWith('/api/desktop/archive/list') ? {entries: [], format: 'zip'} : {};
                }
            });
            return {host, calls, pickerCalls, notices};
        };

        const empty = mount(() => ({canceled: true}));
        const emptyButton = empty.host.querySelector('[data-action="open-empty"]');
        if (!emptyButton || emptyButton.textContent.trim() !== 'zipper.open') throw new Error('empty archive area has no open action');
        emptyButton.click();
        await waitFor(() => empty.pickerCalls.length === 1);

        const here = mount(() => ({path: 'Documents/demo.zip'}));
        here.host.querySelector('[data-action="extract-here"]').click();
        await waitFor(() => here.calls.some(call => call.method === 'POST'));
        const herePost = here.calls.find(call => call.method === 'POST');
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
        if (!to.pickerCalls.some(options => options.mode === 'select-folder')) throw new Error('extract to skipped destination selection');

        const canceled = mount(() => ({canceled: true}));
        canceled.host.querySelector('[data-action="extract-here"]').click();
        await waitFor(() => canceled.pickerCalls.length === 1);
        await pause();
        if (canceled.calls.some(call => call.method === 'POST')) throw new Error('cancelled archive selection extracted files');

        const failed = mount(() => { throw new Error('dialog unavailable'); });
        failed.host.querySelector('[data-action="extract-to"]').click();
        await waitFor(() => failed.pickerCalls.length === 1);
        await pause();
        if (failed.calls.some(call => call.method === 'POST') || failed.notices.length !== 1) {
            throw new Error('failed archive selection was not reported safely');
        }

        return {empty: true, here: herePost.body, to: toPost.body, cancelSafe: true, failureSafe: true};
    }`)
	if err != nil {
		t.Fatal(err)
	}
	if result.Value.Get("cancelSafe").Bool() != true {
		t.Fatal("zipper did not preserve the canceled selection")
	}
}
