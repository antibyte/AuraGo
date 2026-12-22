// The window tabs in the designer bar: one per window, with the close button, the tab menu and arrow keys. When they
// do not all fit, the strip scrolls, keeps the active tab in view and fades the cut edges.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const FADE = 40;

    // kit: activate(form) switches the window, focusCaption() opens its title field.
    function createDesignerTabs(core, strip, { activate, focusCaption }) {
        const word = key => core.word(key);
        const nodes = () => [...strip.querySelectorAll('[role=tab]')];
        const formOf = tab => core.forms()[nodes().indexOf(tab)];
        let shown = '';

        function fade() {
            const rest = strip.scrollWidth - strip.clientWidth - strip.scrollLeft;
            strip.style.setProperty('--fade-left', strip.scrollLeft > 1 ? FADE + 'px' : '0px');
            strip.style.setProperty('--fade-right', rest > 1 ? FADE + 'px' : '0px');
        }
        // Scrolls the strip alone; scrollIntoView would move the desktop along.
        function reveal() {
            const tab = strip.querySelector('[aria-selected="true"]');
            if (!tab) return;
            const close = strip.querySelector('[data-fd="removeWindow"]');
            const view = strip.getBoundingClientRect(), box = tab.getBoundingClientRect();
            const end = (close || tab).getBoundingClientRect().right;
            if (box.left < view.left + FADE) strip.scrollLeft -= view.left + FADE - box.left;
            else if (end > view.right - FADE) strip.scrollLeft += end - view.right + FADE;
            fade();
        }

        function render() {
            const list = core.forms(), tabs = nodes();
            while (tabs.length > list.length) tabs.pop().remove();
            while (tabs.length < list.length) {
                const tab = document.createElement('button');
                tab.type = 'button';
                tab.className = 'wb-fd-win';
                tab.setAttribute('role', 'tab');
                tab.innerHTML = '<i></i><span></span><small></small>';
                strip.append(tab);
                tabs.push(tab);
            }
            list.forEach((form, i) => {
                const tab = tabs[i], [, caption, small] = tab.children;
                const title = form.caption || form.name;
                if (caption.textContent !== title) caption.textContent = title;
                if (small.textContent !== form.name) small.textContent = form.name;
                tab.setAttribute('aria-selected', String(form === core.form));
                tab.tabIndex = form === core.form ? 0 : -1;
            });
            // A span, so the tabs stay the only buttons of the list; it sits right after the tab it closes.
            strip.querySelector('[data-fd="removeWindow"]:not(:focus)')?.remove();
            const at = list.indexOf(core.form);
            if (at > 0 && !strip.querySelector('[data-fd="removeWindow"]')) {
                const title = core.esc(word('removeWindow'));
                tabs[at].insertAdjacentHTML('afterend', '<span class="wb-fd-ib wb-fd-close" data-fd="removeWindow" role="button" ' +
                    'tabindex="0" title="' + title + '" aria-label="' + title + '">' + core.C.icon('close') + '</span>');
            }
            // Only a change of the tabs moves the strip; the user's own scrolling stays otherwise.
            const now = at + '/' + list.length + '/' + strip.scrollWidth;
            if (now !== shown) {
                shown = now;
                reveal();
            }
        }

        core.on(strip, 'click', event => {
            const tab = event.target.closest('[role=tab]');
            if (tab) activate(formOf(tab));
        });
        core.on(strip, 'contextmenu', event => {
            const tab = event.target.closest('[role=tab]');
            if (!tab || !core.model) return;
            event.preventDefault();
            event.stopPropagation();
            activate(formOf(tab));
            const r = tab.getBoundingClientRect();
            const command = (name, icon) => ({ label: word(name), icon, disabled: !core.can(name), action: () => core.run(name) });
            core.menu(event.clientX || r.left, event.clientY || r.bottom, [
                { label: word('editText'), icon: 'edit', action: focusCaption },
                command('fitContent', 'maximize'), { separator: true }, command('removeWindow', 'trash')
            ]);
        });
        core.on(strip, 'keydown', event => {
            if (event.target.dataset.fd === 'removeWindow' && (event.key === 'Enter' || event.key === ' ')) {
                event.preventDefault();
                core.run('removeWindow');
                return;
            }
            const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
            if (!step || event.target.getAttribute('role') !== 'tab') return;
            event.preventDefault();
            const list = core.forms();
            const next = (list.indexOf(core.form) + step + list.length) % list.length;
            activate(list[next]);
            nodes()[next].focus();
        });
        core.on(strip, 'wheel', event => {
            if (strip.scrollWidth <= strip.clientWidth) return;
            event.preventDefault();
            strip.scrollLeft += (event.deltaX || event.deltaY) * (event.deltaMode ? 16 : 1);
        }, { passive: false });
        core.on(strip, 'scroll', fade);
        const size = new ResizeObserver(reveal);
        size.observe(strip);

        return {
            render,
            dispose() { size.disconnect(); }
        };
    }

    IDE.createDesignerTabs = createDesignerTabs;
})();
