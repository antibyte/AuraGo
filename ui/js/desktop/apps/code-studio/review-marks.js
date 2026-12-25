    // The findings of a review at their lines: setEditorMarks(tab, 'review', [{ line, toLine, tone: 'ai', id }]).

    // A comparison has got its editors (diff-editor.js). The one with the new text is diff.surface.editors.b, also in one column:
    // it keeps marks like the editor of a file, setEditorMarks(diff.surface.editors.b, 'review', marks). Its signs come from
    // lineCell() in diff-gutter.js.
    function showReviewInDiff(_diff) {}
