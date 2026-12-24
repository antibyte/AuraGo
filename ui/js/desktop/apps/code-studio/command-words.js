// What people type when they look for a command, besides its name: the English and the German name, the names in other editors
// and everyday words. A command of another part brings its own with words: ['...'] in registerCommand().
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioCommandWords = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {
        'new-file': ['new file', 'create file', 'neue datei', 'datei anlegen', 'datei erstellen'],
        'new-folder': ['new folder', 'create folder', 'mkdir', 'neuer ordner', 'verzeichnis anlegen', 'ordner erstellen'],
        'open-file-dialog': ['open file', 'browse', 'datei öffnen', 'durchsuchen'],
        upload: ['upload', 'import', 'hochladen', 'importieren'],
        'workspace-switch': ['switch workspace', 'open folder', 'open project', 'change project', 'workspace wechseln', 'projekt wechseln', 'ordner öffnen', 'projekt öffnen'],
        'workspace-connect': ['ssh', 'connect to ssh', 'remote ssh', 'server', 'mit ssh verbinden', 'server verbinden', 'fernzugriff'],
        'workspace-reconnect': ['reconnect', 'ssh', 'neu verbinden', 'wieder verbinden'],
        'workspace-disconnect': ['disconnect', 'close remote', 'ssh', 'trennen', 'verbindung beenden'],
        save: ['save', 'write', 'speichern', 'sichern'],
        'save-all': ['save all', 'alle speichern', 'alles speichern', 'alles sichern'],
        'send-email': ['send by email', 'mail', 'share', 'per e-mail senden', 'verschicken', 'teilen'],
        refresh: ['refresh', 'reload files', 'aktualisieren', 'neu laden', 'dateien neu einlesen'],
        'collapse-all': ['collapse all folders', 'close folders', 'alle einklappen', 'ordner zuklappen'],
        'reveal-file': ['reveal in explorer', 'show in tree', 'locate file', 'select opened file', 'im baum zeigen', 'datei im explorer anzeigen'],
        knowledge: ['insights', 'learnings', 'notes', 'erkenntnisse', 'wissen', 'notizen'],
        'open-settings': ['settings', 'preferences', 'options', 'font size', 'theme', 'einstellungen', 'optionen', 'schriftgröße', 'konfiguration'],
        shortcuts: ['keyboard shortcuts', 'keybindings', 'hotkeys', 'cheat sheet', 'help', 'tastenkürzel', 'tastenkombinationen', 'tastatur', 'hilfe'],

        'switch-tab': ['switch tab', 'open editors', 'tab wechseln', 'offene dateien'],
        'pin-tab': ['pin tab', 'keep open', 'unpin tab', 'tab anheften', 'tab lösen', 'offen halten'],
        'reopen-tab': ['reopen closed editor', 'undo close tab', 'restore tab', 'tab wieder öffnen', 'geschlossene datei öffnen'],
        'close-tab': ['close tab', 'close file', 'close editor', 'tab schließen', 'datei schließen'],
        'close-others': ['close other tabs', 'andere tabs schließen'],
        'close-saved': ['close saved', 'close unmodified', 'gespeicherte schließen'],
        'close-all': ['close all tabs', 'alle tabs schließen', 'alles schließen'],

        undo: ['undo', 'revert change', 'rückgängig', 'zurücknehmen'],
        redo: ['redo', 'repeat', 'wiederholen', 'wiederherstellen'],
        find: ['find', 'search in file', 'suchen', 'finden', 'in datei suchen'],
        replace: ['replace', 'find and replace', 'ersetzen', 'suchen und ersetzen'],
        'find-next': ['find next', 'next result', 'weitersuchen', 'nächster treffer'],
        'find-previous': ['find previous', 'previous result', 'vorheriger treffer'],
        search: ['search', 'find in files', 'grep', 'global search', 'im projekt suchen', 'überall suchen', 'volltextsuche', 'dateien durchsuchen'],
        'format-document': ['format', 'beautify', 'prettier', 'gofmt', 'reindent', 'formatieren', 'einrücken', 'code aufräumen'],
        'toggle-comment': ['comment', 'uncomment', 'comment out', 'kommentar', 'kommentieren', 'auskommentieren'],
        'select-next-occurrence': ['add next occurrence', 'multi cursor', 'select next match', 'nächstes vorkommen auswählen', 'mehrere cursor'],
        'move-line-up': ['move line up', 'zeile hoch', 'zeile nach oben'],
        'move-line-down': ['move line down', 'zeile runter', 'zeile nach unten'],
        'copy-line-up': ['duplicate line up', 'copy line up', 'zeile nach oben duplizieren'],
        'copy-line-down': ['duplicate line', 'copy line down', 'zeile duplizieren', 'zeile verdoppeln'],
        'delete-line': ['delete line', 'remove line', 'zeile löschen', 'zeile entfernen'],
        fold: ['fold', 'collapse region', 'falten', 'zuklappen'],
        unfold: ['unfold', 'expand region', 'auffalten', 'aufklappen'],
        'lsp-rename': ['rename symbol', 'rename', 'refactor', 'refactoring', 'umbenennen'],
        'lsp-quick-fix': ['quick fix', 'code action', 'lightbulb', 'fix', 'schnellkorrektur', 'beheben', 'reparieren'],

        'command-palette': ['command palette', 'commands', 'befehlspalette', 'befehle'],
        'layout-code': ['code layout', 'default layout', 'layout code', 'standardansicht'],
        'layout-debug': ['debug layout', 'layout debug', 'debugansicht'],
        'layout-review': ['review layout', 'layout review', 'changes', 'prüfansicht', 'änderungen prüfen'],
        sidebar: ['toggle sidebar', 'explorer', 'left panel', 'seitenleiste', 'linke leiste', 'dateibaum'],
        'bottom-dock': ['toggle panel', 'bottom panel', 'unteres panel', 'unterer bereich'],
        'right-dock': ['right sidebar', 'secondary side bar', 'rechte seitenleiste', 'rechte leiste'],
        outline: ['outline', 'structure', 'gliederung', 'struktur'],
        'git-panel': ['source control', 'git', 'commit', 'changes', 'versionskontrolle', 'änderungen', 'quellcodeverwaltung'],
        'agent-panel': ['chat', 'ai', 'assistant', 'agent', 'ask', 'ki', 'assistent', 'fragen'],
        'html-preview': ['html preview', 'preview', 'live preview', 'vorschau'],
        'preview-browser-tab': ['open preview in browser', 'vorschau im browser öffnen'],
        'panel-terminal': ['terminal', 'console', 'shell', 'bash', 'konsole', 'kommandozeile'],
        'panel-problems': ['problems', 'errors', 'warnings', 'diagnostics', 'probleme', 'fehler', 'warnungen'],
        'panel-output': ['output', 'log', 'ausgabe', 'protokoll'],
        'split-right': ['split editor', 'split right', 'side by side', 'editor teilen', 'rechts teilen', 'nebeneinander'],
        'split-down': ['split down', 'split horizontally', 'unten teilen', 'untereinander'],
        'toggle-split': ['toggle split', 'close split', 'teilung aufheben', 'geteilter editor'],
        zen: ['zen mode', 'focus mode', 'distraction free', 'full screen', 'zen modus', 'ohne ablenkung', 'vollbild'],
        'zoom-in': ['zoom in', 'bigger font', 'increase font size', 'vergrößern', 'schrift größer'],
        'zoom-out': ['zoom out', 'smaller font', 'decrease font size', 'verkleinern', 'schrift kleiner'],
        'zoom-reset': ['reset zoom', 'default font size', 'zoom zurücksetzen', 'normale schriftgröße'],

        'navigate-back': ['go back', 'previous location', 'zurück', 'letzte stelle'],
        'navigate-forward': ['go forward', 'next location', 'vorwärts', 'weiter'],
        'go-to-file': ['go to file', 'quick open', 'open', 'gehe zu datei', 'schnell öffnen'],
        'go-to-symbol': ['go to symbol in file', 'function', 'method', 'gehe zu symbol', 'funktion', 'methode'],
        'go-to-project-symbol': ['go to symbol in workspace', 'find class', 'find function', 'symbol im projekt', 'klasse suchen', 'funktion suchen'],
        'go-to-line': ['go to line', 'line number', 'gehe zu zeile', 'zeilennummer'],
        'lsp-references': ['find references', 'find usages', 'who uses this', 'verweise', 'verwendungen', 'referenzen'],
        'next-problem': ['next error', 'nächstes problem', 'nächster fehler'],
        'previous-problem': ['previous error', 'vorheriges problem', 'vorheriger fehler'],

        'run-entry': ['run', 'start', 'launch', 'run project', 'ausführen', 'starten', 'projekt starten'],
        'run-current': ['run file', 'execute script', 'aktuelle datei ausführen', 'skript starten'],
        'stop-run': ['stop', 'terminate', 'kill', 'cancel', 'stoppen', 'abbrechen', 'beenden'],
        'run-checks': ['run checks', 'lint', 'vet', 'typecheck', 'build', 'prüfungen ausführen', 'prüfen', 'linter'],
        'new-terminal': ['new terminal', 'new shell', 'neues terminal', 'neue konsole'],

        'git-toggle-blame': ['blame', 'annotate', 'who changed this line', 'git blame', 'annotieren', 'wer hat das geändert'],
        'git-file-history': ['file history', 'git log', 'timeline', 'dateiverlauf', 'historie', 'änderungsverlauf']
    };
});
