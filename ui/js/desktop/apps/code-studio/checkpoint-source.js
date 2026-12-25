    // A file as it was before or after a turn of Aura, for the comparison and for the timeline.

    // Rows of the timeline for the turns that have changed the file: [{ key, kind: 'aura', time, text, open(), menu() }], time in
    // milliseconds, menu() returns menu items. renderTimeline() asks each time it draws, so this answers at once with what is
    // known and calls renderTimeline() when there is more.
    function checkpointRows(_path) {
        return [];
    }
