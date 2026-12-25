    // The line where the program stands, and that of the chosen caller. Package D4.
    //   revealFrame(frame, { focus })     shows the place of a frame; focus puts the keyboard there. So far only files of the
    //                                     workspace, without a colour

    function revealFrame(frame, { focus = false } = {}) {
        if (!frame || !frame.path) return sayNotAvailable();
        const line = debugLineOnScreen(frame.path, frame.line);
        return openFilePreview(frame.path, () => {
            jumpToLine(line || 1, frame.column || 1);
            if (focus) focusEditor();
        });
    }
