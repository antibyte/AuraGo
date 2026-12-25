    // Why something is not in the local history, in words. The server names a code for every file it could not keep
    // (not_kept.reasons, and "skipped" of a file that is open); no code ever stands in the window.
    //
    //   keptReasonText('large')   the reason as a sentence of its own, '' for a code nobody knows
    //   keptText(lost)            what is lost for good after an action, from readKept() of undo-model.js: with one file its
    //                             name and the reason, with several how many and the reason that matters most
    // Everything that takes contents away shows its notice through offerUndo() or keepUndo(), and those ask here.

    const KEPT_REASONS = {
        secret: () => tr('codeStudio.keptSecret', 'The local history never keeps files that may hold passwords or keys.'),
        large: () => tr('codeStudio.keptLarge', 'The local history only keeps files of up to {{limit}}.', { limit: formatBytes(1024 * 1024) }),
        binary: () => tr('codeStudio.keptBinary', 'The local history only keeps texts, no pictures or other binary files.'),
        link: () => tr('codeStudio.keptLink', 'It is a link, and the local history only keeps ordinary files.'),
        special: () => tr('codeStudio.keptSpecial', 'It is no ordinary file, but for example a pipe or a device.'),
        repository: () => tr('codeStudio.keptRepository', 'It belongs to the Git repository itself, with all its commits.'),
        limit: () => tr('codeStudio.keptLimit', 'It was too much at once: the local history takes up to {{count}} files or {{size}} in one go.', { count: 200, size: formatBytes(8 * 1024 * 1024) }),
        full: () => tr('codeStudio.keptFull', 'The local history is full. Delete old versions to make room: in the timeline of a file, or in the settings under Files.'),
        off: () => tr('codeStudio.keptOff', 'The local history is switched off.'),
        unavailable: () => tr('codeStudio.keptUnavailable', 'The local history did not answer in time.'),
        unreadable: () => tr('codeStudio.keptUnreadable', 'The file could not be read beforehand.')
    };

    function keptReasonText(reason) {
        return Object.hasOwn(KEPT_REASONS, reason) ? KEPT_REASONS[reason]() : '';
    }

    function keptText(lost) {
        if (!lost.count) return '';
        const { reason, path, all } = window.CodeStudioUndoModel.mainReason(lost);
        const why = keptReasonText(reason);
        const first = lost.count === 1 && path ? tr('codeStudio.undoLostOne', '{{name}} cannot be brought back.', { name: baseName(path) })
            : lost.count === 1 ? tr('codeStudio.undoLostUnnamed', 'One file cannot be brought back.')
            : tr('codeStudio.undoLost', '{{count}} files cannot be brought back.', { count: formatNumber(lost.count) });
        if (!why || lost.count === 1 || all) return [first, why].filter(Boolean).join(' ');
        // The files have different reasons, or not all of them have a name in the answer.
        return `${first} ${tr('codeStudio.undoLostFor', 'For example {{name}}: {{reason}}', { name: baseName(path), reason: why })}`;
    }
