    // Who allows the programs of a repository has seen them. The view can be lower than the card, so the button only allows after
    // the whole list was in the open part of the view; until then it reads "See all of it" and goes on to what is missing. A held key and
    // the second press of a double click allow nothing. Where the view has no room for the card, a line stands there and the same
    // card opens as a dialog.
    //
    // state.gitReview.programs also has { seen: the rows that were there, see seen-model.js, pause: a press before this time does
    // not count, low: there is no room, box and close(): of the open dialog }

    const GIT_PROGRAMS_ROOM = 170; // pixels; with less there are hardly three lines of a command above the answers

    // host: the view or the dialog.
    function watchGitPrograms(host) {
        host.addEventListener('scroll', bind(() => noteGitPrograms()), { capture: true, passive: true });
        host.addEventListener('keydown', event => {
            if (event.repeat && event.key === 'Enter' && event.target.closest('[data-git-do="programs-yes"]')) event.preventDefault();
        });
        const sizes = new ResizeObserver(bind(() => noteGitPrograms()));
        [host, ...host.querySelectorAll('[data-git-main], [data-git-page]')].forEach(part => sizes.observe(part));
        registerDisposer(() => sizes.disconnect());
        return () => sizes.disconnect();
    }

    // The list on the screen, or null: { list, yes, scroller }.
    function gitProgramsPlace() {
        const host = state.gitReview.programs.box || viewHost('git');
        const list = host && host.querySelector('.cs-git-programs');
        const yes = host && host.querySelector('[data-git-do="programs-yes"]');
        const scroller = list && list.closest('[data-git-main], [data-git-page], .cs-modal');
        return yes && scroller && scroller.clientHeight && !document.hidden ? { list, yes, scroller } : null;
    }

    // Looks what is there now; after every drawing, every scroll and every change of the size.
    function noteGitPrograms() {
        const { programs } = state.gitReview;
        const host = viewHost('git');
        if (!programs.count || !host) return;
        const room = Math.max(...Array.from(host.querySelectorAll('[data-git-main], [data-git-page]'), part => part.clientHeight));
        if (room > 0 && !!programs.low !== room < GIT_PROGRAMS_ROOM) {
            programs.low = room < GIT_PROGRAMS_ROOM;
            renderGitPanel(); // comes back here
            return;
        }
        const place = gitProgramsPlace();
        if (!place) return;
        const [from, to] = gitProgramsOpenPart(place);
        const edges = Array.from(place.list.children, row => row.getBoundingClientRect()).map(({ top, bottom }) => [top, bottom]);
        programs.seen = SEEN.addRows(programs.seen || [], to > from ? SEEN.openRows(edges, from, to) : null);
        drawGitProgramsAnswer(place.yes, gitProgramsLeft());
    }

    const gitProgramsLeft = () => SEEN.unseenRows(state.gitReview.programs.seen || [], state.gitReview.programs.list.length);

    // From where to where nothing covers the list: the answers lie over the end of it.
    function gitProgramsOpenPart({ yes, scroller }) {
        const { top, bottom } = scroller.getBoundingClientRect();
        return [Math.max(0, top), Math.min(innerHeight, bottom, yes.parentElement.getBoundingClientRect().top)];
    }

    // One button all the time, so the focus stays where it is.
    function drawGitProgramsAnswer(button, left) {
        if (button.csLeft === left) return;
        const isNew = button.csLeft === undefined;
        button.csLeft = left;
        if (!left) state.gitReview.programs.pause = performance.now() + SEEN.PAUSE_MS;
        if (isNew && !left) return;
        const label = left ? tr('codeStudio.gitProgramsSeeAll', 'See all of it') : gitProgramsAllowText();
        button.innerHTML = `${csIcon(left ? 'chevron-down' : 'check', 14)}<span>${esc(label)}</span>`;
        setAttribute(button, 'data-git-unseen', left ? '' : null);
        if (!isNew) sayInStudio(left ? countedText('codeStudio.gitProgramsRest', ['1 entry was not in view yet', '', '{{count}} entries were not in view yet'], left) : label);
    }

    function pressGitPrograms() {
        const { programs } = state.gitReview;
        noteGitPrograms();
        if (performance.now() < (programs.pause || 0)) return;
        if (!gitProgramsLeft()) {
            if (programs.close) programs.close();
            answerGitPrograms(true);
            return;
        }
        programs.pause = performance.now() + SEEN.PAUSE_MS;
        showGitProgramsRest();
    }

    // On to the first row that was not there, or to the rest of a long one. A piece of what was there stays in sight.
    function showGitProgramsRest() {
        const place = gitProgramsPlace();
        if (!place) return;
        const { programs } = state.gitReview;
        const at = SEEN.firstUnseen(programs.seen, programs.list.length);
        const row = place.list.children[Math.floor(at)].getBoundingClientRect();
        const [from, to] = gitProgramsOpenPart(place);
        place.scroller.scrollTop += row.top + (at % 1) * row.height - from - Math.min(20, (to - from) / 4);
        noteGitPrograms();
    }

    /* ---- Without room for the card ---- */

    function gitProgramsLowNote(whole) {
        const show = { id: 'programs', label: tr('codeStudio.show', 'Show'), run: openGitProgramsDialog };
        return whole ? { icon: 'trust', title: gitProgramsTitle(), actions: [show] } : { id: 'programs-line', icon: 'trust', quiet: true, text: gitProgramsTitle(), title: gitProgramsTitle(), actions: [show] };
    }

    function openGitProgramsDialog() {
        const { programs } = state.gitReview;
        if (programs.box) return;
        let unwatch = () => {};
        openStudioDialog({
            className: 'cs-ask cs-git-programs-dialog', label: gitProgramsTitle(), markup: '<div class="cs-git-note" data-git-programs></div>',
            wire(box, close) {
                Object.assign(programs, { box, close: () => close() });
                drawGitPart(box.firstElementChild, { ...gitProgramsCard(), closes: true, close: () => close() });
                unwatch = watchGitPrograms(box);
                requestAnimationFrame(bind(() => noteGitPrograms()));
                return firstOfGitPrograms(box);
            }
        }).then(() => {
            unwatch();
            Object.assign(programs, { box: null, close: null });
        });
    }

    // Where the keyboard begins: never on the button that allows them.
    function firstOfGitPrograms(host) { return host.querySelector('[data-git-do="programs-no"]') || host.querySelector('[data-git-programs] [data-git-note-close]'); }
