    // Without word wrap a line can go on beyond the right edge of the pane, and nobody would know: three hundred blanks, and then
    // the part that matters. Lines that somebody shall take, or compare, have a sign at the edge where they go on. A press on it
    // moves the pane along.
    //
    //   edgeMarks(cm, rowsOf)    the extension. rowsOf(view) has the elements to look at, each of them one line
    //
    // The signs are no part of the text. They hang in the scrolled area, are measured together with everything else there, and only
    // while there are such lines.

    function edgeMarks(cm, rowsOf) {
        const range = document.createRange();
        // Those whose end lies beyond the edge: [{ top, height }] in the scrolled area.
        const read = view => {
            const rows = rowsOf(view);
            const { scrollDOM, scaleX, scaleY } = view;
            if (!rows.length || !scrollDOM.clientWidth) return { marks: [], left: 0 };
            const box = scrollDOM.getBoundingClientRect();
            const width = scrollDOM.clientWidth - minimapWidth(view);
            const marks = [];
            rows.forEach(row => {
                const { top, bottom, height } = row.getBoundingClientRect();
                if (bottom < box.top || top > box.bottom) return;
                range.selectNodeContents(row.querySelector('.cs-code-line') || row); // The row itself is as wide as the longest line.
                if (range.getBoundingClientRect().right > box.left + width * scaleX + 2) marks.push({ top: Math.round((top - box.top) / scaleY + scrollDOM.scrollTop), height: Math.round(height / scaleY) });
            });
            return { marks, left: width };
        };
        return cm.ViewPlugin.fromClass(class {
            constructor(view) {
                this.view = view;
                this.host = null;
                this.look = () => view.requestMeasure({ key: this, read: () => read(view), write: found => this.draw(found) });
                view.scrollDOM.addEventListener('scroll', this.look, { passive: true });
                this.look();
            }

            update(update) {
                if (this.host || update.geometryChanged || update.viewportChanged) this.look();
            }

            draw({ marks, left }) {
                const { scrollDOM } = this.view;
                if (!marks.length) {
                    if (this.host) this.host.remove();
                    this.host = null;
                    return;
                }
                if (!this.host) {
                    this.host = document.createElement('div');
                    this.host.className = 'cs-edges';
                    this.host.setAttribute('aria-hidden', 'true'); // The line itself is read as a whole.
                    this.host.addEventListener('mousedown', event => {
                        event.preventDefault();
                        event.stopPropagation();
                        scrollDOM.scrollLeft += scrollDOM.clientWidth / 2;
                    });
                    scrollDOM.prepend(this.host);
                }
                while (this.host.children.length > marks.length) this.host.lastChild.remove();
                marks.forEach(({ top, height }, index) => {
                    let sign = this.host.children[index];
                    if (!sign) {
                        sign = document.createElement('span');
                        sign.className = 'cs-edge';
                        sign.innerHTML = csIcon('chevron-right', 12);
                        sign.title = tr('codeStudio.lineGoesOn', 'The line goes on here');
                        this.host.append(sign);
                    }
                    const place = `translate(${left}px, ${top}px) translateX(-100%)`;
                    if (sign.style.transform !== place) sign.style.transform = place;
                    if (sign.style.height !== height + 'px') sign.style.height = height + 'px';
                });
            }

            destroy() {
                this.view.scrollDOM.removeEventListener('scroll', this.look);
                if (this.host) this.host.remove();
            }
        });
    }

    // The new rows of a proposal, the old ones of a change, and a suggestion while typing.
    registerEditorExtension('edge-marks', {
        order: 5,
        create: (_tab, cm) => edgeMarks(cm, ({ contentDOM }) => {
            const named = name => Array.from(contentDOM.getElementsByClassName(name));
            return [...named('cs-inline-row'), ...named('cs-peek-row'), ...named('cs-ghost').flatMap(ghost => (ghost.classList.contains('cs-ghost-lines') ? Array.from(ghost.children) : [ghost]))];
        })
    });
