import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const runtimeEnv = globalThis.process?.env || {};
const {chromium} = require(runtimeEnv.AURAGO_PLAYWRIGHT || globalThis.AURAGO_PLAYWRIGHT || 'playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const words = JSON.parse(await readFile(path.join(root, 'ui/lang/desktop/en.json'), 'utf8'));
const report = path.join(root, 'reports/chess/browser');
await mkdir(report, {recursive: true});
const types = {'.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2'};
const server = createServer(async (req, res) => {
    try {
        const name = new URL(req.url, 'http://localhost').pathname;
        if (name === '/') {
            res.setHeader('Content-Type', 'text/html');
            res.end('<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#111823}#host{position:absolute;inset:0}</style><div id="host"></div>');
            return;
        }
        const file = path.resolve(root, 'ui', '.' + name);
        if (!file.startsWith(path.join(root, 'ui') + path.sep)) throw Error('invalid path');
        res.setHeader('Content-Type', types[path.extname(file)] || 'text/plain');
        res.end(await readFile(file));
    } catch {
        res.statusCode = 404;
        res.end();
    }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({headless: true, ...((runtimeEnv.PLAYWRIGHT_CHANNEL || globalThis.PLAYWRIGHT_CHANNEL) ? {channel: runtimeEnv.PLAYWRIGHT_CHANNEL || globalThis.PLAYWRIGHT_CHANNEL} : {}), ...((runtimeEnv.AURAGO_CHROMIUM_EXECUTABLE || globalThis.AURAGO_CHROMIUM_EXECUTABLE) ? {executablePath: runtimeEnv.AURAGO_CHROMIUM_EXECUTABLE || globalThis.AURAGO_CHROMIUM_EXECUTABLE} : {})});
try {
    for (const width of [1600, 1100, 760]) {
        const page = await browser.newPage({viewport: {width, height: 620}});
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        /* The 2D assertions below run against a profile that stored the 2D view; a fresh profile starts in 3D (checked after the loop). */
        await page.addInitScript(() => { try { window.localStorage.setItem('aurago.desktop.chess.viewMode', '2d'); } catch (e) {} });
        await page.route('**/api/desktop/chess/commentary', async route => {
            const req = JSON.parse(route.request().postData() || '{}');
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    category: req.category || 'opening_e4',
                    variant: 0,
                    language: 'de',
                    text: `Sarkastischer Kommentar (${req.category || 'move'}) auf ${req.square || 'e4'}.`,
                    audio_unavailable: true
                })
            });
        });
        await page.route('**/api/desktop/chess/agent-move', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({ok: true})}));
        await page.goto(origin);
        await page.addStyleTag({url: `${origin}/css/desktop-shell.bundle.css`});
        await page.addStyleTag({url: `${origin}/css/cm-chessboard.css`});
        await page.addStyleTag({url: `${origin}/css/desktop-app-chess.css`});
        for (const file of ['vendor/three.min.js', 'vendor/GLTFLoader.min.js', 'vendor/OrbitControls.min.js', 'desktop/apps/chess-engine.js', 'desktop/apps/chess-agent.js', 'desktop/apps/chess-commentary.js', 'desktop/apps/chess-fx.js', 'desktop/apps/chess-table.js', 'desktop/apps/chess-coach.js', 'desktop/apps/chess-3d-stage.js', 'desktop/apps/chess-3d-markers.js', 'desktop/apps/chess-3d-sound.js', 'desktop/apps/chess-3d-queue.js', 'desktop/apps/chess-3d-figures.js', 'desktop/apps/chess-3d.js', 'desktop/apps/chess-3d-mode.js', 'desktop/apps/chess.js']) {
            await page.addScriptTag({url: `${origin}/js/${file}`});
        }
        await page.evaluate(words => {
            const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
            document.body.className = 'desktop-body';
            document.body.dataset.theme = 'standard';
            document.body.dataset.scheme = 'dark';
            window.ChessApp.render(document.querySelector('#host'), 'chess', {
                t: (key, vars = {}) => { let text = words[key] || key; for (const [k, v] of Object.entries(vars)) text = text.replaceAll('{' + k + '}', v); return text; },
                esc,
                iconMarkup: (key, fallback, cls) => `<span class="${esc(cls || '')}">${esc(fallback || key || '')}</span>`,
                api: async () => ({}),
                notify: () => {},
                setWindowMenus: (_id, menus) => { window.chessWindowMenus = menus; },
                clearWindowMenus: () => {}
            }, {});
        }, words);
        await page.locator('.cm-chessboard').first().waitFor({state: 'attached', timeout: 15000});
        await page.waitForTimeout(600);

        const side = page.locator('.vd-chess-side');
        const sideState = await side.evaluate(node => ({
            overflow: node.scrollHeight - node.clientHeight,
            display: getComputedStyle(node).display,
            children: [...node.children].map(child => `${child.className.replace('vd-chess-', '')}:${child.getBoundingClientRect().height}:${getComputedStyle(child).display}`)
        }));
        assert.equal(sideState.display, 'flex', 'the chess sidebar must be a flex column');
        if (width >= 1000) {
            assert(sideState.overflow <= 1, `the chess sidebar must not clip its content, overflow ${sideState.overflow}px (${sideState.children.join(', ')})`);
        } else {
            /* The stacked layout gives the sidebar its own scroll instead of
               cutting the content off. */
            assert.equal(await side.evaluate(node => getComputedStyle(node).overflowY), 'auto', 'the stacked sidebar must scroll instead of clipping');
        }
        const visiblePanels = await page.locator('[data-panel]').evaluateAll(nodes => nodes.filter(node => getComputedStyle(node).display !== 'none').length);
        assert.equal(visiblePanels, 1, 'only the active tab panel may be visible');
        assert.equal(await page.locator('.vd-chess-replay').evaluate(node => getComputedStyle(node).display), 'none', 'the replay bar must stay hidden until a game is reviewed');
        assert.equal(await page.locator('.vd-chess-settings').evaluate(node => node.open), false, 'the game settings start folded away');

        // The table around the board: player plates, engraved rim coordinates and the lit surface.
        const plate = name => page.locator(`[data-plate="${name}"]`);
        const plateName = name => plate(name).locator('[data-plate-name]').textContent();
        assert.equal(await plate('top').getAttribute('data-clock'), 'black', 'black sits on top of a board seen by white');
        assert.equal(await plate('bottom').getAttribute('data-clock'), 'white', 'white sits at the bottom of a board seen by white');
        assert.equal(await plateName('bottom'), words['desktop.chess_you'], 'the bottom plate names the human player');
        assert.equal(await plateName('top'), `${words['desktop.chess_opponent_computer']} · ${words['desktop.chess_strength']} 8`, 'the top plate names the engine and its level');
        assert.equal(await page.locator('.cm-chessboard .coordinates text').count(), 0, 'the squares carry no coordinates; they are engraved in the rim');
        const rim = () => page.locator('[data-rim-coords] span').evaluateAll(nodes => nodes.map(node => node.textContent));
        let rimText = await rim();
        assert.equal(rimText.length, 32, 'the rim carries every file and rank on both sides');
        /* The rim lists, per square, the file above, the file below, the rank
           left and the rank right; every second group of four is one column. */
        assert.deepEqual(rimText.filter((_, i) => i % 4 === 0), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], 'files read left to right for white');
        assert.deepEqual(rimText.filter((_, i) => i % 4 === 1), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], 'the far rim repeats the files upright');
        assert.deepEqual(rimText.filter((_, i) => i % 4 === 2), ['8', '7', '6', '5', '4', '3', '2', '1'], 'ranks count down from the top for white');
        assert.deepEqual(rimText.filter((_, i) => i % 4 === 3), ['8', '7', '6', '5', '4', '3', '2', '1'], 'the right rim repeats the ranks');
        assert.equal(await page.locator('[data-plate-clock]').first().isVisible(), false, 'the clocks stay hidden while the clock is off');

        const frameBox = () => page.locator('.vd-chess-board-frame').evaluate(node => { const r = node.getBoundingClientRect(); return {top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height}; });
        const plateBox = name => plate(name).evaluate(node => { const r = node.getBoundingClientRect(); return {top: r.top, bottom: r.bottom, left: r.left, right: r.right}; });
        let frame = await frameBox();
        const topBox = await plateBox('top');
        const bottomBox = await plateBox('bottom');
        /* The board is square and the pane is wide, so the board must take the
           free height of the shell. A toolbar that wraps or a chrome row that
           grows would shrink it, so the board has to fill the board area. */
        const shellBox = await page.locator('.vd-chess-board-shell').evaluate(node => { const r = node.getBoundingClientRect(); return [r.width, r.height]; });
        assert(frame.height >= shellBox[1] * 0.85, `the 2D board must fill the board area, got ${frame.height} of ${shellBox[1]}`);
        const headBox = await page.locator('.vd-chess-pane-head').evaluate(node => { const r = node.getBoundingClientRect(); return [r.width, r.height]; });
        assert(headBox[1] < 48, `the toolbar must stay on one row, got ${headBox[1]}px`);
        assert(headBox[0] <= shellBox[0], 'the toolbar must stay inside the board area');
        if (width > 820) {
            assert(Math.abs(topBox.left - frame.left) < 2 && Math.abs(topBox.right - frame.right) < 2, `the top plate follows the board width, got ${topBox.left}-${topBox.right} for ${frame.left}-${frame.right}`);
            assert(Math.abs(bottomBox.left - frame.left) < 2 && Math.abs(bottomBox.right - frame.right) < 2, 'the bottom plate follows the board width');
            assert(topBox.bottom <= frame.top && bottomBox.top >= frame.bottom, 'the plates frame the board without covering it');
        } else {
            /* The stacked layout puts both plates in one row under the board. */
            assert(Math.abs(topBox.top - bottomBox.top) < 2 && topBox.left < bottomBox.left, 'the stacked plates share one row');
            assert(bottomBox.top >= frame.bottom - 1, `the stacked board must stay whole above the plates, got bottom ${frame.bottom} and plate top ${bottomBox.top}`);
        }

        await page.locator('[data-flip]').click();
        await page.waitForTimeout(600);
        assert.equal(await plate('top').getAttribute('data-clock'), 'white', 'flipping moves white to the top plate');
        const squares = page.locator('svg.cm-chessboard g.board rect[role="button"]');
        const cell = square => squares.and(page.locator('[data-square="' + square + '"]'));
        assert.equal(await squares.count(), 64, 'every board square is accessible');
        assert.equal(await squares.and(page.locator('[tabindex="0"]')).count(), 1, 'one tab stop for the board');
        const commentary = page.locator('[data-commentary-toggle]');
        await commentary.focus();
        await page.keyboard.press('Tab');
        const tabTarget = await page.evaluate(() => ({tag: document.activeElement?.tagName, square: document.activeElement?.dataset?.square, className: document.activeElement?.getAttribute('class'), tabIndex: document.activeElement?.getAttribute('tabindex')}));
        assert.equal(await squares.evaluateAll(cells => cells.includes(document.activeElement)), true, `Tab enters a square directly (active ${JSON.stringify(tabTarget)})`);
        await page.keyboard.press('Shift+Tab');
        assert.equal(await commentary.evaluate(node => node === document.activeElement), true, 'no extra stop on the SVG group');

        await cell('e7').focus();
        await page.keyboard.press('ArrowUp');
        assert.equal(await page.evaluate(() => document.activeElement.dataset.square), 'e6', 'arrows follow the flipped board');
        rimText = await rim();
        assert.deepEqual(rimText.filter((_, i) => i % 4 === 0), ['H', 'G', 'F', 'E', 'D', 'C', 'B', 'A'], 'flipping mirrors the files');
        assert.deepEqual(rimText.filter((_, i) => i % 4 === 2), ['1', '2', '3', '4', '5', '6', '7', '8'], 'flipping mirrors the ranks');
        await page.locator('[data-flip]').click();
        await page.waitForTimeout(600);

        await page.locator('[data-settings]').evaluate(node => { node.open = true; });
        await page.locator('[data-board-skin]').selectOption('marble');
        assert.equal(await page.locator('.vd-chess').getAttribute('data-chess-skin'), 'marble', 'the skin reaches the app root');
        assert.equal(await page.locator('svg.cm-chessboard').evaluate(node => node.classList.contains('marble')), true, 'the skin stays on the vendor board class');
        await page.locator('[data-board-skin]').selectOption('green');

        await page.locator('[data-clock-select]').selectOption('180');
        await page.waitForTimeout(400);
        assert.equal(await page.locator('[data-plate-clock]').first().isVisible(), true, 'a timed game shows the clocks in the plates');
        for (const text of await page.locator('[data-plate-clock]').allTextContents()) assert.match(text, /^\d\d:\d\d$/, `a plate clock reads mm:ss, got "${text}"`);
        await page.locator('[data-clock-select]').selectOption('0');
        await page.waitForTimeout(400);
        assert.equal(await page.locator('[data-plate-clock]').first().isVisible(), false, 'an untimed game hides the clocks again');

        await page.locator('[data-mode]').selectOption('local');
        assert.equal(await plateName('top'), words['desktop.chess_color_black'], 'local play names the plates by colour');
        assert.equal(await plateName('bottom'), words['desktop.chess_color_white'], 'local play names the plates by colour');

        // Selecting a piece rings it and marks its legal moves.
        await page.locator('.vd-chess-board [data-square="e2"]').first().click();
        await page.waitForTimeout(250);
        assert.equal(await page.locator('.marker-circle-primary').count(), 1, 'the selected piece carries a ring');
        assert.equal(await page.locator('.marker-dot').count(), 2, 'the pawn shows its two legal moves');
        await page.locator('.vd-chess-board [data-square="e4"]').first().click();
        await page.waitForFunction(() => document.querySelector('[data-moves-count]').textContent === '1');

        const move = async (from, to) => {
            await page.locator(`.vd-chess-board [data-square="${from}"]`).first().click();
            await page.locator(`.vd-chess-board [data-square="${to}"]`).first().click();
            await page.waitForTimeout(350); // cm-chessboard animates position changes for 300 ms.
        };
        assert.equal(await page.locator('[data-undo]').isDisabled(), false, 'undo must enable after a move');
        await page.locator('[data-undo]').click();
        await page.waitForFunction(() => document.querySelector('[data-moves-count]').textContent === '0');
        await page.waitForTimeout(350);
        assert.equal(await page.locator('[data-undo]').isDisabled(), true, 'undo must disable after returning to the initial position');

        await page.locator('[data-settings]').evaluate(node => { node.open = false; });
        await commentary.focus();
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement?.dataset.square), 'e4', 'Tab returns to the current board square');
        for (const key of ['ArrowDown', 'ArrowDown', 'Enter', 'ArrowUp', 'ArrowUp', 'Enter']) await page.keyboard.press(key);
        await page.waitForFunction(() => document.querySelector('[data-moves-count]').textContent === '1');
        const undo = page.locator('[data-undo]');
        let undoReachedByTab = false;
        for (let step = 0; step < 8; step += 1) {
            if (await undo.evaluate(node => node === document.activeElement)) { undoReachedByTab = true; break; }
            await page.keyboard.press('Tab');
        }
        assert.equal(undoReachedByTab, true, 'Tab from the board reaches the enabled undo button');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.querySelector('[data-moves-count]').textContent === '0' && document.querySelector('[data-undo]').disabled);
        assert.deepEqual(await page.evaluate(() => ({
            square: document.activeElement?.dataset.square,
            visible: !document.querySelector('[data-chess-board]').hidden && document.activeElement?.getClientRects().length > 0
        })), {square: 'e4', visible: true}, 'keyboard undo returns focus to the current visible board square');

        await cell('e2').focus();
        for (const key of ['Enter', 'ArrowUp', 'ArrowUp', 'Enter']) await page.keyboard.press(key);
        await page.waitForFunction(() => document.querySelector('[data-moves-count]').textContent === '1');
        await commentary.focus();
        await page.evaluate(() => {
            const undoAction = window.chessWindowMenus?.find(menu => menu.id === 'game')?.items.find(item => item.id === 'undo')?.action;
            if (typeof undoAction !== 'function') throw Error('game menu undo action is not available');
            undoAction();
        });
        await page.waitForFunction(() => document.querySelector('[data-moves-count]').textContent === '0' && document.querySelector('[data-undo]').disabled);
        assert.equal(await commentary.evaluate(node => node === document.activeElement), true, 'menu undo must not take focus from an unrelated control');

        await cell('e2').focus();
        const whitePawn = words['desktop.chess_color_white'] + ' · ' + words['desktop.chess_pawn'];
        const blackPawn = words['desktop.chess_color_black'] + ' · ' + words['desktop.chess_pawn'];
        assert.equal(await cell('e2').getAttribute('aria-label'), 'e2 · ' + whitePawn);
        await page.keyboard.press('Enter');
        assert.equal(await cell('e2').getAttribute('aria-pressed'), 'true');
        const destination = words['desktop.chess_legal_target'];
        for (const square of ['e3', 'e4']) {
            assert.ok((await cell('e2').getAttribute('aria-label')).includes(square));
            assert.ok((await cell(square).getAttribute('aria-label')).endsWith(' · ' + destination));
        }
        assert.ok(!(await cell('d4').getAttribute('aria-label')).includes(destination));
        await page.keyboard.press('Escape');
        assert.equal(await cell('e2').getAttribute('aria-pressed'), 'false');
        assert.equal(await cell('e3').getAttribute('aria-label'), 'e3 · ' + words['desktop.chess_square_empty']);
        assert.equal(await cell('e2').getAttribute('aria-label'), 'e2 · ' + whitePawn);
        for (const key of ['Space', 'ArrowUp', 'ArrowUp', 'Enter']) await page.keyboard.press(key);
        assert.equal(await cell('e2').getAttribute('aria-label'), 'e2 · ' + words['desktop.chess_square_empty']);
        assert.equal(await cell('e4').getAttribute('aria-label'), 'e4 · ' + whitePawn);
        for (const key of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'Enter', 'ArrowDown', 'ArrowDown', 'Space']) await page.keyboard.press(key);
        assert.equal(await cell('e5').getAttribute('aria-label'), 'e5 · ' + blackPawn);
        await page.waitForFunction(() => document.querySelector('[data-moves-count]').textContent === '2');
        assert.equal(await page.locator('.marker-square').count(), 2, 'the last move tints both of its squares');
        assert.equal(await page.locator('[data-jump][aria-current="true"]').getAttribute('data-jump'), '1', 'the live board must mark its latest move');
        const firstMove = page.locator('[data-jump="0"]');
        await firstMove.focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('[data-jump="0"]').getAttribute('aria-current'), 'true', 'reviewing a move must mark it current');
        assert.equal(await cell('e7').getAttribute('aria-label'), 'e7 · ' + blackPawn, 'review labels use the displayed position');
        assert.equal(await cell('e7').getAttribute('aria-disabled'), 'true', 'review is read only');
        assert.equal(await page.evaluate(() => document.activeElement.dataset.jump), '0', 'reviewing must preserve keyboard focus in the move list');
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement.dataset.jump), '1', 'Tab must advance to the next move button');
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('[data-jump="1"]').getAttribute('aria-current'), 'true', 'the next move button must select its move');

        const moveTab = page.locator('[data-tab="moves"]');
        await moveTab.focus();
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.locator('[data-tab="captured"]').getAttribute('aria-selected'), 'true', 'ArrowRight must select the next chess tab');
        assert.equal(await page.locator('[data-panel="captured"]').isVisible(), true, 'the selected chess tab must reveal its panel');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.locator('[data-tab="moves"]').getAttribute('aria-selected'), 'true', 'the chess tabs must wrap at the end');
        await page.locator('[data-review-last]').click();
        assert.equal(await page.locator('[data-review-label]').textContent(), words['desktop.chess_live'], 'the last replay control must restore the live position');

        const square = await page.locator('.vd-chess-board-frame').evaluate(node => { const rect = node.getBoundingClientRect(); return [rect.width, rect.height]; });
        assert(Math.abs(square[0] - square[1]) < 2, `the 2D board must stay square, got ${square.join('x')}`);
        assert(square[0] > 180, `the 2D board must keep a usable size, got ${square[0]}`);

        /* The remark under the board must never change the board size: while it
           lived in the status ribbon a two-line remark grew that ribbon and
           shrank the board mid-game. */
        await page.locator('[data-comment]').evaluate(node => {
            node.textContent = 'Ein langer Kommentar des Agenten, der im alten Ribbon zwei Zeilen belegt hat und das Brett dadurch kleiner gemacht hat.';
        });
        await page.waitForTimeout(300);
        const afterRemark = await page.locator('.vd-chess-board-frame').evaluate(node => node.getBoundingClientRect().width);
        assert(Math.abs(afterRemark - square[0]) < 1, `the board must not shrink when the remark grows, got ${square[0]} -> ${afterRemark}`);

        // Verify sound & optional Phonon commentary toggles and contextual move remark
        await page.locator('[data-sound-toggle]').click();
        assert.equal(await page.locator('[data-sound-toggle]').getAttribute('aria-pressed'), 'false', 'sound toggle must mute on click');
        await page.locator('[data-sound-toggle]').click();
        assert.equal(await page.locator('[data-sound-toggle]').getAttribute('aria-pressed'), 'true', 'sound toggle must unmute on second click');

        assert.equal(await page.locator('[data-commentary-toggle]').getAttribute('aria-pressed'), 'false', 'voice commentary starts opt-in off');
        await page.locator('[data-commentary-toggle]').click();
        assert.equal(await page.locator('[data-commentary-toggle]').getAttribute('aria-pressed'), 'true', 'voice commentary enables on click');
        await move('g1', 'h3');
        await page.waitForFunction(() => (document.querySelector('[data-comment]')?.textContent || '').includes('knight_rim'));

        // Captures fill the trays: ...Nc6 d4 Nxd4 Qxd4 trades a pawn for a knight.
        await move('b8', 'c6');
        await move('d2', 'd4');
        await move('c6', 'd4');
        await move('d1', 'd4');
        await page.waitForFunction(() => document.querySelector('[data-moves-count]').textContent === '7');
        const tray = name => plate(name).locator('[data-plate-tray] .vd-chess-tray-piece').allTextContents();
        assert.deepEqual(await tray('bottom'), ['♞'], 'white has taken a knight');
        assert.deepEqual(await tray('top'), ['♟'], 'black has taken a pawn');
        assert.equal(await plate('bottom').locator('[data-plate-lead]').isVisible(), true, 'the leading side shows its material lead');
        assert.equal(await plate('bottom').locator('[data-plate-lead]').textContent(), '+2', 'a knight against a pawn is two points up');
        assert.equal(await plate('top').locator('[data-plate-lead]').isVisible(), false, 'the trailing side shows no lead');
        await page.screenshot({path: path.join(report, `chess-2d-${width}.png`)});
        await page.locator('[data-commentary-toggle]').click();

        await page.locator('[data-chess-view="3d"]').click();
        await page.waitForTimeout(1800);
        const canvas = await page.locator('.vd-chess-3d-canvas').evaluate(node => { const rect = node.getBoundingClientRect(); return [rect.width, rect.height]; });
        const shell = await page.locator('.vd-chess-board-shell').evaluate(node => { const rect = node.getBoundingClientRect(); return [rect.width, rect.height]; });
        assert(canvas[0] > square[0] * 1.4, `the 3D board must use the free width, got ${canvas[0]} for a ${square[0]} square board`);
        assert(Math.abs(canvas[0] - shell[0]) < 60, `the 3D canvas must fill the board area, got ${canvas[0]} of ${shell[0]}`);
        assert.equal(await page.locator('.vd-chess-surface').evaluate(node => getComputedStyle(node).display), 'none', 'the lit 2D surface steps aside for the 3D scene');
        await page.screenshot({path: path.join(report, `chess-3d-${width}.png`)});

        await page.locator('[data-chess-view="2d"]').click();
        await page.waitForTimeout(800);
        const back = await page.locator('.vd-chess-board-frame').evaluate(node => { const rect = node.getBoundingClientRect(); return [rect.width, rect.height]; });
        assert(Math.abs(back[0] - square[0]) < 2 && Math.abs(back[1] - square[1]) < 2, `the board must return to its square size, got ${back.join('x')}`);
        assert.equal(errors.length, 0, `chess page errors: ${errors.join(' | ')}`);
        await page.close();
    }
    /* A fresh profile opens the 3D board with the living figures and offers the fullscreen toggle there only. */
    {
        const page = await browser.newPage({viewport: {width: 1100, height: 700}});
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(origin);
        await page.addStyleTag({url: `${origin}/css/desktop-shell.bundle.css`});
        await page.addStyleTag({url: `${origin}/css/cm-chessboard.css`});
        await page.addStyleTag({url: `${origin}/css/desktop-app-chess.css`});
        for (const file of ['vendor/three.min.js', 'vendor/GLTFLoader.min.js', 'vendor/OrbitControls.min.js', 'desktop/apps/chess-engine.js', 'desktop/apps/chess-agent.js', 'desktop/apps/chess-commentary.js', 'desktop/apps/chess-fx.js', 'desktop/apps/chess-table.js', 'desktop/apps/chess-coach.js', 'desktop/apps/chess-3d-stage.js', 'desktop/apps/chess-3d-markers.js', 'desktop/apps/chess-3d-sound.js', 'desktop/apps/chess-3d-queue.js', 'desktop/apps/chess-3d-figures.js', 'desktop/apps/chess-3d.js', 'desktop/apps/chess-3d-mode.js', 'desktop/apps/chess.js']) {
            await page.addScriptTag({url: `${origin}/js/${file}`});
        }
        await page.evaluate(words => {
            const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
            document.body.className = 'desktop-body';
            document.body.dataset.theme = 'standard';
            document.body.dataset.scheme = 'dark';
            window.ChessApp.render(document.querySelector('#host'), 'chess', {
                t: key => words[key] || key,
                esc,
                iconMarkup: (key, fallback, cls) => `<span class="${esc(cls || '')}">${esc(fallback || key || '')}</span>`,
                api: async () => ({}),
                notify: () => {},
                setWindowMenus: () => {},
                clearWindowMenus: () => {}
            }, {});
        }, words);
        await page.locator('.vd-chess-3d-canvas').waitFor({state: 'attached', timeout: 15000});
        assert.equal(await page.locator('.vd-chess').evaluate(node => node.classList.contains('is-3d')), true, 'a fresh profile starts in 3D');
        assert.equal(await page.evaluate(() => window.ChessPieceSet.load()), 'figures', 'a fresh profile uses the living figures');
        assert.equal(await page.locator('[data-chess-fullscreen]').isVisible(), true, 'the fullscreen toggle shows in 3D');
        await page.locator('[data-chess-view="2d"]').click();
        assert.equal(await page.locator('[data-chess-fullscreen]').isVisible(), false, 'the fullscreen toggle hides in 2D');
        assert.equal(await page.evaluate(() => window.localStorage.getItem('aurago.desktop.chess.viewMode')), '2d', 'switching the view is remembered');
        await page.locator('[data-settings]').evaluate(node => { node.open = true; });
        await page.locator('[data-mode]').selectOption('local');
        await page.locator('[data-settings]').evaluate(node => { node.open = false; });
        await page.locator('.vd-chess-board [data-square="e2"]').first().click();
        await page.locator('.vd-chess-board [data-square="e4"]').first().click();
        await page.waitForFunction(() => document.querySelector('[data-moves-count]').textContent === '1');
        await page.locator('[data-chess-view="3d"]').click();
        await page.waitForTimeout(500);
        await page.waitForFunction(() => document.querySelector('[data-chess-board]').hidden && document.querySelector('.vd-chess').classList.contains('is-3d'));
        await page.locator('[data-undo]').focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.querySelector('[data-moves-count]').textContent === '0' && document.querySelector('[data-undo]').disabled);
        assert.equal(await page.locator('[data-new-game]').evaluate(node => node === document.activeElement), true, '3D undo must keep focus on a visible action when the 2D board is hidden');
        assert.equal(await page.locator('[data-new-game]').isVisible(), true, 'the 3D undo fallback must be visible');
        await page.locator('[data-chess-fullscreen]').click();
        await page.waitForFunction(() => !!document.fullscreenElement, null, {timeout: 5000});
        await page.waitForFunction(label => document.querySelector('[data-chess-fullscreen]').getAttribute('aria-label') === label, words['desktop.chess_fullscreen_exit'], {timeout: 3000});
        await page.waitForTimeout(500);
        const fs = await page.locator('.vd-chess-3d-canvas').evaluate(node => { const rect = node.getBoundingClientRect(); return [rect.width, rect.height, node.width, innerWidth]; });
        assert(fs[0] > 900, `the canvas must follow the fullscreen box, got ${fs.join('x')}`);
        await page.evaluate(() => document.exitFullscreen());
        await page.waitForFunction(label => document.querySelector('[data-chess-fullscreen]').getAttribute('aria-label') === label, words['desktop.chess_fullscreen'], {timeout: 3000});
        assert.equal(errors.length, 0, `chess page errors: ${errors.join(' | ')}`);
        await page.close();
    }
    /* Fool's mate in the living-figures set: the winning black side cheers, the result dialog follows later. */
    {
        const page = await browser.newPage({viewport: {width: 1100, height: 700}});
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(origin);
        await page.addStyleTag({url: `${origin}/css/desktop-shell.bundle.css`});
        await page.addStyleTag({url: `${origin}/css/cm-chessboard.css`});
        await page.addStyleTag({url: `${origin}/css/desktop-app-chess.css`});
        for (const file of ['vendor/three.min.js', 'vendor/GLTFLoader.min.js', 'vendor/OrbitControls.min.js', 'desktop/apps/chess-engine.js', 'desktop/apps/chess-agent.js', 'desktop/apps/chess-commentary.js', 'desktop/apps/chess-fx.js', 'desktop/apps/chess-table.js', 'desktop/apps/chess-coach.js', 'desktop/apps/chess-3d-stage.js', 'desktop/apps/chess-3d-markers.js', 'desktop/apps/chess-3d-sound.js', 'desktop/apps/chess-3d-queue.js', 'desktop/apps/chess-3d-figures.js', 'desktop/apps/chess-3d.js', 'desktop/apps/chess-3d-mode.js', 'desktop/apps/chess.js']) {
            await page.addScriptTag({url: `${origin}/js/${file}`});
        }
        await page.evaluate(words => {
            const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
            document.body.className = 'desktop-body';
            document.body.dataset.theme = 'standard';
            document.body.dataset.scheme = 'dark';
            window.ChessApp.render(document.querySelector('#host'), 'chess', {
                t: key => words[key] || key,
                esc,
                iconMarkup: (key, fallback, cls) => `<span class="${esc(cls || '')}">${esc(fallback || key || '')}</span>`,
                api: async () => ({}),
                notify: () => {},
                setWindowMenus: () => {},
                clearWindowMenus: () => {}
            }, {});
        }, words);
        await page.locator('.vd-chess-3d-canvas').waitFor({state: 'attached', timeout: 15000});
        const view = fn => page.evaluate(`(() => { const v = document.querySelector('.vd-chess-3d-canvas').chessView; return (${fn})(v); })()`);
        /* The figures load asynchronously; the board is ready once they stand on it. */
        await page.waitForFunction(() => { const v = document.querySelector('.vd-chess-3d-canvas').chessView; return v && v.figureSoundActive !== undefined && v.drawn() && v.celebrating() === 0 && document.querySelector('.vd-chess-3d-canvas').chessView.squareScreen('e2').x > 0; }, null, {timeout: 20000});
        await page.waitForTimeout(2500);
        await page.evaluate(() => {
            const mode = document.querySelector('[data-mode]');
            mode.value = 'local';
            mode.dispatchEvent(new Event('change', {bubbles: true}));
        });
        await page.waitForTimeout(1500);
        const play = async (from, to) => {
            await page.waitForFunction(() => document.querySelector('.vd-chess-3d-canvas').chessView.drawn(), null, {timeout: 15000});
            for (const name of [from, to]) {
                const at = await view(`v => v.squareScreen('${name}')`);
                await page.mouse.click(at.x, at.y);
                await page.waitForTimeout(250);
            }
        };
        await play('f2', 'f3');
        await play('e7', 'e5');
        await play('g2', 'g4');
        assert.equal(await view('v => v.celebrating()'), 0, 'nobody cheers before the game is decided');
        await play('d8', 'h4');
        const modal = page.locator('.vd-chess-result-modal');
        await page.waitForFunction(() => document.querySelector('.vd-chess-3d-canvas').chessView.celebrating() > 0, null, {timeout: 15000});
        assert.equal(await view('v => v.celebratingSide()'), 'black', 'the side that won celebrates');
        assert.equal(await view('v => v.celebrating()'), 16, 'all sixteen black figures cheer');
        assert.equal(await modal.count(), 0, 'the result dialog waits while the cheer starts');
        await modal.waitFor({state: 'attached', timeout: 8000});
        assert(await view('v => v.celebrating()') > 0, 'the figures still cheer when the result dialog appears');
        await modal.locator('[data-result="primary"]').click();
        assert.equal(await view('v => v.celebrating()'), 0, 'a new game stops the celebration');
        assert.equal(await modal.count(), 0, 'a new game closes the result dialog');
        /* The mating move is made while the previous figure still walks, so it is queued. */
        await page.waitForFunction(() => document.querySelector('.vd-chess-3d-canvas').chessView.drawn(), null, {timeout: 15000});
        const click = async name => {
            const at = await view(`v => v.squareScreen('${name}')`);
            await page.mouse.click(at.x, at.y);
            await page.waitForTimeout(60);
        };
        await play('f2', 'f3');
        await play('e7', 'e5');
        await play('g2', 'g4');
        let queued = 0;
        for (let i = 0; i < 40 && !queued; i++) {
            await click('d8'); await click('h4');
            queued = await view('v => v.queued()');
            if (!queued && await view('v => v.drawn()')) break;
        }
        assert(queued > 0, 'the mating move was queued behind the walking figure');
        await page.waitForFunction(() => document.querySelector('.vd-chess-3d-canvas').chessView.celebrating() > 0, null, {timeout: 15000});
        assert.equal(await view('v => v.celebrating()'), 16, 'all sixteen black figures cheer after a queued mate');
        await modal.waitFor({state: 'attached', timeout: 8000});
        assert.equal(errors.length, 0, `chess page errors: ${errors.join(' | ')}`);
        await page.close();
    }
    /* Computer vs computer and the cheat button: both plates are the engine, the
       board takes no hand moves, the pause toggle holds the show, and the cheat
       button is offered on the player's turn. */
    {
        const page = await browser.newPage({viewport: {width: 1100, height: 700}});
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.addInitScript(() => { try { window.localStorage.setItem('aurago.desktop.chess.viewMode', '2d'); } catch (e) {} });
        await page.goto(origin);
        await page.addStyleTag({url: `${origin}/css/desktop-shell.bundle.css`});
        await page.addStyleTag({url: `${origin}/css/cm-chessboard.css`});
        await page.addStyleTag({url: `${origin}/css/desktop-app-chess.css`});
        for (const file of ['vendor/three.min.js', 'vendor/GLTFLoader.min.js', 'vendor/OrbitControls.min.js', 'desktop/apps/chess-engine.js', 'desktop/apps/chess-agent.js', 'desktop/apps/chess-commentary.js', 'desktop/apps/chess-fx.js', 'desktop/apps/chess-table.js', 'desktop/apps/chess-coach.js', 'desktop/apps/chess-3d-stage.js', 'desktop/apps/chess-3d-markers.js', 'desktop/apps/chess-3d-sound.js', 'desktop/apps/chess-3d-queue.js', 'desktop/apps/chess-3d-figures.js', 'desktop/apps/chess-3d.js', 'desktop/apps/chess-3d-mode.js', 'desktop/apps/chess.js']) {
            await page.addScriptTag({url: `${origin}/js/${file}`});
        }
        await page.evaluate(words => {
            const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
            document.body.className = 'desktop-body';
            document.body.dataset.theme = 'standard';
            document.body.dataset.scheme = 'dark';
            window.ChessApp.render(document.querySelector('#host'), 'chess', {
                t: key => words[key] || key,
                esc,
                iconMarkup: (key, fallback, cls) => `<span class="${esc(cls || '')}">${esc(fallback || key || '')}</span>`,
                api: async () => ({}),
                notify: () => {},
                setWindowMenus: () => {},
                clearWindowMenus: () => {}
            }, {});
        }, words);
        await page.locator('.cm-chessboard').first().waitFor({state: 'attached', timeout: 15000});
        await page.waitForTimeout(400);
        const plateName = name => page.locator(`[data-plate="${name}"] [data-plate-name]`).textContent();

        // The cheat button is offered on the player's turn and starts without a suggestion.
        assert.equal(await page.locator('[data-cheat]').isVisible(), true, 'the cheat button is offered');
        assert.equal(await page.locator('[data-cheat]').isDisabled(), false, 'the cheat button is live while the player is to move');
        assert.equal(await page.locator('[data-cheat-text]').textContent(), words['desktop.chess_cheat_none'], 'the cheat row starts without a suggestion');
        assert.equal(await page.locator('[data-watch-toggle]').isVisible(), false, 'the pause toggle belongs to computer vs computer only');
        assert.equal(await page.locator('[data-mode] option[value="watch"]').count(), 1, 'the mode select offers computer vs computer');

        /* The mode select lives in the settings panel, which starts folded. */
        await page.locator('[data-settings]').evaluate(node => { node.open = true; });
        await page.locator('[data-mode]').selectOption('watch');
        await page.waitForTimeout(400);
        const engine = `${words['desktop.chess_opponent_computer']} · ${words['desktop.chess_strength']} 8`;
        assert.equal(await plateName('top'), engine, 'the top plate is the engine in computer vs computer');
        assert.equal(await plateName('bottom'), engine, 'the bottom plate is the engine in computer vs computer');
        assert.equal(await page.locator('[data-watch-toggle]').isVisible(), true, 'computer vs computer offers the pause toggle');
        assert.equal(await page.locator('[data-resign]').isVisible(), false, 'nobody can resign a game of two engines');
        assert.equal(await page.locator('[data-draw]').isVisible(), false, 'nobody can offer a draw in a game of two engines');
        assert.equal(await page.locator('[data-hint]').isVisible(), false, 'the hint steps aside for the cheat button');
        const watchedSquare = page.locator('svg.cm-chessboard g.board rect[data-square="e2"]');
        assert.equal(await watchedSquare.getAttribute('aria-disabled'), 'true', 'the engines own the board');
        await watchedSquare.focus();
        await page.keyboard.press('Enter');
        assert.equal(await watchedSquare.getAttribute('aria-pressed'), 'false');
        // A physical pointer can still land on the square while assistive activation is disabled.
        const target = await watchedSquare.boundingBox();
        await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
        await page.waitForTimeout(250);
        assert.equal(await page.locator('.marker-circle-primary').count(), 0, 'the board takes no hand moves while the engines play');

        await page.locator('[data-watch-toggle]').click();
        assert.equal(await page.locator('[data-watch-toggle]').getAttribute('aria-pressed'), 'true', 'the pause toggle presses');
        assert.equal(await page.locator('[data-watch-toggle] [data-watch-label]').textContent(), words['desktop.chess_watch_resume'], 'a paused game offers to resume');
        /* The status says so once a search that was already running has settled. */
        await page.waitForFunction(label => document.querySelector('.vd-chess-status-label').textContent === label, words['desktop.chess_watch_paused'], {timeout: 25000});

        await page.locator('[data-mode]').selectOption('computer');
        await page.waitForTimeout(400);
        assert.equal(await page.locator('[data-watch-toggle]').isVisible(), false, 'leaving computer vs computer hides the pause toggle again');
        assert.equal(await page.locator('[data-resign]').isVisible(), true, 'a game against the engine can be resigned again');
        assert.equal(errors.length, 0, `chess page errors: ${errors.join(' | ')}`);
        await page.close();
    }
    console.log('Chess browser: sidebar fits, panels stay exclusive, plates and rim follow the board, captures fill the trays, 2D square, 3D wide board, the victory cheer, computer vs computer and the cheat button passed.');
} finally {
    await browser.close();
    server.close();
}
