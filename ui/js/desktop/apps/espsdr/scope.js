// Shared MHz transform for the trace, waterfall, tuning gestures and WLAN markers.
(() => {
    'use strict';
    const E = globalThis.ESPDesktop;
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const colors = [[3,8,23], [18,31,81], [38,63,153], [30,139,181], [66,213,174],
        [217,237,103], [255,162,61], [255,244,228]];
    const palette = Array.from({ length: 256 }, (_, i) => {
        const t = i / 255 * (colors.length - 1), a = Math.min(colors.length - 2, Math.floor(t));
        return colors[a].map((v, j) => Math.round(v + (colors[a + 1][j] - v) * (t - a)));
    });
    function channels(c5) {
        const result = Array.from({ length: 14 }, (_, i) => [i + 1, i === 13 ? 2484 : 2412 + i * 5]);
        if (c5) for (const [first, last] of [[36,64], [100,144], [149,177]]) {
            for (let n = first; n <= last; n += 4) result.push([n, 5000 + 5 * n]);
        }
        return result;
    }

    function scope(ui, tune, signal) {
        const { spectrum, water, divider, charts } = ui;
        const graph = spectrum.getContext('2d'), fall = water.getContext('2d', { alpha: false });
        const pointers = new Map();
        let config, trace, peak, hover, anchor, row, scale = 1, offset = 0;
        let repaint = 0, dirty = true, fresh = 0, autoscaleAt = 0, ceiling = null;
        let tap, previousTap, split, ratio = 0.46;
        const history = [];
        const lower = () => +ui.floor.value;
        const range = () => +ui.range.value;
        const hz = f => config.frequency + (offset + f * scale - 0.5) * config.rate / 1e6;
        const position = (x, rect) => clamp((x - rect.left) / rect.width, 0, 1);
        const draw = (all = false) => {
            dirty ||= all;
            if (!repaint && !signal.aborted) repaint = requestAnimationFrame(paint);
        };
        function reset(next, preserve = false) {
            clearTimeout(tap);
            config = next;
            trace = peak = ceiling = hover = null;
            history.length = 0;
            fresh = autoscaleAt = 0;
            if (!preserve) { offset = 0; scale = 1; }
            ui.empty.hidden = false;
            ui.cursor.textContent = '';
            draw(true);
        }

        function feed(frame) {
            const { bins } = frame;
            if (!trace || trace.length !== bins.length) {
                trace = bins.slice();
                peak = bins.slice();
            }
            const a = +ui.average.value;
            for (let i = 0; i < bins.length; i++) {
                trace[i] = a ? 10 * Math.log10(a * 10 ** (trace[i] / 10) + (1 - a) * 10 ** (bins[i] / 10)) : bins[i];
                peak[i] = Math.max(peak[i], (frame.peak || bins)[i]);
            }
            history.unshift(bins);
            const limit = clamp(water.height, 256, 1024);
            if (history.length > limit) history.length = limit;
            fresh++;
            if (ui.auto.checked && performance.now() >= autoscaleAt) {
                autoscaleAt = performance.now() + 1000;
                const sorted = trace.slice().sort();
                ceiling = Math.max(ceiling === null ? -Infinity : ceiling - 2, sorted.at(-1));
                const floor = clamp(Math.round((sorted[Math.floor(sorted.length / 5)] - 10) / 5) * 5, -140, -40);
                const span = clamp(Math.ceil((ceiling + 5 - floor) / 10) * 10, 20, 120);
                if (floor !== lower() || span !== range()) {
                    ui.floor.value = floor;
                    ui.range.value = span;
                    dirty = true;
                }
            }
            ui.empty.hidden = true;
            draw();
        }
        function paintWater() {
            const w = water.width, h = water.height;
            if (!w || !h || (!fresh && !dirty)) return;
            if (dirty || fresh >= h) {
                fall.fillStyle = '#0c171d';
                fall.fillRect(0, 0, w, h);
            } else {
                fall.drawImage(water, 0, 0, w, h - fresh, 0, fresh, w, h - fresh);
            }
            const count = Math.min(dirty ? h : fresh, history.length, h);
            const base = lower(), gain = 255 / range();
            if (!row || row.width !== w) row = fall.createImageData(w, 1);
            for (let j = 0; j < count; j++) {
                const bins = history[j];
                const factor = scale * bins.length / w;
                let start = offset * bins.length;
                for (let x = 0; x < w; x++, start += factor) {
                    const b = Math.min(bins.length - 1, Math.floor(start));
                    let value = bins[b];
                    for (let k = b + 1; k < Math.floor(start + factor) && k < bins.length; k++) value = Math.max(value, bins[k]);
                    const rgb = palette[clamp(Math.round((value - base) * gain), 0, 255)];
                    const i = x * 4;
                    row.data[i] = rgb[0]; row.data[i + 1] = rgb[1]; row.data[i + 2] = rgb[2]; row.data[i + 3] = 255;
                }
                fall.putImageData(row, 0, j);
            }
            dirty = false;
            fresh = 0;
        }
        function paint() {
            repaint = 0;
            if (!config || !spectrum.width || !spectrum.height) return;
            const w = spectrum.clientWidth, h = spectrum.clientHeight - 24;
            if (w < 1 || h < 1) return;
            const f0 = hz(0), f1 = hz(1), span = f1 - f0;
            const top = lower() + range(), y = db => clamp((top - db) / range(), 0, 1) * h;
            graph.setTransform(spectrum.width / w, 0, 0, spectrum.height / (h + 24), 0, 0);
            graph.clearRect(0, 0, w, h + 24);
            graph.font = '11px ui-monospace, Consolas, monospace';
            function line(x1, y1, x2, y2, color) {
                graph.strokeStyle = color;
                graph.beginPath(); graph.moveTo(x1, y1); graph.lineTo(x2, y2); graph.stroke();
            }
            graph.textAlign = 'left';
            const divisions = h < 65 ? 1 : h < 120 ? 2 : 4;
            for (let i = 0; i <= divisions; i++) {
                const py = Math.round(i * h / divisions) + 0.5;
                line(0, py, w, py, '#ffffff15');
                graph.fillStyle = '#9babb0';
                graph.fillText(String(+(top - i * range() / divisions).toFixed(1)), 6, clamp(py - 5, 12, h - 4));
            }
            const unit = span * 99 / w, base = 10 ** Math.floor(Math.log10(unit));
            const step = [1,2,5,10].find(v => v * base >= unit) * base;
            graph.textAlign = 'center';
            for (let f = Math.ceil(f0 / step) * step; f < f1; f += step) {
                const px = Math.round((f - f0) * w / span) + 0.5;
                line(px, 0, px, h + 5, '#b9d1da26');
                if (px > 31 && px < w - 31) {
                    graph.fillStyle = '#b7c8ce';
                    graph.fillText(f.toFixed(step < 0.01 ? 4 : 3), px, h + 19);
                }
            }
            if (ui.channels.checked) {
                graph.setLineDash([3,5]);
                let previous = -100;
                for (const [channel, center] of channels(config.c5)) {
                    const x = (center - f0) * w / span;
                    if (x < 0 || x > w) continue;
                    line(x, 0, x, h, '#ffbe5559');
                    if (x > 40 && x - previous > 28 && x < w - 12) {
                        graph.fillStyle = '#ffcb79';
                        graph.fillText(channel, x, 14);
                        previous = x;
                    }
                }
                graph.setLineDash([]);
            }
            function plot(values, color, fill) {
                graph.beginPath();
                const start = Math.floor(values.length * offset);
                const end = Math.min(values.length - 1, Math.ceil(values.length * (offset + scale)));
                for (let i = start; i <= end; i++) {
                    const x = w * (i / values.length - offset) / scale;
                    graph.lineTo(x, y(values[i]));
                }
                graph.strokeStyle = color;
                graph.stroke();
                if (fill) {
                    const gradient = graph.createLinearGradient(0, 0, 0, h);
                    gradient.addColorStop(0, '#4ee98252');
                    gradient.addColorStop(1, '#4ee98204');
                    graph.lineTo(w, h); graph.lineTo(0, h);
                    graph.fillStyle = gradient;
                    graph.fill();
                }
            }
            if (trace) {
                if (ui.hold.checked) plot(peak, '#ffb755', false);
                plot(trace, '#61e98d', true);
            }
            const center = (config.tuned - f0) / span * w;
            graph.fillStyle = '#f6b750';
            graph.beginPath(); graph.moveTo(center - 5, h); graph.lineTo(center + 5, h);
            graph.lineTo(center, h + 7); graph.fill();
            if (hover != null) {
                const x = hover * w;
                line(x, 0, x, h, '#c6e4e6a8');
                const db = trace?.[clamp(Math.floor((offset + scale * hover) * trace.length), 0, trace.length - 1)];
                if (db != null) line(0, y(db), w, y(db), '#c6e4e650');
                ui.cursor.textContent = hz(hover).toFixed(5) + ' MHz' + (db == null ? '' : ' · ' + db.toFixed(1) + ' dBFS');
            }
            ui.floorText.textContent = lower() + ' dBFS';
            ui.rangeText.textContent = range() + ' dB';
            ui.scale.textContent = lower() + ' → ' + top + ' dBFS';
            ui.measure.textContent = f0.toFixed(3) + ' – ' + f1.toFixed(3) + ' MHz   ·   Δ ' + +span.toFixed(3) +
                ' MHz   ·   RBW ' + (1.44 * config.rate / config.fft / 1000).toFixed(2) + ' kHz   ·   FFT ' + config.fft;
            paintWater();
        }

        function zoom(f, next) {
            next = clamp(next, Math.max(16 / config.fft, 1 / 128), 1);
            offset = clamp(offset + f * (scale - next), 0, 1 - next);
            scale = next;
            draw(true);
        }
        for (const canvas of [water, spectrum]) {
            canvas.addEventListener('wheel', event => {
                if (!config) return;
                event.preventDefault();
                // Trackpad pinch arrives as ctrl+wheel with small deltas; zoom the plots instead of the page.
                const factor = event.ctrlKey ? Math.exp(event.deltaY * 0.01) : event.deltaY < 0 ? 0.8 : 1.25;
                zoom(position(event.clientX, canvas.getBoundingClientRect()), scale * factor);
            }, { passive: false, signal });
            canvas.addEventListener('pointerdown', event => {
                if (event.button !== 0 || !config) return;
                canvas.setPointerCapture(event.pointerId);
                pointers.set(event.pointerId, event.clientX);
                const [a, b] = pointers.values();
                anchor = { x: event.clientX, offset, scale, distance: Math.abs(b - a), moved: pointers.size > 1, excess: 0 };
            }, { signal });
            canvas.addEventListener('pointermove', event => {
                const rect = canvas.getBoundingClientRect();
                hover = position(event.clientX, rect);
                if (pointers.has(event.pointerId) && anchor) {
                    pointers.set(event.pointerId, event.clientX);
                    const [a, b] = pointers.values();
                    if (pointers.size > 1) {
                        zoom(position((a + b) / 2, rect), anchor.scale * anchor.distance / Math.max(1, Math.abs(b - a)));
                    } else if (Math.abs(event.clientX - anchor.x) > 4) {
                        anchor.moved = true;
                        const raw = anchor.offset - (event.clientX - anchor.x) * scale / rect.width;
                        offset = clamp(raw, 0, 1 - scale);
                        anchor.excess = raw - offset;
                        dirty = true;
                    }
                }
                draw();
            }, { signal });
            canvas.addEventListener('pointerleave', () => { hover = null; ui.cursor.textContent = ''; draw(); }, { signal });
            canvas.addEventListener('pointercancel', () => { pointers.clear(); anchor = null; }, { signal });
            canvas.addEventListener('pointerup', event => {
                if (!pointers.delete(event.pointerId) || !anchor) return;
                if (pointers.size) { anchor = null; return; }
                if (!anchor.moved) {
                    clearTimeout(tap);
                    if (performance.now() - previousTap < 300) {
                        previousTap = 0;
                        zoom(0.5, 1);
                    } else {
                        previousTap = performance.now();
                        const f = hz(position(event.clientX, canvas.getBoundingClientRect()));
                        tap = setTimeout(() => tune(f), 300);
                    }
                } else if (anchor.excess) tune(config.tuned + anchor.excess * config.rate / 1e6);
                anchor = null;
            }, { signal });
        }

        function setRatio(value) {
            ratio = clamp(value, 0.26, 0.74);
            charts.style.setProperty('--es-ratio', ratio * 100 + '%');
            divider.setAttribute('aria-valuenow', Math.round(ratio * 100));
        }
        divider.addEventListener('pointerdown', event => {
            divider.setPointerCapture(event.pointerId);
            split = { y: event.clientY, ratio };
        }, { signal });
        divider.addEventListener('pointermove', event => {
            if (split) setRatio(split.ratio + (event.clientY - split.y) / charts.clientHeight);
        }, { signal });
        divider.addEventListener('lostpointercapture', () => { split = null; }, { signal });
        divider.addEventListener('dblclick', () => setRatio(0.46), { signal });
        divider.addEventListener('keydown', event => {
            if (!['ArrowDown', 'ArrowUp', 'Home'].includes(event.key)) return;
            event.preventDefault();
            setRatio(event.key === 'Home' ? 0.46 : ratio + (event.key === 'ArrowUp' ? -0.05 : 0.05));
        }, { signal });
        const observer = new ResizeObserver(() => {
            for (const canvas of [spectrum, water]) {
                const dpr = canvas === spectrum ? Math.min(2, devicePixelRatio) : 1;
                canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
                canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
            }
            draw(true);
        });
        observer.observe(spectrum);
        observer.observe(water);
        signal.addEventListener('abort', () => {
            observer.disconnect(); clearTimeout(tap); cancelAnimationFrame(repaint); history.length = 0;
        }, { once: true });
        return { feed, reset, draw };
    }

    Object.assign(E, { scope, channels });
})();
