(function () {
    'use strict';
    // The lower dock of the Arrange view: tabs Notes | Sound | Channel around the note editor. Stub of package F;
    // package A owns it. Sound and Channel are drawn by their modules, and only while they are on screen.
    const KEY = 'aurago:synth-studio:dock:1', TABS = ['notes', 'sound', 'channel'];

    function create(app) {
        const { root, find, tr, esc, icon, signal } = app;
        const view = { tab: 'notes', open: false };
        try {
            const saved = JSON.parse(localStorage.getItem(KEY));
            if (saved && TABS.includes(saved.tab)) { view.tab = saved.tab; view.open = saved.open === true; }
        } catch (_) { /* private mode */ }
        const save = () => { try { localStorage.setItem(KEY, JSON.stringify(view)); } catch (_) { /* private mode */ } };
        const names = { notes: 'notes', sound: 'dock_sound', channel: 'dock_channel' };
        let clipId = '', shown = true, changed = () => {};

        const element = document.createElement('section');
        element.className = 'ss-dock';
        element.dataset.dock = '';
        element.innerHTML = '<header class="ss-dock-head">' +
            '<div class="ss-seg" role="tablist" aria-label="' + esc(tr('dock')) + '">' + TABS.map(tab => '<button type="button" role="tab" id="ss-dock-tab-' + tab + '" data-dock-tab="' + tab + '" aria-controls="ss-dock-' + tab + '">' + esc(tr(names[tab])) + '</button>').join('') + '</div>' +
            '<span class="ss-dock-title"><i class="ss-dock-chip" aria-hidden="true"></i><b data-truncate></b><small></small></span>' +
            '<div class="ss-dock-tools" data-dock-tools></div>' +
            '<button type="button" class="ss-key is-icon is-small" data-dock-toggle></button></header>' +
            TABS.map(tab => '<div class="ss-dock-panel" role="tabpanel" id="ss-dock-' + tab + '" data-dock-panel="' + tab + '" aria-labelledby="ss-dock-tab-' + tab + '"></div>').join('');
        const panel = tab => element.querySelector('[data-dock-panel=' + tab + ']');
        panel('notes').innerHTML = '<div class="ss-empty ss-dock-empty">' + icon('pencil', 24) + '<p>' + esc(tr('dock_no_clip')) + '</p></div>';
        const quick = document.createElement('aside');
        quick.className = 'ss-quick-strip';
        quick.dataset.quickStrip = '';
        quick.setAttribute('aria-label', tr('quick_strip'));
        panel('sound').append(quick);

        const onScreen = tab => shown && view.open && view.tab === tab;

        function title() {
            const track = app.track(), clip = track?.clips.find(c => c.id === app.selection().clipId);
            const box = element.querySelector('.ss-dock-title');
            box.hidden = !track;
            if (!track) return;
            const index = app.project().tracks.indexOf(track), bar = 1920;
            box.style.setProperty('--ss-tint', app.trackColor(index));
            box.querySelector('b').textContent = clip ? clip.name : track.name;
            box.querySelector('b').title = clip ? clip.name : track.name;
            box.querySelector('small').textContent = clip ? tr('bar') + ' ' + (Math.floor(clip.start / bar) + 1) + '–' + Math.ceil((clip.start + clip.length) / bar) : '';
        }

        // Shows the state and draws the visible foreign panel.
        function render() {
            element.classList.toggle('is-open', view.open);
            element.dataset.tab = view.tab;
            element.querySelectorAll('[data-dock-tab]').forEach(b => {
                const on = b.dataset.dockTab === view.tab;
                b.setAttribute('aria-selected', String(on));
                b.tabIndex = on ? 0 : -1;
            });
            const toggle = element.querySelector('[data-dock-toggle]'), label = tr(view.open ? 'dock_collapse' : 'dock_expand');
            toggle.title = label;
            toggle.setAttribute('aria-label', label);
            toggle.setAttribute('aria-expanded', String(view.open));
            toggle.innerHTML = icon(view.open ? 'chevron-down' : 'chevron-up', 14);
            for (const tab of TABS) panel(tab).hidden = !(view.open && view.tab === tab);
            panel('notes').querySelector('.ss-dock-empty').hidden = !!clipId;
            quick.hidden = !(view.open && view.tab === 'sound');
            root.classList.toggle('ss-quick-open', onScreen('sound'));
            root.querySelectorAll('[data-action="quickStrip"]').forEach(b => b.setAttribute('aria-pressed', String(view.open && view.tab === 'sound')));
            title();
            if (onScreen('sound')) window.SynthStudioSound.quick(app, quick); else quick.textContent = '';
            if (onScreen('channel')) window.SynthStudioMixer.channel(app, panel('channel')); else panel('channel').textContent = '';
            app.upgrade(element);
        }

        function set(tab, open) {
            view.tab = TABS.includes(tab) ? tab : view.tab;
            view.open = !!open;
            render();
            save();
            changed();
        }

        element.addEventListener('click', e => {
            const tab = e.target.closest('[data-dock-tab]');
            if (tab) { set(tab.dataset.dockTab, true); return; }
            if (e.target.closest('[data-dock-toggle]')) set(view.tab, !view.open);
        }, { signal });
        element.querySelector('[role=tablist]').addEventListener('keydown', e => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault(); e.stopPropagation();
            const at = TABS.indexOf(view.tab);
            const next = e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : (at + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length;
            set(TABS[next], true);
            element.querySelector('[data-dock-tab=' + TABS[next] + ']').focus();
        }, { signal });

        return {
            element,
            panel,
            render,
            tab: () => view.tab,
            open: () => view.open,
            show: tab => set(tab, true),
            // The "quick sound" action: shows the Sound tab, a second press returns to the notes.
            toggle: tab => set(view.open && view.tab === tab ? 'notes' : tab, true),
            // A newly selected clip opens the dock; without a clip the note tab closes again.
            setClip(id) {
                if (id === clipId) return;
                clipId = id || '';
                if (clipId) view.open = true; else if (view.tab === 'notes') view.open = false;
                render();
                changed();
            },
            // Whether the Arrange view, and so the dock, is on screen.
            setShown(value) { if (value === shown) return; shown = value; render(); },
            onChange(fn) { changed = fn; },
            dispose() { find('[data-dock]')?.remove(); }
        };
    }

    window.SynthStudioDock = { create, TABS };
})();
