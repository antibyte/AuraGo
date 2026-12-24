    // Work on many files at once: a strip at the bottom of the file tree says how far it is and stops it. It only appears when
    // the work takes a moment. A window does one such job at a time.
    //
    //   const job = startTreeJob((done, count) => text, count, { stops: true });   null when another one runs; that was said then
    //   job.signal, job.stopped, job.step(), job.end(), job.asks(on) while a question is open, when nothing is going on

    const TREE_JOB_WAIT_MS = 400;

    function startTreeJob(text, count, { stops = count > 1 } = {}) {
        const target = state;
        const tree = fileTree();
        if (tree.job) {
            flashStatus(tr('codeStudio.jobRunning', 'Wait a moment, this is still running: {{text}}', { text: tree.job.text() }), 5000);
            return null;
        }
        const ended = new AbortController();
        const draw = () => { if (isLiveInstance(target)) runWithInstance(target, renderTreeJob); };
        const job = {
            count, done: 0, shown: false, asking: false, stops, stopped: false, signal: ended.signal,
            text: () => text(Math.min(job.done + 1, count), count),
            step() {
                job.done += 1;
                if (job.shown) draw();
            },
            asks(on) {
                job.asking = on;
                if (job.shown) draw();
            },
            stop() {
                job.stopped = true;
                ended.abort();
                draw();
            },
            end() {
                clearTimeout(timer);
                if (tree.job === job) tree.job = null;
                draw();
            }
        };
        const timer = setTimeout(() => {
            job.shown = true;
            draw();
        }, TREE_JOB_WAIT_MS);
        tree.job = job;
        return job;
    }

    function renderTreeJob() {
        const host = viewHost('files');
        const strip = host && host.querySelector('[data-tree-job]');
        if (!strip) return;
        const { job } = fileTree();
        const shown = !!job && job.shown && !job.asking;
        strip.hidden = !shown;
        if (!shown) {
            strip.replaceChildren();
            return;
        }
        if (!strip.firstElementChild) {
            strip.innerHTML = `<span class="cs-row-label" role="status"></span><button type="button" class="cs-btn is-small">${esc(tr('codeStudio.stop', 'Stop'))}</button><span class="cs-tree-job-bar" aria-hidden="true"><i></i></span>`;
            strip.querySelector('button').addEventListener('click', bind(() => { if (fileTree().job) fileTree().job.stop(); }));
        }
        setText(strip.querySelector('.cs-row-label'), job.text());
        const button = strip.querySelector('button');
        button.hidden = !job.stops;
        button.disabled = job.stopped;
        strip.classList.toggle('is-endless', job.count < 2);
        strip.querySelector('i').style.width = job.count < 2 ? '' : 100 * job.done / job.count + '%';
    }
