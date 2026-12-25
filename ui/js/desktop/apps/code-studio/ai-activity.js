    // What Aura does at the moment, in the status bar: the spark with "Aura is working", and behind it every piece of work with
    // its time and a button that stops it. Whatever asks a language model stands here from its start to its end, see
    // beginAIWork(). When the window closes, all of it is stopped.

    let aiWorkIds = 0;

    // kind   'turn' for a task of the panel, else the route
    // label  what it is, in a few words: the name of the file, the first words of the task
    // stop   ends the request. The piece of work leaves the list with done(), so that the end is the real one. When the window
    //        closes it is called with { closing: true }: then the request has to end at once
    // show   goes to the place where it can be watched
    // quiet  it stands in the list, but the status bar does not light up for it. For suggestions, which come and go while typing.
    function beginAIWork({ kind, label, stop, show = null, quiet = false }) {
        const instance = state;
        const work = {
            key: 'work' + ++aiWorkIds, kind, label, quiet, startedAt: Date.now(), stopping: false,
            stop: bindInstance(instance, stop), show: show && bindInstance(instance, show)
        };
        instance.aiWork.push(work);
        aiWorkChanged(instance);
        return {
            done() {
                const at = instance.aiWork.indexOf(work);
                if (at < 0) return;
                instance.aiWork.splice(at, 1);
                aiWorkChanged(instance);
            }
        };
    }

    function stopAIWork(work) {
        if (work.stopping) return;
        work.stopping = true;
        work.stop();
        drawAIWork();
    }

    // For the window that closes. A piece of work that fails to stop does not keep the others alive.
    function stopAllAIWork(instance) {
        instance.aiWork.splice(0).forEach(work => {
            try { work.stop({ closing: true }); } catch (err) { console.error('Code Studio: stopping AI work failed', err); }
        });
        stopAIRequests(instance);
    }

    function aiWorkChanged(instance) {
        if (!isLiveInstance(instance)) return;
        runWithInstance(instance, () => {
            drawAIWork();
            renderStatus();
            emit('ai', { kind: 'work' });
        });
    }

    /* ---- The list ---- */

    function showAIWork(anchor) {
        const instance = state;
        const list = document.createElement('ul');
        list.className = 'cs-ai-work';
        fillAIWork(list);
        const clock = setInterval(bindInstance(instance, drawAIWork), 1000);
        const handle = openPopover(anchor, list, {
            placement: 'top-end', label: tr('codeStudio.auraWorking', 'Aura is working'), className: 'cs-ai-work-popover',
            onClose() {
                clearInterval(clock);
                instance.aiWorkList = null;
                renderStatus();
                if (document.activeElement === document.body) focusEditor(); // the item had the keyboard and is gone
            }
        });
        if (handle) instance.aiWorkList = { handle, list };
        else clearInterval(clock);
    }

    function drawAIWork() {
        const { aiWorkList } = state;
        if (!aiWorkList) return;
        if (state.aiWork.length) fillAIWork(aiWorkList.list);
        else aiWorkList.handle.close();
    }

    function fillAIWork(list) {
        syncChildren(list, state.aiWork, work => {
            const row = document.createElement('li');
            const label = work.show ? studioButton('cs-row cs-ai-work-label', () => {
                state.aiWorkList.handle.close();
                work.show();
            }) : Object.assign(document.createElement('span'), { className: 'cs-ai-work-label' });
            setText(label, work.label);
            setAttribute(label, 'title', work.label);
            const time = Object.assign(document.createElement('span'), { className: 'cs-aura-time' });
            const stop = studioButton('cs-btn is-small', () => stopAIWork(work));
            row.append(label, time, stop);
            return row;
        }, (row, work) => {
            const [, time, stop] = row.children;
            const text = work.stopping ? tr('codeStudio.aiStopping', 'Stopping\u2026') : tr('codeStudio.stop', 'Stop');
            setText(time, auraDuration(Date.now() - work.startedAt));
            setText(stop, text);
            setAttribute(stop, 'aria-label', `${text}: ${work.label}`);
            setAttribute(stop, 'aria-disabled', work.stopping ? 'true' : null);
        });
    }

    registerStatusItem({
        id: 'ai-work', side: 'right', order: 60,
        render() {
            const work = state.aiWork.filter(item => !item.quiet);
            // It stays while its list is open, and quiet work is listed there, too.
            if (!work.length && !(state.aiWorkList && state.aiWork.length)) return null;
            const text = tr('codeStudio.auraWorking', 'Aura is working');
            return {
                icon: 'spark', tone: 'ai', text: work.length > 1 ? `${text} (${formatNumber(work.length)})` : text, short: '', menu: 'dialog', className: 'cs-status-ai-work',
                title: work.map(item => item.label).join('\n'), run: showAIWork
            };
        }
    });
