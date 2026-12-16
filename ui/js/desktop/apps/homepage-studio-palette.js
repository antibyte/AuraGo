/* The element palette of the builder: icon tiles that insert on click and start a drag on pointerdown. */
(function () {
    'use strict';
    const icons = {
        nav: 'menu', hero: 'layout-dashboard', split: 'panel-left', columns: 'columns-2', thirds: 'kanban', banner: 'megaphone', footer: 'equal',
        heading: 'heading', text: 'text-align-start', quote: 'quote', list: 'list', steps: 'list-ordered', button: 'mouse-pointer', divider: 'minus', space: 'expand',
        image: 'image', gallery: 'grid-3x3', feature: 'component', price: 'tag', stat: 'chart-bar', faq: 'circle-question-mark', contact: 'mail',
        free: 'app-window', shape: 'shapes', icon: 'sparkles'
    };

    function create(ed) {
        const { B, Ic, label, q, all, shell, signal } = ed;
        const esc = B.esc;
        const idle = () => ed.canEdit() && !ed.media?.active();
        function render() {
            q('.hpb-palette').innerHTML = Object.entries(B.groups).map(([group, types]) =>
                `<section><h4>${esc(label(group))}</h4><div>` + types.map(type => {
                    const mark = Ic.has(icons[type]) ? Ic.svg(icons[type], { size: 22, stroke: 1.6 }) : '';
                    return `<button type="button" data-type="${type}" title="${esc(label(type))}">${mark}<span class="hpb-tl">${esc(label(type))}</span></button>`;
                }).join('') + '</div></section>').join('');
        }
        function filter(text) {
            const value = text.toLocaleLowerCase().trim();
            all('.hpb-palette [data-type]').forEach(tile => { tile.hidden = !tile.textContent.toLocaleLowerCase().includes(value); });
            all('.hpb-palette section').forEach(section => { section.hidden = !section.querySelector('button:not([hidden])'); });
        }
        const isSection = type => B.sectionTypes.includes(type);
        shell.addEventListener('click', e => {
            const tile = e.target.closest('.hpb-palette [data-type]');
            if (!tile || tile.disabled || ed.busy || ed.drag?.consumeClick() || !ed.arrange) return;
            ed.arrange.insert([ed.arrange.make(tile.dataset.type)], { section: isSection(tile.dataset.type) });
            if (shell.dataset.panel) ed.act('blocks');
        }, { signal });
        shell.addEventListener('pointerdown', e => {
            const tile = e.target.closest('.hpb-palette [data-type]');
            if (!tile || e.button !== 0 || !idle() || !ed.arrange) return;
            const type = tile.dataset.type;
            ed.drag?.startPalette(e, () => ({ from: 'new', blocks: [ed.arrange.make(type)], section: isSection(type) }));
        }, { signal });
        render();
        return { render, filter };
    }

    window.HomepageStudioPalette = { create, icons };
})();
