    // The state of the files before a turn of Aura: keeping it, going back to it, forgetting it.

    // Keeps how the files are now, before Aura begins: resolves with { id }. label: the first words of the task. Rejects when it fails;
    // the task has not begun then, and the user decides whether it goes on without a way back.
    function createCheckpoint(_label) {
        return Promise.reject(aiError('checkpoint_unavailable', 503));
    }
