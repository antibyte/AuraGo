    // The status bar when it has less room than its words. Nothing in it is cut in the middle: first the right side says what it has in
    // its short form (short of registerStatusItem()), then the left side does, the longest first, and at last the name of the
    // branch gives way.
    //   fitStatus(bar)   after each drawing, and by itself when the bar gets another width. It measures only when a text has
    //                    another length, because the caret moves with every key

    function fitStatus(bar) {
        if (!bar.csFit) {
            bar.csFit = { drawn: '', width: 0 };
            const observer = new ResizeObserver(() => requestAnimationFrame(() => fitStatus(bar))); // Within the callback a new size would be reported at once.
            observer.observe(bar);
            registerDisposer(() => observer.disconnect());
        }
        const width = bar.clientWidth;
        const drawn = Array.from(bar.querySelectorAll('.cs-status-item'), item => `${item.dataset.statusItem} ${item.lastChild.textContent.length} ${(item.dataset.short || '').length}`).join('|');
        if (!width || (bar.csFit.drawn === drawn && bar.csFit.width === width)) return;
        Object.assign(bar.csFit, { drawn, width });
        const left = bar.firstChild;
        const items = Array.from(bar.querySelectorAll('.cs-status-item'));
        const fits = () => left.scrollWidth <= left.clientWidth + 1;
        const shorten = (list, short = true) => list.forEach(item => item.toggleAttribute('data-is-short', short));
        shorten(items, false);
        setAttribute(bar, 'data-tight', null);
        if (fits()) return;
        const canBe = items.filter(item => item.dataset.short !== undefined);
        shorten(canBe.filter(item => item.parentElement !== left));
        // The longest one gives the most room, so the others may keep their words.
        const length = item => item.lastChild.textContent.length - item.dataset.short.length;
        const longest = canBe.filter(item => item.parentElement === left).sort((a, b) => length(b) - length(a));
        while (!fits() && longest.length) shorten([longest.shift()]);
        if (!fits()) setAttribute(bar, 'data-tight', '');
    }
