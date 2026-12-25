    // The scroll bar of a comparison, with the changes of both sides in it: on the left the lines that are gone, on the right the
    // new ones. A press on a mark goes to the change. A patch has both kinds of lines in its text: there every item of the list has
    // a tone, and above() is the height of what stands over the text in the same scroller.

    const DIFF_OVERVIEW_MS = 120;
    const DIFF_OVERVIEW_NEAR = 2; // pixels

    function mountDiffOverview(body, { view, scroller, shown, go, above = () => 0 }) {
        const strip = diffElement('cs-diff-overview');
        strip.setAttribute('aria-hidden', 'true');
        const marks = ['del', 'add'].map(tone => {
            const mark = document.createElement('i');
            mark.dataset.csTone = tone;
            strip.append(mark);
            return mark;
        });
        const thumb = document.createElement('b');
        strip.append(thumb);
        body.append(strip);
        let places = [];
        let timer = 0;
        let frame = 0;

        function draw() {
            clearTimeout(timer);
            timer = setTimeout(bind(drawNow), DIFF_OVERVIEW_MS);
        }

        function drawNow() {
            const now = shown();
            const height = strip.clientHeight;
            const total = scroller.scrollHeight;
            if (!now || !height || !view.dom.isConnected) return;
            strip.classList.toggle('is-still', total <= scroller.clientHeight + 1);
            const scale = Math.min(1, height / Math.max(1, total));
            const { doc } = view.state;
            const start = above() + view.documentPadding.top;
            const topOf = line => start + (line >= doc.lines ? view.lineBlockAt(doc.length).bottom : view.lineBlockAt(doc.line(line + 1).from).top);
            places = [];
            const paths = [[], []];
            let last = [null, null];
            now.list.forEach(change => {
                const rows = Math.max(change.a1 - change.a0, change.b1 - change.b0);
                const top = topOf(change.b0) * scale;
                const bottom = Math.max(top + 2, topOf(change.b1) * scale, top + (change.b0 === change.b1 ? rows * now.rowHeight * scale : 0));
                places.push([top, bottom, change]);
                (change.tone ? [change.tone === 'del', change.tone === 'add'] : [change.a1 > change.a0, change.b1 > change.b0]).forEach((has, side) => {
                    if (!has) return;
                    const [from, to] = [Math.round(top), Math.max(Math.round(top) + 2, Math.round(bottom))];
                    if (last[side] && from <= last[side][1] + 1) last[side][1] = Math.max(last[side][1], to);
                    else paths[side].push(last[side] = [from, to]);
                });
            });
            if (now.gone) paths.reverse(); // The only text is the one of a file that is deleted.
            marks.forEach((mark, side) => { mark.style.clipPath = `path("${paths[side].map(([from, to]) => `M0 ${from}h99v${to - from}h-99z`).join('') || 'M0 0z'}")`; });
            follow();
        }

        function follow() {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                const total = Math.max(1, scroller.scrollHeight);
                const height = strip.clientHeight;
                thumb.style.transform = `translateY(${Math.round(scroller.scrollTop / total * height)}px)`;
                thumb.style.height = Math.max(12, Math.round(scroller.clientHeight / total * height)) + 'px';
            });
        }

        // A press on a mark goes to its change, beside them the text follows the pointer like at a scroll bar.
        strip.addEventListener('pointerdown', bind(event => {
            if (event.button) return;
            event.preventDefault();
            const { top, height } = strip.getBoundingClientRect();
            const at = event.clientY - top;
            const near = places.find(([from, to]) => at >= from - DIFF_OVERVIEW_NEAR && at <= to + DIFF_OVERVIEW_NEAR);
            const total = scroller.scrollHeight;
            const start = scroller.scrollTop;
            const inside = at >= start / total * height && at <= (start + scroller.clientHeight) / total * height;
            if (near && !inside) {
                go(near[2]);
                return;
            }
            if (!inside) scroller.scrollTop = at / height * total - scroller.clientHeight / 2;
            const from = scroller.scrollTop;
            strip.setPointerCapture(event.pointerId);
            strip.classList.add('is-held');
            const move = next => { scroller.scrollTop = from + (next.clientY - event.clientY) / height * total; };
            const end = () => {
                strip.classList.remove('is-held');
                strip.removeEventListener('pointermove', move);
                strip.removeEventListener('lostpointercapture', end);
            };
            strip.addEventListener('pointermove', move);
            strip.addEventListener('lostpointercapture', end);
        }));
        strip.addEventListener('wheel', event => { scroller.scrollTop += event.deltaMode ? event.deltaY * 20 : event.deltaY; }, { passive: true });
        scroller.addEventListener('scroll', follow, { passive: true });
        const sizes = new ResizeObserver(() => draw());
        sizes.observe(strip);
        drawNow();
        return {
            draw,
            dispose() {
                clearTimeout(timer);
                cancelAnimationFrame(frame);
                sizes.disconnect();
                scroller.removeEventListener('scroll', follow);
                strip.remove();
            }
        };
    }
