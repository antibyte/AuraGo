/* 8Bit configuration of the shared rail chrome (rail-interface.js): coloured pixel icons from
   img/8bit/icons.webp, the gopher as brand mark and greeter. It also tells the style sheet which
   portrait a message row gets and which answer is being written. */
(() => {
    'use strict';
    // Cells of icons.webp, ten per row.
    const SHEET = ('home chat globe board map gear mic radio clip tools '
        + 'plane broom quests bell smile stop plus cross sound mute '
        + 'shield music brain star bulb target jester warning lens page '
        + 'card wand down power nodes disk bin quill key heart '
        + 'moon sun terminal radar lollipop eclipse wave dune papyrus cube '
        + 'galaxy blocks gamepad gem fire hourglass chest leaf snow cloud').split(' ');
    // Control icon name -> sheet cell. Names that are missing here (file types) keep their own picture.
    const NAMES = {
        home: 'home', conversation: 'chat', web: 'globe', 'mood-analytical': 'board', 'mood-curious': 'lens',
        settings: 'gear', voice: 'mic', more: 'tools', attach: 'clip', upload: 'clip', send: 'plane', clear: 'broom',
        clipboard: 'quests', bell: 'bell', feedback: 'smile', stop: 'stop', 'new-chat': 'plus', close: 'cross',
        speaker: 'sound', 'speaker-muted': 'mute', soundscape: 'music', warning: 'shield', error: 'warning',
        'mood-brain': 'brain', 'mood-creative': 'bulb', 'mood-focused': 'target', 'mood-playful': 'jester',
        'mood-cautious': 'warning', generic: 'wand', document: 'page', 'chevron-down': 'down', 'scroll-down': 'down',
        search: 'lens', 'credit-card': 'card', target: 'target', network: 'nodes', download: 'disk',
        positive: 'heart', negative: 'down', angry: 'fire', laughing: 'jester', crying: 'cloud', amazed: 'star',
        'theme-dark': 'moon', 'theme-light': 'sun', 'theme-retro-crt': 'terminal', 'theme-8bit': 'gamepad',
        'theme-cyberwar': 'radar', 'theme-lollipop': 'lollipop', 'theme-dark-sun': 'eclipse', 'theme-ocean': 'wave',
        'theme-sandstorm': 'dune', 'theme-papyrus': 'papyrus', 'theme-threedee': 'cube', 'theme-galaxy': 'galaxy',
        'theme-black-matrix': 'blocks'
    };
    window.AuraGoRailInterface({
        theme: '8bit',
        prefix: 'bit',
        textPrefix: 'chat.bit_',
        mark: () => '<span class="bit-mark" aria-hidden="true"></span>',
        bitmap: {columns: 10, names: Object.fromEntries(Object.entries(NAMES).map(([name, cell]) => [name, SHEET.indexOf(cell)]))},
        navExtras: ['logout-btn'],
        robotAtFloor: true
    });

    // Warnings and failures of the chat arrive as ordinary bot messages; their first words give them away.
    function markRow(row) {
        const bubble = row.classList?.contains('bot') && row.querySelector('.bubble');
        if (!bubble) return;
        const text = bubble.textContent.trimStart();
        const failed = ['chat.error_timeout', 'chat.error_connection', 'chat.upload_failed']
            .some(key => typeof t === 'function' && text.startsWith(t(key).trim()));
        if (failed) row.classList.add('bit-error');
        else if (text.startsWith('\u26a0')) row.classList.add('bit-warn');
    }
    const content = document.getElementById('chat-content');
    if (!content) return;
    content.querySelectorAll(':scope > .msg-row').forEach(markRow);
    new MutationObserver(records => {
        for (const record of records) record.addedNodes.forEach(node => { if (node.nodeType === 1) markRow(node); });
    }).observe(content, {childList: true});

    // The gopher of the newest answer moves its mouth while the text streams in.
    window.addEventListener('aurago:chat-activity', event => {
        const type = event.detail?.type;
        if (type === 'start') [...content.querySelectorAll(':scope > .msg-row.bot')].pop()?.classList.add('bit-speaking');
        else if (type === 'done' || type === 'idle' || type === 'received' || type === 'error') {
            content.querySelectorAll('.bit-speaking').forEach(row => row.classList.remove('bit-speaking'));
        }
    });
})();
