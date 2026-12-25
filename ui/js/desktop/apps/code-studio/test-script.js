/* The script "test" of a package.json: which test tool it calls, and the parts of it that a command of our own has to keep.
     readTestScript(command) -> { tool, before, prefix, words, usesPackages } or null when another tool, or more than one, is called
       tool     'node' (also for tsx), 'vitest' or 'jest'
       before   the commands that have to succeed first, as they are written: "tsc -p ."
       prefix   what stands in front of the tool: variables, cross-env, c8
       words    [{ raw, text }], the tool and its arguments. raw is the word as the script has it, with its quotes
       usesPackages   whether before or prefix need the programs of node_modules, which npm finds and a shell does not
     argumentsOf(tool, words) -> { options: [{ name, raw, value, words }], places: [raw] }: places is what is no option: files,
       folders and patterns. words are the one or two of the option
   A word stays as the user has written it, so that it means the same to the shell. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestScript = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // Options that take the next word as their value. The others stand alone or are written with "=".
    const WITH_VALUE = {
        node: ['--import', '--require', '-r', '--loader', '--experimental-loader', '--env-file', '--env-file-if-exists', '--conditions', '-C', '--tsconfig', '--test-reporter', '--test-reporter-destination', '--test-name-pattern',
            '--test-skip-pattern', '--test-concurrency', '--test-timeout', '--test-shard', '--test-isolation', '--test-global-setup', '--test-coverage-include', '--test-coverage-exclude', '--test-coverage-lines',
            '--test-coverage-branches', '--test-coverage-functions', '--max-old-space-size', '--stack-trace-limit', '--input-type', '--title'],
        vitest: ['--config', '-c', '--root', '-r', '--dir', '--testNamePattern', '-t', '--project', '--reporter', '--outputFile', '--environment', '--pool', '--maxWorkers', '--minWorkers', '--shard', '--mode', '--workspace', '--exclude',
            '--testTimeout', '--hookTimeout', '--teardownTimeout', '--bail', '--retry', '--maxConcurrency', '--changed', '--sequence', '--tags-filter'],
        jest: ['--config', '-c', '--testNamePattern', '-t', '--maxWorkers', '-w', '--env', '--testEnvironment', '--reporters', '--outputFile', '--rootDir', '--roots', '--setupFiles', '--setupFilesAfterEnv', '--globals', '--moduleNameMapper',
            '--testTimeout', '--shard', '--changedSince', '--selectProjects', '--ignoreProjects', '--testPathPattern', '--testPathPatterns', '--testPathIgnorePatterns', '--testMatch', '--testRegex', '--coverageReporters', '--coverageDirectory',
            '--coverageProvider', '--collectCoverageFrom', '--maxConcurrency', '--bail', '--seed', '--testRunner', '--testSequencer', '--transform', '--preset', '--cacheDirectory', '--resolver', '--filter']
    };

    // The commands between "&&" and the words of each, with their places in the text. null: the shell is asked for more than
    // to run one command after the other.
    function readWords(command) {
        const parts = [[]];
        let word = null;
        const end = at => {
            if (!word) return;
            parts[parts.length - 1].push({ raw: command.slice(word.from, at), text: word.text, from: word.from, to: at });
            word = null;
        };
        for (let at = 0; at < command.length; at += 1) {
            const sign = command[at];
            if (sign === ' ' || sign === '\t') {
                end(at);
                continue;
            }
            if (sign === '&' && command[at + 1] === '&') {
                end(at);
                if (!parts[parts.length - 1].length) return null;
                parts.push([]);
                at += 1;
                continue;
            }
            if ('&|;<>()`\n\r'.includes(sign) || sign === '#' && !word || sign === '$' && command[at + 1] === '(') return null;
            word = word || { from: at, text: '' };
            if (sign === '\\') {
                at += 1;
                word.text += command[at] || '';
            } else if (sign === '"' || sign === "'") {
                const close = sign === "'" ? command.indexOf("'", at + 1) : closing(command, at + 1);
                if (close < 0) return null;
                const inside = command.slice(at + 1, close);
                if (sign === '"' && /`|\$\(/.test(inside)) return null;
                word.text += sign === '"' ? inside.replace(/\\(["\\$`])/g, '$1') : inside;
                at = close;
            } else {
                word.text += sign;
            }
        }
        end(command.length);
        return parts[parts.length - 1].length ? parts : null;
    }

    function closing(command, from) {
        for (let at = from; at < command.length; at += 1) {
            if (command[at] === '\\') at += 1;
            else if (command[at] === '"') return at;
        }
        return -1;
    }

    const nameOf = word => word.text.split('/').pop().replace(/\.[cm]?js$/, '');

    // Where in the words the tool begins, -1 when there is none.
    function toolIn(words) {
        const at = words.findIndex(word => ['node', 'tsx', 'vitest', 'jest'].includes(nameOf(word)));
        if (at < 0) return { at };
        const tool = nameOf(words[at]);
        if (tool === 'vitest' || tool === 'jest') return { at, tool };
        // node --experimental-vm-modules node_modules/jest/bin/jest.js
        const program = words.findIndex((word, index) => index > at && !word.text.startsWith('-') && !WITH_VALUE.node.includes(words[index - 1].text));
        const isTest = words.some((word, index) => index > at && word.text === '--test' && (program < 0 || index < program));
        if (isTest) return { at, tool: 'node' };
        if (tool === 'node' && program > 0 && ['vitest', 'jest'].includes(nameOf(words[program]))) return { at, tool: nameOf(words[program]) };
        return { at: -1 };
    }

    // In front of a tool may stand variables, and programs that start it. npx is left out: the tool is found without it.
    function readTestScript(command) {
        const parts = readWords(String(command || ''));
        if (!parts) return null;
        const words = parts[parts.length - 1];
        const { at, tool } = toolIn(words);
        if (at < 0) return null;
        const front = words.slice(0, at);
        const starts = front.findIndex(word => !/^\w+=/.test(word.text));
        const known = starts < 0 || ['cross-env', 'c8', 'nyc', 'npx', 'env', 'dotenv', 'pnpm', 'yarn', 'bunx'].includes(front[starts].text);
        const isOther = tool === 'vitest' && !!words[at + 1] && ['bench', 'list', 'related', 'init', 'typecheck'].includes(words[at + 1].text);
        if (!known || isOther) return null;
        const npx = front.findIndex(word => ['npx', 'bunx', 'pnpm', 'yarn'].includes(word.text));
        const prefix = (npx < 0 ? front : front.slice(0, npx)).map(word => word.raw).join(' ');
        const before = command.slice(0, words[0].from).replace(/\s*&&\s*$/, '').trim();
        const usesPackages = !!before || starts >= 0 && npx !== starts || nameOf(words[at]) === 'tsx';
        return { tool, before, prefix, words: words.slice(at).map(({ raw, text }) => ({ raw, text })), usesPackages };
    }

    function argumentsOf(tool, words) {
        const options = [];
        const places = [];
        const takesValue = new Set(WITH_VALUE[tool]);
        for (let at = 0; at < words.length; at += 1) {
            const { raw, text } = words[at];
            const own = words.slice(at, at + 2);
            if (!text.startsWith('-')) places.push(raw);
            else if (takesValue.has(text) && words[at + 1]) options.push({ name: text, raw: `${raw} ${words[at += 1].raw}`, value: words[at].text, words: own });
            else options.push({ name: text.replace(/=[^]*$/, ''), raw, value: text.includes('=') ? text.slice(text.indexOf('=') + 1) : '', words: own.slice(0, 1) });
        }
        return { options, places };
    }

    return { readTestScript, argumentsOf };
});
