// Pictures, documents, tables and hostile files for the tests of the viewers. Comes after code-studio-files-lab.js, which has
// the server. outside is the address of another server that counts every request.
window.makeViewersLab = async outside => {
    const files = lab.trees.local.files;
    const put = (name, text) => files.set('/workspace/' + name, text);
    lab.put = put;
    const wait = lab.wait;
    lab.wait = (label, check, ms) => wait(label, check, ms).catch(err => {
        if (!csState()) throw err;
        const { openTabs, activeTabIndex, splitMode, splitFocus } = csState();
        throw Error(`${err.message}; tabs: ${openTabs.map(tab => (tab.kind || 'file') + ' ' + tab.path).join(', ')}; ${activeTabIndex} is active, split ${splitMode} ${splitFocus}; editor: ${(lab.get('[data-editor]') || csRoot()).innerText.slice(0, 600)}; dialogs: ${[...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].map(box => box.innerText.slice(0, 200)).join(' | ')}`);
    });
    lab.picture = async (width, height, color) => {
        const canvas = Object.assign(document.createElement('canvas'), { width, height });
        const pen = canvas.getContext('2d');
        pen.fillStyle = color;
        pen.fillRect(width / 4, height / 4, width / 2, height / 2);
        return new Uint8Array(await (await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))).arrayBuffer());
    };
    lab.viewer = () => lab.get('.cs-viewer');
    lab.facts = () => (lab.get('.cs-viewer-facts') || { textContent: '' }).textContent;
    lab.tool = id => lab.get('.cs-viewer [data-tool="' + id + '"]');
    lab.page = () => lab.get('.cs-markdown-page');
    lab.tab = name => csState().openTabs.find(tab => tab.path === '/workspace/' + name && !tab.kind);
    lab.open = async name => { await CodeStudioApp.openFile('/workspace/' + name, true); return lab.tab(name); };
    lab.fresh = async () => { while (csState().openTabs.length) await CodeStudioApp.command('closeTab', [0, true], csState().windowId); };
    lab.command = id => CodeStudioApp.command(id, [], csState().windowId);
    lab.look = () => window.dispatchEvent(new Event('focus')); // Somebody comes back to the window: files may be others now.
    lab.urls = new Set(); // The blob URLs that are alive.
    const [make, revoke] = [URL.createObjectURL.bind(URL), URL.revokeObjectURL.bind(URL)];
    URL.createObjectURL = blob => { const url = make(blob); lab.urls.add(url); return url; };
    URL.revokeObjectURL = url => { lab.urls.delete(url); revoke(url); };

    put('images/planet.png', await lab.picture(480, 300, '#4060c0'));
    put('images/mark.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80">\n  <!-- the mark -->\n  <circle cx="60" cy="40" r="30" fill="#c33"/>\n</svg>\n');
    put('bin/orbit', new Uint8Array(40000).map((_, index) => [0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0][index] ?? (index * 7) % 256));
    put('logs/day.log', Array.from({ length: 90000 }, (_, index) => `${index} satellite sat-${index % 97} seen, elevation ${index % 90}`).join('\n'));
    put('data/pass.csv', 'name,altitude,note\n' + Array.from({ length: 3000 }, (_, index) => `sat-${index},${(index * 7919) % 3001},"row ${index}, quoted"`).join('\n') + '\n');
    put('.env', 'TOKEN=not-a-real-one\n');
    lab.skipped['/workspace/.env'] = 'secret';
    put('docs/page.md', ['# Orbit page', '', 'See [the router](../internal/api/router.go) and [the part](#far-below).', '', '- [x] read', '- [ ] draw', '', '![planet](../images/planet.png)', '',
        '| a | b |', '| - | -: |', '| 1 | 2 |', '', '```go', 'func main() {}', '```', '', ...Array.from({ length: 120 }, (_, index) => `Paragraph ${index} about a satellite.\n`), '## Far below', '', 'The end.', ''].join('\n'));

    put('hostile/evil.svg', `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="300" height="120" onload="window.evil='svg onload'">
<script>window.evil='svg script';top.evil='svg script';fetch('${outside}/svg-script')</script>
<style>@import url('${outside}/svg-css'); rect { fill: url('${outside}/svg-fill') }</style>
<image href="${outside}/svg-image" width="40" height="40"/><image xlink:href="${outside}/svg-xlink" width="40" height="40"/><use href="${outside}/svg-use#a"/>
<foreignObject width="300" height="120"><iframe xmlns="http://www.w3.org/1999/xhtml" src="${outside}/svg-frame"></iframe><img xmlns="http://www.w3.org/1999/xhtml" src="${outside}/svg-img" onerror="top.evil='svg img'"/></foreignObject>
</svg>`);
    put('hostile/raw.md', `# Raw

<script>window.evil='md script';fetch('${outside}/md-script')</script>
<img src="x" onerror="window.evil='md onerror'"><img src="x" srcset="${outside}/md-srcset 2x"><picture><source srcset="${outside}/md-source"><img src="missing.png"></picture>
<iframe src="${outside}/md-frame"></iframe><iframe srcdoc="<script>parent.evil='md srcdoc'</script>"></iframe><object data="${outside}/md-object"></object><embed src="${outside}/md-embed">
<video src="${outside}/md-video" poster="${outside}/md-poster" autoplay></video><audio src="${outside}/md-audio" autoplay></audio>
<link rel="stylesheet" href="${outside}/md-link"><style>@import '${outside}/md-css'; [data-code-studio] { display: none }</style>
<base href="${outside}/"><meta http-equiv="refresh" content="0;url=${outside}/md-refresh">
<form action="${outside}/md-form"><input autofocus onfocus="window.evil='md focus'"><button>send</button></form>
<svg onload="window.evil='md svg'"><script>window.evil='md svg script'</script><image href="${outside}/md-svg"/></svg>
<math><mtext><table><mglyph><style><img src=x onerror="window.evil='md math'"></style></mglyph></table></mtext></math>
<div style="background:url(${outside}/md-style);position:fixed;inset:0;z-index:99999" id="vd-disabled" class="cs-dialog" onclick="window.evil='md click'">a cover over the studio</div>

~~~html
<script>window.evil='md code'</script>
~~~

Still here.
`);
    put('hostile/links.md', `[one](javascript:window.evil='link') [two](data:text/html,<script>window.evil='data'</script>) <a href="javascript:window.evil='raw'">three</a> <a href=" java&#x73;cript:window.evil='coded'">four</a> <a href="JaVaScRiPt:window.evil='case'" target="_top">five</a>
<a href="/api/desktop/reset" ping="${outside}/ping" target="_top">six</a> [seven][ref] <javascript:window.evil='auto'>

[ref]: javascript:window.evil='reference'

![eight](javascript:window.evil='picture') ![nine](../../../../etc/passwd.png) ![own server](${location.origin}/own-server.png)
`);
    put('hostile/remote.md', `![one](${outside}/one.png) <img src="${outside}/two.png" alt="two" onload="window.evil='remote'"> text\n`);
    put('hostile/pictures.md', '[![evil](evil.svg)](https://example.com/)\n');
    put('hostile/other.md', `![three](${outside}/three.png)\n`);
    put('hostile/formulas.csv', `name,value,link\n=cmd|' /C calc'!A0,"=HYPERLINK(""${outside}/csv"",""click"")",<img src=${outside}/csv-img onerror=window.evil='csv'>\n+1+1,@SUM(A1:A9),"<script>window.evil='csv script'</script>"\n-2,=1+1,javascript:window.evil='csv link'\n`);
    await lab.command('refresh');
};
