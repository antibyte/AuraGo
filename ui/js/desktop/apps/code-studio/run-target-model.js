/* Which run is meant by "Stop", "Restart" and F5, and which one the name in the deck stands for. Every one of them asks here, so
   that nothing ends but what the deck names.
     ownRun(runs, key, seen)   the run of an entry: of those that go on the one on the screen, else the newest; else the last one
     meantRuns({ runs, key, seen }) => { deck, stop, restart, isNamed }
       runs     the runs of the workspace, the newest first, without those nobody has asked for
       key      of the chosen entry, see entryKey() in run-entries.js
       seen     the id of the run that is really on the screen: with a closed dock there is none
       deck     the run the name in the deck stands for, or null
       stop     what Stop ends, or null
       restart  what "Restart" means, or null
       isNamed  the name of the chosen entry says already which one Stop ends. Otherwise the button has to say it
   The chosen entry comes first. Only while it does not run, the run on the screen is meant, and then the newest. A run that is
   being stopped keeps its place until it has ended: a second click must not go to the next one.
   Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioRunTarget, behind run-model.js) and under
   node (run-target-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioRuns);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioRunTarget = api;
})(typeof window !== 'undefined' ? window : null, RUNS => {
    'use strict';

    const { isActive, sameEntry } = RUNS;

    // Of several the one somebody looks at.
    function among(runs, seen) { return runs.find(run => run.id === seen) || runs[0] || null; }

    function ownRun(runs, key, seen) {
        const own = runs.filter(run => sameEntry(run, key));
        return among(own.filter(isActive), seen) || own[0] || null;
    }

    function meantRuns({ runs, key = '', seen = '' }) {
        const active = runs.filter(isActive);
        const deck = ownRun(runs, key, seen);
        const meant = isActive(deck) ? deck : among(active, seen);
        const stop = meant && !meant.stopping ? meant : null;
        const isNamed = !stop || (stop === deck && active.filter(run => sameEntry(run, key)).length < 2);
        return { deck, stop, restart: meant ? stop : runs.find(run => run.id === seen) || deck, isNamed };
    }

    return { ownRun, meantRuns };
});
