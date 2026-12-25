    // Ctrl+I: an instruction for the selected lines, and the answer as a change that is taken or not.

    // request: { from, to, instruction, diagnostics, send }. Asks for an instruction for the text from `from` to `to` and changes
    // it. With send the given instruction goes off at once. diagnostics: [{ line, message, source }] that the answer has to
    // solve. false: not possible here, nothing was opened.
    function startInlineEdit(_view, _request) {
        return false;
    }
