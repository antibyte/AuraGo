    // Open changes that a pull has put aside for a moment. They have to come back whatever becomes of the window, so these steps
    // belong to the page: each request names the workspace and the repository itself, and a window that is closed or shows
    // something else by then only no longer hears of them. As long as changes are aside, the browser asks before the page goes.
    //
    //   const aside = await putChangesAside();   the changes of the shown repository, or null when Git had nothing to put aside
    //   await bringChangesBack(aside);           throws when they could not come back; they are in the stash then
    //   aside.back                               they are back where they were
    //   tellAsideStays(aside)                    says where they are, on the desktop when the window is gone

    const GIT_SYNC_STASH = 'Code Studio sync';
    const GIT_ASIDE_PAUSES = [0, 700, 1500, 3000, 6000];
    const GIT_ASIDE_NEWS_MS = 60000;

    const gitAsides = new Set();

    window.addEventListener('beforeunload', event => {
        if (!gitAsides.size) return;
        event.preventDefault();
        event.returnValue = '';
    });

    async function putChangesAside() {
        const { workspaceId, gitRepository, context } = state;
        const aside = {
            workspaceId, context, stash: null, back: false, error: null, saved: false,
            name: [workspaceDisplayLabel(), gitRepository && gitRepositoryName(gitRepository)].filter(Boolean).join(', '),
            send(name, body) {
                const path = `/api/code-studio/git/${name}${gitRepository ? '?' + new URLSearchParams({ repo: gitRepository }) : ''}`;
                return sendRequest(path, body && { method: 'POST', body: JSON.stringify(body) }, workspaceId);
            }
        };
        const newest = async () => ((await aside.send('stash')).stashes || [])[0] || null;
        const before = await newest();
        gitAsides.add(aside);
        try {
            await aside.send('stash', { action: 'save', message: GIT_SYNC_STASH });
            aside.saved = true;
        } catch (err) {
            if (!PLACE.answerIsLost(err)) {
                gitAsides.delete(aside);
                throw err;
            }
            aside.error = err;
        }
        // The list tells which one it is, also when the answer was lost.
        const after = await insist(newest).catch(err => { aside.error = err; });
        if (after && (!before || after.hash !== before.hash)) {
            Object.assign(aside, { stash: after, error: null });
            return aside;
        }
        if (after === undefined) {
            // They are away, and nobody can say under which number. Nothing else may happen to this repository now.
            tellAsideStays(aside);
            throw aside.error;
        }
        gitAsides.delete(aside);
        if (!aside.saved) throw aside.error;
        return null;
    }

    // Tries again while nobody answers.
    async function insist(request) {
        for (const [turn, pause] of GIT_ASIDE_PAUSES.entries()) {
            if (pause) await new Promise(resolve => setTimeout(resolve, pause));
            try {
                return await request();
            } catch (err) {
                if (turn === GIT_ASIDE_PAUSES.length - 1 || !(PLACE.answerIsLost(err) || err.code === 'git_locked')) throw err;
            }
        }
        return undefined;
    }

    // The stash goes only after the changes are there.
    async function bringChangesBack(aside) {
        const { hash } = aside.stash;
        try {
            await insist(async () => {
                try {
                    await aside.send('stash', { action: 'apply', hash });
                } catch (err) {
                    if (!PLACE.answerIsLost(err)) throw err;
                    // The folder was clean, so changes in it are the ones that came back.
                    const { changes = [] } = await insist(() => aside.send('status'));
                    if (!changes.length) throw err;
                }
            });
        } catch (err) {
            aside.error = err;
            throw err;
        }
        aside.back = true;
        gitAsides.delete(aside);
        // Left in the list it does no harm.
        await aside.send('stash', { action: 'drop', hash }).catch(() => {});
    }

    // After the window has gone or shows another repository.
    async function bringChangesBackLater(aside, target) {
        await bringChangesBack(aside).catch(() => {});
        if (!aside.back) tellAsideStays(aside, target);
    }

    // target: a window that is still open, which then says it itself.
    function tellAsideStays(aside, target = null) {
        gitAsides.delete(aside); // From here on the user knows.
        if (isLiveInstance(target)) return;
        const { context, name, error } = aside;
        if (!context || typeof context.notify !== 'function') return;
        context.notify({
            appId: 'code-studio', type: 'warning', duration: GIT_ASIDE_NEWS_MS, title: tr('codeStudio.gitAsideLeft', 'Your changes are still put aside'),
            message: `${tr('codeStudio.gitAsideWaitsIn', 'The pull could not bring them back. Nothing is lost: they are in the stash "{{stash}}" of {{name}}.', { stash: GIT_SYNC_STASH, name })} ${error ? errorText(error) : ''}`.trim()
        });
    }
