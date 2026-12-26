// The real command registry for Node tests: commands.js runs with its neighbours replaced by the least it needs while the
// bundle loads, and with the commands that other parts add with registerStudioCommands(). Not a part of the bundle.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');

// needs: the models it finds in window when it loads, in the order of the bundle.
function pureModel(name, ...needs) {
    const context = vm.createContext({ window: {}, URL, TextEncoder });
    needs.forEach(other => vm.runInContext(read(other), context));
    context.module = { exports: {} };
    vm.runInContext(read(name), context);
    return context.module.exports;
}

const KEYS = pureModel('shortcut-keys.js');
const WORDS = pureModel('command-words.js');
const OTHERS = fs.readdirSync(__dirname).filter(name => name.endsWith('.js') && name !== 'commands.js').map(name => {
    if (name === 'change-commands.js') return read(name); // It has nothing but commands and the reasons they share.
    const lists = read(name).match(/^    registerStudioCommands\([^]*?^    \]\);/gm) || [];
    return lists.join('\n');
}).join('\n');

// Nothing that a command could wait for exists here, so its when() says no or fails.
function canBeGrey(command) {
    try { return !command.when(); } catch (_) { return true; }
}

// language: 'en' or 'de'. env: see shortcut-keys.js.
function loadCommands(language, env) {
    const texts = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../../lang/desktop', language + '.json'), 'utf8'));
    const commands = [];
    const keyboard = Object.assign({ mac: false, layout: KEYS.US, browser: 'chromium', app: false }, env);
    const context = {
        window: { CodeStudioShortcutKeys: KEYS, CodeStudioCommandWords: WORDS },
        String, Object,
        tr: (key, fallback, vars) => String(texts[key] || fallback).replace(/\{\{(\w+)\}\}/g, (_, name) => (vars && vars[name]) || ''),
        studioKeyboard: () => keyboard,
        registerCommand: command => commands.push(command),
        policyDisables: () => false,
        isSourceTab: () => true,
        activeTab: () => ({ pinned: false }),
        pinTabLabel: () => texts['codeStudio.pinTab'] || 'Pin tab',
        closeAllLabel: () => texts['codeStudio.closeAll'] || 'Close all',
        runEntryLabel: () => 'orbit',
        runEntryTitle: () => String(texts['codeStudio.runNamed'] || 'Run: {{name}}').replace('{{name}}', 'orbit'),
        restartLabel: () => String(texts['codeStudio.runRestart'] || 'Restart'),
        selectedRunEntry: () => null,
        stopLabel: () => 'Stop',
        notAvailable: () => 'not yet',
        debugIsOn: () => false, debugHasKeys: () => false, debugConsoleHasFocus: () => false, debugCan: () => false, debugTarget: () => ({ label: 'main.go', reason: 'no debugger' }),
        gitWhy: own => () => (own ? 'reason' : 'no repository'), gitPushReason: () => 'no remote', gitStashReason: () => 'nothing to stash', gitCommitReason: () => 'nothing',
        gitAmendReason: () => 'published', gitUndoReason: () => 'published', gitContinueReason: () => 'nothing waits', gitStartReason: () => 'a merge waits', gitChosenReason: () => 'choose one'
    };
    vm.runInNewContext(read('commands.js') + '\n' + OTHERS + '\nthis.menus = STUDIO_MENUS; this.categoryName = commandCategory;', context);
    return {
        menus: context.menus.map(([id, label, entries]) => ({ id, label: label(), entries: Array.from(entries).flatMap(entry => (Array.isArray(entry) ? Array.from(entry[1]) : entry)) })),
        commands: commands.map(command => Object.assign({}, command, {
            text: command.label(), waits: canBeGrey(command), categoryName: context.categoryName(command.category), words: Array.from(command.words || []),
            shortcuts: [command.shortcut, ...Array.from(command.moreShortcuts || [])].filter(Boolean)
        }))
    };
}

module.exports = { pureModel, loadCommands, KEYS };
