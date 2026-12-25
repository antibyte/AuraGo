    // A file as it was before or after a turn of Aura, for the comparison and for the timeline.

    // { type: 'checkpoint', id, path, side: 'before' | 'after', name } for openDiff(). The answer is that of every source, and
    // reason, a sentence, when the text cannot be shown.
    registerDocSource('checkpoint', async () => { throw aiError('checkpoint_unavailable', 503); });

    // Rows of the timeline for the turns that have changed the file: [{ key, kind: 'aura', time, text, open(), menu() }], time in
    // milliseconds, menu() returns menu items. renderTimeline() asks each time it draws, so this answers at once with what is
    // known and calls renderTimeline() when there is more.
    function checkpointRows(_path) {
        return [];
    }
