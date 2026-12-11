/* Beyond Robinson log: the HUD, the log with thoughts and actions, the tool list and the map legend. DOM. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const core = BY.core;
    const el = core.el;
    const TERRAIN_NAMES = Object.freeze(['deep_water', 'shallow_water', 'sand', 'grass', 'jungle', 'rock', 'cliff', 'spring', 'mountain']);
    const MAX_LOG_ITEMS = 300;
    const MAX_JOURNAL_ITEMS = 60;

    // The tool errors of the server, grouped for the log.
    const ERROR_GROUP = Object.freeze({
        unknown_tool: 'unknown', unknown_object: 'unknown', unknown_target: 'unknown', bad_args: 'unknown',
        unreachable: 'unreachable', too_far: 'unreachable', bad_terrain: 'unreachable',
        hand_full: 'hand', not_carried: 'hand', already_carried: 'hand',
        stacked: 'stack', stack_full: 'stack', same_object: 'stack', bad_target: 'stack', no_target: 'stack',
        no_recipe: 'recipe', no_materials: 'recipe', not_wood_pile: 'recipe', no_water: 'recipe', not_edible: 'recipe',
        crab_alive: 'recipe', not_drinkable: 'recipe', no_tool: 'recipe',
        already_dug: 'terrain', already_foraged: 'forage', not_burning: 'fire', no_fire: 'fire'
    });

    function errorText(T, code) {
        const group = Object.prototype.hasOwnProperty.call(ERROR_GROUP, code) ? ERROR_GROUP[code] : 'unknown';
        return T.pick('desktop.beyond_err_', group);
    }

    // One fact of an action as a sentence; '' for a kind the log does not show. The server sends the
    // kinds the world itself produces (internal/beyond/robinson/reactions.go) and the tool facts.
    function factText(T, f) {
        if (!core.isObj(f) || typeof f.kind !== 'string') return '';
        const n = Number(f.n) || 0;
        switch (f.kind) {
            case 'ready':
                return T.t('desktop.beyond_camp_ready', { name: T.pick('desktop.beyond_build_', f.type) });
            case 'weather':
                return T.t('desktop.beyond_fact_weather', { weather: T.pick('desktop.beyond_weather_', f.type), wind: n });
            case 'phase':
                return T.t('desktop.beyond_fact_phase', { phase: T.pick('desktop.beyond_phase_', f.type) });
            case 'temperature':
                return T.t('desktop.beyond_fact_temperature', { level: (n > 0 ? '+' : '') + String(n) });
            case 'reaction':
                return T.pick('desktop.beyond_reaction_', f.type);
            case 'death':
                // The cause of the death of the agent (internal/beyond/robinson/death.go).
                return T.pick('desktop.beyond_death_', f.type);
            default:
                return '';
        }
    }

    function argsText(args) {
        if (!core.isObj(args)) return '';
        const parts = [];
        Object.keys(args).forEach(function (k) {
            const v = args[k];
            if (v === undefined || v === null) return;
            parts.push(k + '=' + String(v));
        });
        return parts.join(', ');
    }

    // The action of the agent in plain text: "gräbt ein Loch", "macht Feuer". The name of a thing is
    // the name of the object or of the structure it is; what is unknown is named in general.
    function actionText(T, data) {
        if (!core.isObj(data)) return '';
        const tool = String(data.tool || '');
        if (!tool) return '';
        const args = core.isObj(data.args) ? data.args : {};
        const nameOf = function (type) {
            if (!type) return '';
            const object = T.pick('desktop.beyond_obj_', type);
            if (object) return object;
            return T.pick('desktop.beyond_build_', type);
        };
        const vars = {
            object: nameOf(String(data.subject || '')),
            target: nameOf(String(data.target || '')),
            x: String(Number(args.x) || 0),
            y: String(Number(args.y) || 0),
            minutes: String(Number(args.minutes) || 0)
        };
        if (!vars.object) vars.object = T.t('desktop.beyond_robinson_something');
        if (!vars.target) vars.target = T.t('desktop.beyond_robinson_something');
        // What the agent made is in the facts of the step.
        if (tool === 'craft') {
            core.asArray(data.facts).forEach(function (f) {
                if (!core.isObj(f) || f.kind !== 'crafted' || typeof f.type !== 'string') return;
                vars.object = nameOf(f.type) || vars.object;
            });
        }
        // The lighter with the use tool is the fire.
        if (tool === 'use' && args.object_id !== undefined && args.object_id !== null && Number(args.object_id) === 0) {
            return T.t('desktop.beyond_action_light_fire');
        }
        return T.pick('desktop.beyond_action_', tool, vars);
    }

    // ---- HUD ------------------------------------------------------------------
    function createHud(session, handlers) {
        const T = session.T;
        const node = el('div', 'by-hud');
        const clockBox = el('div', 'by-hud-clock');
        const day = el('span', 'by-hud-day');
        const time = el('span', 'by-hud-time');
        const night = el('span', 'by-hud-night', T.t('desktop.beyond_robinson_night'));
        clockBox.appendChild(day);
        clockBox.appendChild(time);
        clockBox.appendChild(night);
        node.appendChild(clockBox);

        // The weather, the felt temperature and what the agent suffers from, as plain text chips.
        const conditions = el('div', 'by-hud-conditions');
        const phaseChip = el('span', 'by-chip by-chip-phase');
        const weatherChip = el('span', 'by-chip by-chip-weather');
        const forecastChip = el('span', 'by-chip by-chip-forecast');
        const tempChip = el('span', 'by-chip by-chip-temp');
        const statusChip = el('span', 'by-chip by-chip-status');
        conditions.appendChild(phaseChip);
        conditions.appendChild(weatherChip);
        conditions.appendChild(forecastChip);
        conditions.appendChild(tempChip);
        conditions.appendChild(statusChip);
        node.appendChild(conditions);

        const vitals = el('div', 'by-hud-vitals');
        const bars = {};
        ['hunger', 'thirst', 'energy', 'health'].forEach(function (name) {
            const box = el('div', 'by-vital');
            box.dataset.vital = name;
            const label = el('span', 'by-vital-label', T.t('desktop.beyond_robinson_' + name));
            const bar = el('span', 'by-vital-bar');
            bar.setAttribute('role', 'meter');
            bar.setAttribute('aria-label', label.textContent);
            bar.setAttribute('aria-valuemin', '0');
            bar.setAttribute('aria-valuemax', '100');
            const fill = el('i', 'by-vital-fill');
            bar.appendChild(fill);
            const value = el('span', 'by-vital-value');
            box.appendChild(label);
            box.appendChild(bar);
            box.appendChild(value);
            vitals.appendChild(box);
            bars[name] = { fill: fill, value: value };
        });
        node.appendChild(vitals);

        const hand = el('div', 'by-hud-hand');
        hand.appendChild(el('span', 'by-hud-hand-label', T.t('desktop.beyond_robinson_hand')));
        const handItems = el('span', 'by-hud-hand-items');
        hand.appendChild(handItems);
        node.appendChild(hand);

        // The steps of the run and the button that fills them up.
        const stepsBox = el('div', 'by-hud-steps');
        const stepsValue = el('span', 'by-hud-steps-value');
        const refill = el('button', 'by-btn by-btn-small', T.t('desktop.beyond_robinson_refill'));
        refill.type = 'button';
        refill.addEventListener('click', function () {
            if (handlers && typeof handlers.onRefill === 'function') handlers.onRefill();
        });
        stepsBox.appendChild(stepsValue);
        stepsBox.appendChild(refill);
        node.appendChild(stepsBox);

        function update(world, run) {
            if (!world) return;
            day.textContent = T.t('desktop.beyond_robinson_day', { day: world.clock.day });
            time.textContent = core.clock(world.clock.minutes);
            night.hidden = !BY.robinsonWorld.isNight(world.clock);
            const phaseName = T.pick('desktop.beyond_phase_', world.phase);
            const tideName = T.pick('desktop.beyond_tide_', world.tide);
            phaseChip.textContent = [phaseName, tideName].filter(Boolean).join(' · ');
            phaseChip.hidden = phaseChip.textContent === '';
            const wx = world.weather || {};
            const wind = Number(wx.wind) || 0;
            const weatherName = T.pick('desktop.beyond_weather_', wx.kind);
            weatherChip.textContent = weatherName + (wind > 0 ? ' · ' + T.t('desktop.beyond_robinson_wind', { wind: wind }) : '');
            weatherChip.dataset.kind = wx.kind || 'clear';
            if (wx.next_kind && wx.next_kind !== wx.kind) {
                forecastChip.textContent = T.t('desktop.beyond_robinson_forecast', { weather: T.pick('desktop.beyond_weather_', wx.next_kind) });
                forecastChip.hidden = false;
            } else {
                forecastChip.hidden = true;
            }
            const felt = Number(world.agent.felt) || 0;
            tempChip.textContent = T.t('desktop.beyond_robinson_temp', { temp: Math.round(Number(world.agent.temp) || 0) }) +
                (felt !== 0 ? ' · ' + T.t(felt < 0 ? 'desktop.beyond_robinson_cold' : 'desktop.beyond_robinson_heat', { level: Math.abs(felt) }) : '');
            tempChip.dataset.level = (felt > 0 ? '+' : '') + String(felt);
            const conditions = core.asArray(world.agent.status).map(function (s) {
                const hours = Math.max(1, Math.ceil((Number(s.minutes) || 0) / 60));
                return T.pick('desktop.beyond_status_', s.kind) + ' ' + T.t('desktop.beyond_robinson_hours', { hours: hours });
            });
            statusChip.textContent = conditions.join(' · ');
            statusChip.hidden = conditions.length === 0;
            const v = world.agent.vitals;
            ['hunger', 'thirst', 'energy', 'health'].forEach(function (name) {
                const value = core.clamp(Math.round(v[name] || 0), 0, 100);
                bars[name].fill.style.width = value + '%';
                bars[name].fill.parentNode.setAttribute('aria-valuenow', String(value));
                bars[name].value.textContent = String(value);
                bars[name].fill.parentNode.parentNode.classList.toggle('is-low', value <= 25);
            });
            const names = core.asArray(world.agent.hand).map(function (id) {
                const o = world.objects.get(id);
                return o ? (T.pick('desktop.beyond_obj_', o.type) || o.type) : '';
            }).filter(Boolean);
            handItems.textContent = names.length ? names.join(', ') : T.t('desktop.beyond_robinson_hand_empty');
            // The steps of the run: how many it has taken and how many it may take.
            const steps = run && Number.isFinite(run.steps) ? run.steps : null;
            const budget = run && Number.isFinite(run.budget) ? run.budget : null;
            stepsBox.hidden = steps === null;
            if (steps !== null) {
                stepsValue.textContent = T.t('desktop.beyond_robinson_steps_count', { steps: steps, budget: budget === null ? steps : budget });
            }
            refill.disabled = !(run && run.canRefill);
        }

        return { node: node, update: update };
    }

    // ---- sidebar --------------------------------------------------------------
    function createWorkshop(T, focusTile) {
        const panel = el('div', 'by-workshop');
        panel.hidden = true;
        const stations = el('div', 'by-stations');
        const list = el('ul', 'by-recipes');
        const icons = new Map();
        panel.append(stations, el('p', 'by-shop-hint', T.t('desktop.beyond_shop_stock')), list);
        let last = null;

        function ingredient(name, count, needed) {
            const chip = el('span', 'by-material', name + ' ' + count + '/' + needed);
            chip.classList.toggle('is-enough', count >= needed);
            return chip;
        }

        function recipeIcon(name) {
            if (icons.has(name)) return icons.get(name);
            const icon = el('canvas', 'by-recipe-icon');
            icon.width = icon.height = 96;
            icon.setAttribute('aria-hidden', 'true');
            const art = BY.art;
            const sprite = BY.robinsonRender.itemSprite(name === 'cairn' ? 'stone' : name);
            if (sprite) art.load().then(function () {
                art.drawSpriteCentered(icon.getContext('2d'), sprite.id, sprite.frame, 48, 48, 96, 0);
            });
            icons.set(name, icon);
            return icon;
        }

        function update(world) {
            if (!world) {
                last = null;
                return;
            }
            if (panel.hidden || last === world.workshop) return;
            const top = last ? panel.scrollTop : 0;
            last = world.workshop;
            const stock = last.stock || {};
            const ready = last.ready || {};
            const blocked = last.blocked || {};
            const focused = stations.contains(root.document.activeElement) ? root.document.activeElement.dataset.station : '';
            core.clear(stations);
            world.structures.forEach(function (s) {
                if (!s.goal && s.kind !== 'rain_catcher') return;
                const ratio = s.goal ? (Number(s.progress) || 0) / s.goal : (Number(s.water) || 0) / 30;
                const label = T.pick('desktop.beyond_build_', s.kind);
                const title = ratio >= 1 ? T.t('desktop.beyond_camp_ready', { name: label }) : label;
                const row = el('button', 'by-station');
                row.type = 'button';
                row.dataset.station = String(s.id);
                row.classList.toggle('is-ready', ratio >= 1);
                row.append(el('span', '', title + ' · ' + s.x + ', ' + s.y), el('strong', '', Math.floor(100 * ratio) + '%'));
                row.style.setProperty('--by-production', 100 * ratio + '%');
                row.addEventListener('click', function () { focusTile(s.x, s.y); });
                stations.appendChild(row);
                if (row.dataset.station === focused) row.focus({ preventScroll: true });
            });
            const ranked = world.recipes.map(function (recipe) {
                const names = Object.keys(recipe.needs);
                const missing = names.reduce(function (sum, key) {
                    return sum + Math.max(0, recipe.needs[key] - (stock[key] || 0));
                }, 0);
                return { recipe: recipe, missing: missing + (blocked[recipe.name] ? 1 : 0) };
            });
            ranked.sort(function (a, b) { return a.missing - b.missing; });
            core.clear(list);
            ranked.forEach(function (entry) {
                const r = entry.recipe;
                const item = el('li', 'by-recipe');
                item.dataset.recipe = r.name;
                const title = T.pick(r.structure ? 'desktop.beyond_build_' : 'desktop.beyond_obj_', r.name);
                const head = el('div', 'by-recipe-head');
                head.append(el('strong', '', title), el('span', '', T.t('desktop.beyond_robinson_minutes', { minutes: r.minutes })));
                if (ready[r.name]) {
                    item.classList.add('is-ready');
                    head.prepend(el('span', 'by-can-make', '✓'));
                    head.setAttribute('aria-label', T.t('desktop.beyond_camp_ready', { name: title }));
                }
                const parts = el('div', 'by-materials');
                Object.keys(r.needs).forEach(function (key) {
                    parts.appendChild(ingredient(T.pick('desktop.beyond_obj_', key), stock[key] || 0, r.needs[key]));
                });
                const info = el('div', 'by-recipe-info');
                info.append(head, parts);
                const nutrition = [];
                if (r.hunger) nutrition.push(T.t('desktop.beyond_robinson_hunger') + ' +' + r.hunger);
                if (r.thirst) nutrition.push(T.t('desktop.beyond_robinson_thirst') + ' +' + r.thirst);
                const benefit = nutrition.join(' · ') || T.pick('desktop.beyond_shop_', r.name);
                if (benefit) info.appendChild(el('span', 'by-benefit', benefit));
                const problem = blocked[r.name];
                let hint = '';
                if (problem === 'no_fire') hint = T.t('desktop.beyond_err_fire');
                if (problem === 'no_tool') hint = T.t('desktop.beyond_robinson_hand') + ' · ' + T.pick('desktop.beyond_obj_', r.tool);
                if (problem === 'bad_target') hint = T.t('desktop.beyond_shop_occupied');
                if (problem === 'bad_terrain') {
                    hint = T.t('desktop.beyond_shop_land');
                    if (r.name === 'fish_trap') hint = T.t('desktop.beyond_shop_coast');
                    if (r.name === 'garden') hint = T.t('desktop.beyond_terrain_grass') + ' / ' + T.t('desktop.beyond_terrain_jungle');
                }
                if (hint) info.appendChild(el('span', 'by-recipe-hint', hint));
                item.append(recipeIcon(r.name), info);
                list.appendChild(item);
            });
            panel.scrollTop = top;
        }
        return { panel: panel, update: update };
    }

    function createLog(session, focusTile) {
        const T = session.T;
        const node = el('aside', 'by-side');

        const journalBox = el('section', 'by-side-box by-side-journal');
        const tabs = el('div', 'by-side-tabs');
        const diary = el('button', 'by-side-title', T.t('desktop.beyond_robinson_journal'));
        const craft = el('button', 'by-shop-tab', T.t('desktop.beyond_shop'));
        diary.type = craft.type = 'button';
        const count = el('span', 'by-shop-count');
        craft.appendChild(count);
        tabs.append(diary, craft);
        journalBox.appendChild(tabs);
        const intro = el('div', 'by-intro');
        const portrait = el('canvas', 'by-castaway');
        portrait.width = portrait.height = 192;
        portrait.setAttribute('aria-hidden', 'true');
        BY.art.load().then(function () {
            BY.art.drawSpriteCentered(portrait.getContext('2d'), 'agent', BY.art.agentFrame('down', 0), 96, 96, 175, 0);
        });
        intro.append(portrait, el('p', '', T.t('desktop.beyond_shop_intro')));
        journalBox.appendChild(intro);
        const workshop = createWorkshop(T, focusTile);
        let current = null;
        const journal = el('ul', 'by-journal');
        const journalEmpty = el('p', 'by-hint', T.t('desktop.beyond_robinson_empty_journal'));
        journalBox.appendChild(journalEmpty);
        journalBox.appendChild(journal);
        journalBox.appendChild(workshop.panel);
        node.appendChild(journalBox);

        function showWorkshop(open) {
            diary.setAttribute('aria-pressed', String(!open));
            craft.setAttribute('aria-pressed', String(open));
            workshop.panel.hidden = !open;
            journal.hidden = open;
            journalEmpty.hidden = !current || open || !!journal.childNodes.length;
            if (open) workshop.update(current);
            else journal.scrollTop = journal.scrollHeight;
        }
        diary.addEventListener('click', function () { showWorkshop(false); });
        craft.addEventListener('click', function () { showWorkshop(true); });
        function update(world) {
            if (!current && world) journalEmpty.hidden = !!journal.childNodes.length;
            current = world;
            intro.hidden = !!world;
            craft.hidden = !world || !world.recipes.length;
            if (craft.hidden) {
                workshop.update(null);
                showWorkshop(false);
                return;
            }
            count.textContent = String(Object.keys(world.workshop.ready || {}).length);
            workshop.update(world);
        }
        update(null);

        const logBox = el('section', 'by-side-box by-side-log');
        const list = el('ul', 'by-log');
        const empty = el('p', 'by-hint', T.t('desktop.beyond_robinson_empty_log'));
        // The log of the actions is folded: the diary above it carries the thoughts.
        const logBody = fold(logBox, T.t('desktop.beyond_robinson_log'));
        logBody.appendChild(empty);
        logBody.appendChild(list);
        node.appendChild(logBox);

        // A panel of the sidebar that is folded by default: its title is a button that shows and hides the body.
        function fold(box, title) {
            const head = el('button', 'by-side-toggle', title);
            head.type = 'button';
            head.setAttribute('aria-expanded', 'false');
            const body = el('div', 'by-side-body');
            body.hidden = true;
            head.addEventListener('click', function () {
                const open = head.getAttribute('aria-expanded') !== 'true';
                head.setAttribute('aria-expanded', open ? 'true' : 'false');
                body.hidden = !open;
            });
            box.appendChild(head);
            box.appendChild(body);
            return body;
        }

        const toolBox = el('section', 'by-side-box');
        const tools = el('ul', 'by-tools');
        fold(toolBox, T.t('desktop.beyond_robinson_tools')).appendChild(tools);
        node.appendChild(toolBox);

        const legendBox = el('section', 'by-side-box');
        const legendBody = fold(legendBox, T.t('desktop.beyond_robinson_legend'));
        const legend = el('ul', 'by-legend');
        TERRAIN_NAMES.forEach(function (name, index) {
            const item = el('li', 'by-legend-item');
            const swatch = el('span', 'by-legend-swatch');
            swatch.style.background = BY.robinsonRender.BASE[index] || '#888';
            item.appendChild(swatch);
            item.appendChild(el('span', 'by-legend-label', T.pick('desktop.beyond_terrain_', name)));
            legend.appendChild(item);
        });
        legendBody.appendChild(legend);
        const places = el('ul', 'by-places');
        legendBody.appendChild(places);
        node.appendChild(legendBox);

        // The diary entry of the thought that has no action yet: the action of the same step joins it.
        let pending = null;

        // The diary keeps the last entries only.
        function trimJournal(follow) {
            while (journal.childNodes.length > MAX_JOURNAL_ITEMS) journal.removeChild(journal.firstChild);
            if (follow) journal.scrollTop = journal.scrollHeight;
        }

        function addEvent(ev) {
            const data = core.isObj(ev.data) ? ev.data : {};
            const follow = journal.scrollHeight - journal.scrollTop - journal.clientHeight < 28;
            if (ev.type === 'thought') {
                // A thought belongs to the diary, not to the log of the actions.
                const item = el('li', 'by-journal-item');
                item.appendChild(el('p', 'by-journal-text', core.plain(data.text)));
                journal.appendChild(item);
                journalEmpty.hidden = true;
                trimJournal(follow);
                // The action of the same step joins this entry.
                pending = item;
                return;
            }
            if (ev.type !== 'action') return;
            // What the agent did belongs to the diary as well, in plain text.
            if (data.ok === true) {
                const text = actionText(T, data);
                if (text) {
                    const item = pending || el('li', 'by-journal-item');
                    const clock = data.world && data.world.clock;
                    if (clock) item.prepend(el('span', 'by-journal-time', core.clock(clock.minutes)));
                    item.appendChild(el('p', 'by-journal-action', text));
                    if (data.tool === 'craft') item.classList.add('is-craft');
                    core.asArray(data.facts).forEach(function (fact) {
                        if (fact && fact.kind === 'ready') item.appendChild(el('p', 'by-journal-ready', factText(T, fact)));
                    });
                    if (!pending) {
                        journal.appendChild(item);
                        journalEmpty.hidden = true;
                    }
                    trimJournal(follow);
                }
            }
            pending = null;
            const item = el('li', 'by-log-item by-log-action');
            item.classList.toggle('is-failed', data.ok !== true);
            item.appendChild(el('span', 'by-log-kind', T.t('desktop.beyond_robinson_action')));
            const tool = el('code', 'by-log-tool', String(data.tool || '') + '(' + argsText(data.args) + ')');
            item.appendChild(tool);
            const result = el('span', 'by-log-result');
            result.appendChild(el('span', 'by-log-ok', data.ok === true ? T.t('desktop.beyond_robinson_ok') : T.t('desktop.beyond_robinson_failed')));
            result.appendChild(el('span', 'by-log-minutes', T.t('desktop.beyond_robinson_minutes', { minutes: Number(data.minutes) || 0 })));
            item.appendChild(result);
            if (data.ok !== true && typeof data.error === 'string' && data.error !== '') {
                item.appendChild(el('span', 'by-log-error', errorText(T, data.error)));
            }
            const ignored = Number(data.ignored) || 0;
            if (ignored > 0) item.appendChild(el('span', 'by-log-ignored', T.t('desktop.beyond_robinson_ignored', { count: ignored })));
            // What the world did to the agent while the step ran.
            const facts = el('ul', 'by-log-facts');
            core.asArray(data.facts).forEach(function (f) {
                const text = factText(T, f);
                if (!text) return;
                const item2 = el('li', 'by-log-fact', text);
                // What the world did to the agent stands out from what the agent did.
                if (core.isObj(f) && f.kind === 'reaction') item2.classList.add('by-log-fact-reaction');
                facts.appendChild(item2);
            });
            if (facts.childNodes.length) item.appendChild(facts);
            list.appendChild(item);
            empty.hidden = true;
            while (list.childNodes.length > MAX_LOG_ITEMS) list.removeChild(list.firstChild);
            list.scrollTop = list.scrollHeight;
        }

        function rebuild(events) {
            core.clear(list);
            core.clear(journal);
            pending = null;
            empty.hidden = false;
            journalEmpty.hidden = !workshop.panel.hidden;
            core.asArray(events).forEach(addEvent);
        }

        function setTools(list2) {
            core.clear(tools);
            core.asArray(list2).forEach(function (tool) {
                if (!core.isObj(tool) || typeof tool.name !== 'string') return;
                const item = el('li', 'by-tool');
                item.appendChild(el('code', 'by-tool-name', tool.name + '(' + core.asArray(tool.params).join(', ') + ')'));
                const label = T.pick('desktop.beyond_tool_', tool.name);
                if (label) item.appendChild(el('span', 'by-tool-label', label));
                tools.appendChild(item);
            });
        }

        function setPlaces(list3) {
            core.clear(places);
            core.asArray(list3).forEach(function (place) {
                if (!core.isObj(place) || typeof place.id !== 'string') return;
                const item = el('li', 'by-place');
                item.appendChild(el('span', 'by-place-name', T.pick('desktop.beyond_place_', place.id)));
                item.appendChild(el('span', 'by-place-pos', Number(place.x) + ', ' + Number(place.y)));
                places.appendChild(item);
            });
        }

        return { node: node, update: update, addEvent: addEvent, rebuild: rebuild, setTools: setTools, setPlaces: setPlaces };
    }

    BY.robinsonLog = { createHud: createHud, createLog: createLog, errorText: errorText, factText: factText };
})(typeof window !== 'undefined' ? window : globalThis);
