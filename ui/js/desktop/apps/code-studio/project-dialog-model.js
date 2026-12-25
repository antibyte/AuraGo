/* The rules of the dialog for a new project: templates, names, folders, and which field an error of the server belongs to.
   A sentence is a label { key, text, vars } for tr(), as in run-codes.js. The server has the last word: these are its rules
   (code_studio_templates/templates.go, codeStudioNewFolderPath), and ui/code_studio_templates_contract_test.go compares them.
   Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioProjectDialog, behind lost-answer.js)
   and under node. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioLostAnswer);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioProjectDialog = api;
})(typeof window !== 'undefined' ? window : null, LOST => {
    'use strict';

    const NAME_MAX = 49;
    const FOLDER_MAX = 1024;       // bytes, of the whole path and
    const PART_MAX = 255;          // of one folder in it
    const STAGE = '.aurago-new';   // The server prepares a new folder in it.
    const APPS = 'Apps';

    const label = (name, text, vars = {}) => ({ key: 'codeStudio.' + name, text, vars });

    // In the order of the server. card and short: the card on the start page. line: what stands below the picture. sign: a file
    // that is typical of it, for its badge. suggest: the name in the form until somebody types one.
    // picture: 'text' is a recorded output of template-samples.js, 'page' a pair of screenshots in ui/img/code-studio.
    // needs: what it takes to start it, tests: what it takes to test it, both with the names of GET /tools. checks: its test
    // command looks through the program and has no single results.
    // permissions: what the desktop allows the app at once; the form names all of them. reserved: names Go has for itself.
    const TEMPLATES = [
        {
            id: 'go-service', sign: 'main.go', suggest: label('projectSuggestGo', 'my-service'),
            name: label('template_go-service', 'Go web service'), card: label('projectCardGo', 'Go service'), short: label('projectShortGo', 'HTTP, tests, Makefile'),
            line: label('projectLineGo', 'A JSON interface for notes, only with the standard library. With tests.'),
            picture: 'text', needs: ['go'], tests: ['go'], permissions: [], reserved: ['vendor', 'testdata']
        },
        {
            id: 'web-app', sign: 'index.html', suggest: label('projectSuggestWeb', 'my-page'),
            name: label('template_web-app', 'Web app'), card: label('template_web-app', 'Web app'), short: label('projectShortWeb', 'A page without packages'),
            line: label('projectLineWeb', 'A finished page without packages. It reloads as soon as you save.'),
            picture: 'page', needs: ['node', 'npm'], tests: ['node', 'npm'], permissions: [], reserved: []
        },
        {
            id: 'python', sign: 'main.py', suggest: label('projectSuggestPython', 'my-report'),
            name: label('template_python', 'Python program'), card: label('projectCardPython', 'Python'), short: label('projectShortPython', 'Report from a CSV file'),
            line: label('projectLinePython', 'Reads a CSV file and prints a report. With tests.'),
            picture: 'text', needs: ['python3'], tests: ['python3'], permissions: [], reserved: []
        },
        {
            id: 'desktop-app', sign: '', suggest: label('projectSuggestApp', 'my-list'),
            name: label('template_desktop-app', 'Desktop app for AuraGo'), card: label('projectCardApp', 'Desktop app'), short: label('projectShortApp', 'Window in AuraGo'),
            line: label('projectLineApp', 'A window of its own on the desktop that edits a file.'),
            picture: 'page', needs: [], tests: ['node', 'npm'], permissions: ['files:read', 'files:write'], reserved: [], app: true
        },
        {
            id: 'wasbas', sign: 'main.bas', suggest: label('projectSuggestWasbas', 'my-maze'),
            name: label('template_wasbas', 'WasBas program'), card: label('projectCardWasbas', 'WasBas'), short: label('projectShortWasbas', 'BASIC to Wasm'),
            line: label('projectLineWasbas', 'Draws a maze. In BASIC.'),
            picture: 'text', needs: ['wasbas_dev'], tests: ['wasbas_dev'], permissions: [], reserved: [], checks: true
        }
    ];

    // Whoever creates the app agrees to what its template asks for, because the server publishes it at once. So this sentence has
    // to name every permission of the manifest.
    const APP_PERMISSIONS = label('projectAppPermissions', 'The app may read, create and change files on your desktop. It needs that for its list.');

    function templateOf(id) { return TEMPLATES.find(template => template.id === id) || null; }

    /* ---- Names ---- */

    // Capital letters, spaces and underscores become what the server accepts. Everything else stays as it was typed, so that
    // the sentence below the field can speak about it. caret is moved along with the text before it.
    function tidyName(raw, caret) {
        const text = String(raw || '');
        const start = text.length - text.trimStart().length;
        const end = caret === undefined ? text.length : Math.max(start, Math.min(caret, text.length));
        const tidy = part => part.toLowerCase().replace(/[\s_]/g, '-');
        return { text: tidy(text.slice(start)), caret: tidy(text.slice(start, end)).length };
    }

    // The first mistake of a tidy name, or null. typing: somebody is still at it, so "my-" is none yet.
    function nameProblem(name, template, { typing = false } = {}) {
        const text = String(name || '');
        if (!text) return typing ? null : label('projectNameEmpty', 'Give the project a name.');
        if (/[^a-z0-9-]/.test(text)) return label('projectNameSigns', 'Only lowercase letters, digits and hyphens.');
        if (text.startsWith('-') || (text.endsWith('-') && !typing)) return label('projectNameEnds', 'Begins and ends with a letter or a digit.');
        if (text.length > NAME_MAX) return label('projectNameLong', 'At most {{count}} characters.', { count: NAME_MAX });
        const reserved = /^(con|prn|aux|nul|(com|lpt)[0-9])$/.test(text) || !!(template && template.reserved.includes(text));
        return reserved ? label('projectNameReserved', 'This name is reserved.') : null;
    }

    // The name the form begins with. said: suggest in the language of the user, which a translation may have made impossible.
    // taken: what lies beside it already.
    function suggestedName(template, said, taken = []) {
        const own = tidyName(said).text;
        const base = nameProblem(own, template) || own.length > NAME_MAX - 4 ? template.suggest.text : own;
        const names = new Set(Array.from(taken, name => String(name).toLowerCase()));
        for (let count = 2, name = base; ; count += 1) {
            if (!names.has(name)) return name;
            name = `${base}-${count}`;
        }
    }

    /* ---- Folders ---- */

    // UTF-8, which is what the server and the disk count.
    function bytesOf(text) {
        let bytes = 0;
        for (const sign of text) {
            const code = sign.codePointAt(0);
            bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
        }
        return bytes;
    }

    // The folder below the workspace as the server reads it, or null when it refuses it.
    function folderOf(raw) {
        const text = String(raw || '').trim().replaceAll('\\', '/');
        if (!text || bytesOf(text) > FOLDER_MAX || /\p{Cc}/u.test(text)) return null;
        const parts = text.split('/');
        if (parts.includes('..')) return null;
        const folders = parts.filter(part => part && part !== '.');
        if (text.startsWith('/') && folders.shift() !== 'workspace') return null;
        if (!folders.length || folders.some(part => ['.git', STAGE].includes(part.toLowerCase()) || bytesOf(part) > PART_MAX)) return null;
        return folders.join('/');
    }

    function folderProblem(raw) {
        if (!String(raw || '').trim()) return label('projectFolderEmpty', 'Say in which folder it should go.');
        return folderOf(raw) === null ? label('projectError_invalid_path', 'Choose a folder inside the workspace. Links to other places are not followed.') : null;
    }

    function appFolder(name) { return APPS + '/' + name; }

    // The repository this folder lies in: '' for the workspace itself, null for none. repositories: folders below the workspace.
    // The new folder itself does not count, there is nothing in it yet.
    function repositoryAround(folder, repositories) {
        return Array.from(repositories || []).filter(root => root === '' || folder.startsWith(root + '/')).sort((a, b) => b.length - a.length)[0] ?? null;
    }

    /* ---- The workspace and the answers of the server ---- */

    // What is missing for a project of this template. tools: { go: true, … } of GET /tools. What it does not name is unknown,
    // and that is not called missing.
    function missingFor(template, tools) {
        const absent = names => (tools ? names.filter(name => tools[name] === false) : []);
        return { start: absent(template.needs), tests: absent(template.tests) };
    }

    const NAME_ERRORS = ['project_name_invalid', 'app_exists'];
    const FOLDER_ERRORS = ['invalid_path', 'target_not_empty', 'target_busy', 'permission_denied'];

    // The field an error of POST /projects belongs to: 'name', 'folder', or '' for the whole form. The folder of an app follows
    // from its name, so there the name can put it right.
    function fieldOfError(code, template) {
        if (NAME_ERRORS.includes(code)) return 'name';
        if (!FOLDER_ERRORS.includes(code)) return '';
        return template && template.app ? 'name' : 'folder';
    }

    // Nobody knows whether the project is there: the server gave up waiting, or its answer never came.
    function isUnsure(err) {
        return LOST.isLost(err) || !!(err && err.body && err.body.may_have_changed);
    }

    return { TEMPLATES, APP_PERMISSIONS, templateOf, tidyName, nameProblem, suggestedName, folderOf, folderProblem, appFolder, repositoryAround, missingFor, fieldOfError, isUnsure };
});
