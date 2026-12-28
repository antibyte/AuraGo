function replacePinned(source, before, after) {
    const matches = source.split(before).length - 1;
    if (matches !== 1) {
        throw new Error(`Pinned upstream changed: style.css expected one exact match, found ${matches}`);
    }
    return source.replace(before, after);
}

export function adaptLoadingChipCss(source) {
    source = replacePinned(
        source,
        '--text-secondary: rgba(232, 234, 237, 0.5);',
        '--text-secondary: rgba(232, 234, 237, 0.86);',
    );
    source = replacePinned(
        source,
        '--text-dim: rgba(232, 234, 237, 0.3);',
        '--text-dim: rgba(232, 234, 237, 0.78);',
    );
    source = replacePinned(
        source,
        'color: rgba(206, 232, 239, 0.72);',
        'color: rgba(206, 232, 239, 0.86);',
    );
    source = replacePinned(
        source,
        'background: rgba(232, 234, 237, 0.3);\n  mask-position: center;',
        'background: var(--text-dim);\n  mask-position: center;',
    );
    source = replacePinned(
        source,
        '  opacity: 0;\n  pointer-events: none;\n  transition: opacity 0.22s ease, transform 0.22s ease;',
        '  opacity: 0;\n  visibility: hidden;\n  pointer-events: none;\n  transition: opacity 0.22s ease, transform 0.22s ease, visibility 0s linear 0.22s;',
    );
    source = replacePinned(
        source,
        '  opacity: 1;\n  transform: translateX(-50%) translateY(0);',
        '  opacity: 1;\n  visibility: visible;\n  transform: translateX(-50%) translateY(0);\n  transition-delay: 0s;',
    );
    return source;
}
