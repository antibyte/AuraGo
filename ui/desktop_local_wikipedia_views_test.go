package ui

import (
	"os/exec"
	"testing"
)

func TestLocalWikipediaViewHelpers(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("Node.js required for Local Wikipedia view checks")
	}
	script := `
const assert = require('node:assert/strict');
global.window = {};
require('./js/desktop/apps/local-wikipedia-views.js');
const V = window.LocalWikipediaViews;
const labels = require('./lang/desktop/de.json');
const t = (key, params) => { let text = labels[key] || key; for (const [name, value] of Object.entries(params || {})) text = text.split('{' + name + '}').join(String(value)); return text; };

assert.equal(V.contentURL('Berlin'), '/api/desktop/local-wikipedia/content/Berlin');
assert.equal(V.contentURL('AC/DC'), '/api/desktop/local-wikipedia/content/AC/DC');
assert.equal(V.contentURL('Café (Begriffsklärung)'), '/api/desktop/local-wikipedia/content/Caf%C3%A9%20(Begriffskl%C3%A4rung)');
assert.equal(V.contentURL('Frage?#1'), '/api/desktop/local-wikipedia/content/Frage%3F%231');
assert.equal(V.contentURL('Verzeichnis/'), '/api/desktop/local-wikipedia/content/Verzeichnis/', 'a trailing slash is kept');
for (const bad of ['', '..', '../status', 'a/./b', 'a/..', '.', '/', '//', '/Berlin', 'a//b', 'a//', '//a']) assert.equal(V.contentURL(bad), '', 'unsafe path ' + JSON.stringify(bad));
for (const path of ['Berlin', 'AC/DC', 'Café (Begriffsklärung)', 'Frage?#1', '100%_Wolle', 'Verzeichnis/']) {
  assert.equal(V.pathFromLocation(new URL(V.contentURL(path), 'http://x').pathname), path, 'round trip ' + path);
}
assert.equal(V.pathFromLocation('/api/desktop/local-wikipedia/status'), '');
assert.equal(V.pathFromLocation('/api/desktop/local-wikipedia/content/%E0%A4%A'), '');
assert.equal(V.isContentPath('/api/desktop/local-wikipedia/content/Berlin'), true);
assert.equal(V.isContentPath('/api/vault'), false);
assert.equal(V.percent({progress: 0.425}), 42);
assert.equal(V.percent({progress: 42.5}), 42);
assert.equal(V.percent({progress: 1}), 100);
assert.equal(V.percent({progress: 250}), 100);
assert.equal(V.percent({}), 0);
assert.equal(V.percent({progress: 'x'}), 0);
assert.equal(V.readable({readable: true, state: 'ready', edition: {}}), true);
assert.equal(V.readable({readable: true, state: 'downloading', edition: {}}), true, 'an update download keeps the old edition readable');
assert.equal(V.readable({readable: true, state: 'interrupted', edition: {}}), true, 'an interrupted update keeps the old edition readable');
assert.equal(V.readable({readable: false, state: 'ready', edition: {}}), false, 'readable comes from the server flag only');
assert.equal(V.readable({state: 'ready', edition: {}}), false, 'no state or edition heuristics');
assert.equal(V.readable({readable: 'true'}), false);
assert.equal(V.readable(null), false);
assert.equal(V.stateKind({state: 'interrupted'}), 'interrupted');
assert.equal(V.stateKind({state: 'ready'}), 'not_installed');
assert.equal(V.stateKind({state: 'something-new'}), 'failed');
assert.equal(V.stateKind(null), 'failed');
assert.equal(V.stateKind({loading: true, state: 'not_installed', error_code: 'busy'}), 'loading');
assert.equal(V.stateKind({state: 'downloading'}), 'downloading');
assert.equal(V.stateKind({state: 'error', error_code: 'zim_unreadable', edition: {}}), 'error');
assert.equal(V.stateKind({state: 'error', error_code: 'state_unreadable'}), 'state_unreadable');
assert.equal(V.stateKind({state: 'interrupted', error_code: 'state_unreadable'}), 'state_unreadable');
assert.equal(V.stateKind({state: 'error', error_code: 'download_failed'}), 'install_failed');
assert.equal(V.stateKind({state: 'error', error_code: 'zim_unreadable'}), 'install_failed', 'a downloaded file that cannot be read is a failed install');
assert.equal(V.monthLabel('2026-10', 'de'), 'Oktober 2026');
assert.equal(V.monthLabel('2026-10', 'en'), 'October 2026');
assert.equal(V.monthLabel('soon', 'de'), 'soon');
assert.equal(V.esc('<b title="x">\'&</b>'), '&lt;b title=&quot;x&quot;&gt;&#39;&amp;&lt;/b&gt;');

const results = V.results([{title: 'Berlin <i>', path: 'Berlin', snippet: '<script>alert(1)</script>'}], '<q>', t, 'done');
assert(results.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && !results.includes('<script>'), 'snippets are escaped');
assert(results.includes('data-path="Berlin"') && results.includes('„&lt;q&gt;“'), 'heading and path');
assert(V.results([], 'x', t, 'done').includes(labels['desktop.local_wikipedia_no_results']));
assert(V.results([], 'x', t, 'error').includes('role="alert"'));
assert(V.results([], 'x', t, 'loading').includes(labels['desktop.local_wikipedia_searching']));
const footer = V.footer({language: 'de', variant: 'nopic', date: '2026-10'}, t, 'de');
assert(footer.includes('Deutsch · ohne Medien · Stand Oktober 2026'), footer);
assert.equal(V.footer(null, t, 'de'), '');
const suggestions = V.suggestions([{title: 'Bern', path: 'Bern'}, {title: '<x>', path: 'x'}], 1, 'lw-suggest-w1');
assert(suggestions.includes('id="lw-suggest-w1-1"') && suggestions.includes('aria-selected="true"') && suggestions.includes('&lt;x&gt;'));
const state = V.stateView('downloading', {progress: 0.42}, t, true);
assert(state.includes('value="42"') && state.includes('42 %') && !state.includes('data-action="settings"'));
assert(V.stateView('not_installed', {}, t, true).includes('data-action="settings"'));
assert(!V.stateView('not_installed', {}, t, false).includes('data-action="settings"'));
assert(V.stateView('failed', null, t, true).includes('data-action="retry"'));
const banners = V.banners({readable: true, state: 'ready', edition: {}, fulltext: false, update_available: {date: '2026-11'}}, t, 'de', true);
assert(banners.includes('November 2026') && banners.includes(labels['desktop.local_wikipedia_title_only']) && banners.includes('data-action="settings"'));
assert(V.banners({readable: true, state: 'downloading', edition: {}, fulltext: true, progress: 0.5}, t, 'de', true).includes('50 %'));
assert.equal(V.banners({state: 'not_installed'}, t, 'de', true), '');
assert.equal(V.banners({readable: false, state: 'ready', edition: {}, update_available: {date: '2026-11'}}, t, 'de', true), '', 'no banners without a readable edition');
const failed = V.banners({readable: true, state: 'ready', edition: {}, fulltext: true, error_code: 'download_failed'}, t, 'de', true);
assert(failed.includes(labels['desktop.local_wikipedia_update_failed']) && failed.includes('data-action="settings"'), 'a failed update is reported to administrators');
assert.equal(V.banners({readable: true, state: 'ready', edition: {}, fulltext: true, error_code: 'download_failed'}, t, 'de', false), '', 'readers are not bothered with a failed update');
assert.equal(V.banners({readable: true, state: 'ready', edition: {}, fulltext: true, error_code: 'busy'}, t, 'de', true), '', 'other codes are not update failures');
const paused = V.banners({readable: true, state: 'interrupted', edition: {}, fulltext: true, error_code: 'insufficient_disk_space'}, t, 'de', false);
assert(paused.includes(labels['desktop.local_wikipedia_update_interrupted']) && !paused.includes('data-action="settings"'));
assert(V.banners({readable: true, state: 'ready', edition: {}, fulltext: true, error_code: 'x', recommendation: 'English hint'}, t, 'de', true).indexOf('English hint') < 0);
const loading = V.stateView('loading', {loading: true}, t, true);
assert(loading.includes(labels['desktop.local_wikipedia_edition_loading_title']) && loading.includes('lw-spinner') && !loading.includes('data-action='));
const unreadable = V.stateView('state_unreadable', {error_code: 'state_unreadable', recommendation: 'English hint'}, t, true);
assert(unreadable.includes(labels['desktop.local_wikipedia_state_error_admin']) && unreadable.includes('data-action="settings"') && !unreadable.includes('English hint'));
assert(V.stateView('state_unreadable', {}, t, false).includes(labels['desktop.local_wikipedia_state_error_user']));
const installFailed = V.stateView('install_failed', {}, t, true);
assert(installFailed.includes(labels['desktop.local_wikipedia_install_failed_title']) && installFailed.includes('data-action="settings"'));
assert(!V.stateView('install_failed', {}, t, false).includes('data-action="settings"'));
const shell = V.shell(t, {list: 'lw-suggest-w1'});
assert(shell.includes('sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"') && !shell.includes('allow-scripts'));
assert(shell.includes('aria-controls="lw-suggest-w1"') && shell.includes('role="combobox"') && shell.includes('role="toolbar"'));
const admin = V.stateView('disabled', {}, t, true);
const reader = V.stateView('disabled', {}, t, false);
assert(admin.includes(labels['desktop.local_wikipedia_disabled_admin']) && admin.includes('data-action="settings"'));
assert(reader.includes(labels['desktop.local_wikipedia_disabled_user']) && !reader.includes(labels['desktop.local_wikipedia_disabled_admin']) && !reader.includes('data-action="settings"'), 'readers are not told to switch it on themselves');
assert(V.staleBanner(t).includes(labels['desktop.local_wikipedia_status_stale']) && V.staleBanner(t).includes('role="status"'));

assert.equal(V.toolbarTarget('ArrowRight', 0, 4, false), 1);
assert.equal(V.toolbarTarget('ArrowRight', 3, 4, false), 0, 'wraps forwards');
assert.equal(V.toolbarTarget('ArrowLeft', 0, 4, false), 3, 'wraps backwards');
assert.equal(V.toolbarTarget('ArrowLeft', 2, 4, false), 1);
assert.equal(V.toolbarTarget('ArrowLeft', 0, 4, true), 1, 'right-to-left swaps the arrows');
assert.equal(V.toolbarTarget('ArrowRight', 0, 4, true), 3);
assert.equal(V.toolbarTarget('Home', 2, 4, false), 0);
assert.equal(V.toolbarTarget('End', 0, 4, false), 3);
assert.equal(V.toolbarTarget('ArrowRight', -1, 3, false), 0);
assert.equal(V.toolbarTarget('ArrowLeft', -1, 3, false), 2);
assert.equal(V.toolbarTarget('Tab', 0, 4, false), -1);
assert.equal(V.toolbarTarget('ArrowRight', 0, 0, false), -1);

function fakeLink(tag, attrs) {
  const a = Object.assign({}, attrs);
  return {tag, getAttribute: n => (Object.prototype.hasOwnProperty.call(a, n) ? a[n] : null), setAttribute: (n, value) => { a[n] = String(value); }, removeAttribute: n => { delete a[n]; }};
}
const links = [
  fakeLink('a', {href: 'Wedding', ping: '/api/vault/delete', attributionsrc: '/api/x'}),
  fakeLink('a', {href: 'https://example.org/x', ping: '/api/config'}),
  fakeLink('a', {ping: 'https://tracker.example/p'}),
  fakeLink('area', {href: '../../status', ping: '/api/desktop/local-wikipedia/status'}),
  fakeLink('area', {href: 'https://example.org/map', ping: '/api/a', attributionsrc: ''}),
  fakeLink('a', {href: 'javascript:alert(1)', ping: '/api/b'}),
  fakeLink('a', {href: 'mailto:a@example.org', ping: '/api/c'}),
  fakeLink('a', {href: '//cdn.example.org/y', ping: '/api/d'}),
  fakeLink('a', {href: '#history', ping: '/api/e'}),
  fakeLink('a', {href: 'http://[bad', ping: '/api/f'}),
  fakeLink('a', {href: '/api/vault', ping: '/api/vault'}),
];
const image = fakeLink('img', {src: 'x', ping: 'untouched'});
V.adoptLinks({baseURI: 'http://aura.test/api/desktop/local-wikipedia/content/Berlin/Mitte', querySelectorAll(selector) {
  const tags = selector.split(',').map(part => part.trim());
  return links.concat([image]).filter(link => tags.includes(link.tag));
}}, 'http://aura.test');
for (const link of links) {
  assert.equal(link.getAttribute('ping'), null, 'ping is removed from every link and area');
  assert.equal(link.getAttribute('attributionsrc'), null, 'attributionsrc is removed from every link and area');
}
assert.equal(image.getAttribute('ping'), 'untouched', 'only links and areas are touched');
assert.equal(links[0].getAttribute('href'), 'Wedding');
assert.equal(links[0].getAttribute('target'), null);
assert.equal(links[1].getAttribute('target'), '_blank');
assert.equal(links[1].getAttribute('rel'), 'noopener noreferrer');
assert.equal(links[3].getAttribute('href'), null, 'an area outside the article route loses its href like a link does');
assert.equal(links[4].getAttribute('target'), '_blank');
assert.equal(links[4].getAttribute('rel'), 'noopener noreferrer');
assert.equal(links[5].getAttribute('href'), null, 'javascript: links lose their href');
assert.equal(links[6].getAttribute('href'), 'mailto:a@example.org');
assert.equal(links[7].getAttribute('target'), '_blank', 'protocol-relative links are external');
assert.equal(links[8].getAttribute('href'), '#history');
assert.equal(links[9].getAttribute('href'), null, 'unparsable links lose their href');
assert.equal(links[10].getAttribute('href'), null, 'API paths of this origin lose their href');

// Article theme color/contrast helpers and adoptTheme
assert.deepEqual(V.parseColor('#0af'), { r: 0, g: 170, b: 255, a: 1 });
assert.deepEqual(V.parseColor('#12161d'), { r: 18, g: 22, b: 29, a: 1 });
assert.deepEqual(V.parseColor('rgba(10, 20, 30, 0.5)'), { r: 10, g: 20, b: 30, a: 0.5 });
const srgb = V.parseColor('color(srgb 0.2 0.4 0.8 / 0.5)');
assert(srgb && Math.abs(srgb.r - 51) < 1e-6 && Math.abs(srgb.g - 102) < 1e-6 && Math.abs(srgb.b - 204) < 1e-6 && srgb.a === 0.5);
assert.equal(V.parseColor('not-a-color'), null);
assert(V.contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }) > 20.9);
const adjustedLink = V.ensureContrast('#0a84ff', ['#f6f7f9', '#ffffff'], 4.5, '#000000');
assert(V.contrastRatio(V.parseColor(adjustedLink), V.parseColor('#ffffff')) >= 4.5);

for (const sample of [
  { name: 'fruity-light', bg: '#f6f7f9', surface: '#ffffff', surfaceBar: '#f2f3f7', surfaceWell: '#eceef2', text: '#192334', heading: '#141b29', muted: '#43516a', border: 'rgba(40,52,76,0.14)', accent: '#0a84ff', accent2: '#ff9f0a', danger: '#e97c75', wantScheme: 'light' },
  { name: 'standard-dark', bg: '#12161d', surface: '#1a212b', surfaceBar: '#1a2029', surfaceWell: '#0b0e13', text: '#e4e8f0', heading: '#f3f6fb', muted: '#aeb7c6', border: 'rgba(191,210,235,0.15)', accent: '#e95420', accent2: '#4fd1c5', danger: '#e97c75', wantScheme: 'dark' },
  { name: 'amiga-light', bg: '#AAAAAA', surface: '#BBBBBB', surfaceBar: '#BBBBBB', surfaceWell: '#CCCCCC', text: '#000000', heading: '#000000', muted: '#222222', border: '#000000', accent: '#6688BB', accent2: '#FF8800', danger: '#AA0000', wantScheme: 'light' },
]) {
  const th = V.resolveArticleTheme(sample);
  assert.equal(th.scheme, sample.wantScheme, sample.name + ' scheme');
  for (const bgKey of ['bg', 'surface', 'surfaceBar', 'surfaceWell']) {
    for (const fgKey of ['text', 'heading', 'link', 'linkHover', 'linkVisited', 'linkNew']) {
      const ratio = V.contrastRatio(V.parseColor(th[fgKey]), V.parseColor(th[bgKey]));
      assert(ratio >= 4.5, sample.name + ' ' + fgKey + ' on ' + bgKey + ' contrast ' + ratio.toFixed(2));
    }
  }
  const css = V.articleThemeCSS(th);
  assert(css.includes('--lw-bg:') && css.includes('--background-color-base:var(--lw-bg)') && css.includes('data-lw-scheme="dark"'));
}

const makeFakeDoc = () => {
  const classes = new Set(['skin-theme-clientpref-os']);
  const styles = [];
  const head = { lastElementChild: null, appendChild(el) { if (!styles.includes(el)) styles.push(el); this.lastElementChild = el; } };
  const root = {
    dataset: {},
    style: {},
    classList: {
      remove: (...names) => names.forEach(n => classes.delete(n)),
      add: (...names) => names.forEach(n => classes.add(n)),
      has: n => classes.has(n),
    },
  };
  return {
    documentElement: root,
    head,
    styles,
    getElementById: id => styles.find(s => s.id === id) || null,
    createElement: tag => ({ tag, id: '', textContent: '' }),
  };
};
const fakeDoc = makeFakeDoc();
const darkTheme = V.resolveArticleTheme({ bg: '#12161d', text: '#e4e8f0', accent: '#e95420' });
V.adoptTheme(fakeDoc, darkTheme);
assert.equal(fakeDoc.documentElement.dataset.lwScheme, 'dark');
assert.equal(fakeDoc.documentElement.style.colorScheme, 'dark');
assert(fakeDoc.documentElement.classList.has('skin-theme-clientpref-night') && !fakeDoc.documentElement.classList.has('skin-theme-clientpref-os'));
assert.equal(fakeDoc.styles.length, 1);
assert.equal(fakeDoc.styles[0].id, 'aurago-lw-theme');
const lightTheme = V.resolveArticleTheme({ bg: '#f6f7f9', text: '#192334', accent: '#0a84ff' });
V.adoptTheme(fakeDoc, lightTheme);
assert.equal(fakeDoc.documentElement.dataset.lwScheme, 'light');
assert(fakeDoc.documentElement.classList.has('skin-theme-clientpref-day') && !fakeDoc.documentElement.classList.has('skin-theme-clientpref-night'));
assert.equal(fakeDoc.styles.length, 1, 'adoptTheme updates the existing style node in place');
`
	cmd := exec.Command(node, "-e", script)
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("view checks: %v\n%s", err, output)
	}
}
