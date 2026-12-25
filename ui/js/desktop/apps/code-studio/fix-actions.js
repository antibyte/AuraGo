    // "Fix it with Aura" at a problem, at a failed run and at a failed test. The places that offer it ask the functions in the
    // second part, each time they draw or open. What returns nothing is not shown there.

    // A problem of state.problems. false: nothing was started.
    function fixProblem(_problem) {
        return false;
    }

    // A command that has failed: { command, cwd, exitCode, output }, output with its last lines. false: nothing was started.
    function fixRun(_run) {
        return false;
    }

    // A test that has failed: { name, path, line, message, output }. path is '' and line is 0 where they are not known. false:
    // nothing was started.
    function fixTest(_test) {
        return false;
    }

    /* ---- Where it is offered ---- */

    // The buttons at the end of a row of the problems. Called for every row that is drawn, also again for the same one.
    function drawProblemFix(_cell, _problem) {}

    // Entries for the menu of such a row: [{ label, icon, disabled, reason, run }].
    function problemFixItems(_problem) {
        return [];
    }

    // The last entries of Ctrl+. at a line, also where the language server has nothing to offer.
    function lineFixItems(_view, _line) {
        return [];
    }

    // What the hint at an underlined place offers: the actions of a CodeMirror diagnostic, [{ name, apply(view, from, to) }].
    function hintFixActions(_problem) {
        return [];
    }

    // Buttons in the head of the output: [{ id, icon, title, disabled, run }].
    function outputFixActions() {
        return [];
    }

    // Entries for the menu on the text of a terminal. selected is '' without a selection.
    function terminalFixItems(_session, _selected) {
        return [];
    }
