    // The menu of the right button for a finger. Android sends 'contextmenu' by itself when a finger rests, the browsers of an
    // iPhone and an iPad send nothing, and then nobody would get to the menus of rows, values and files.
    //   offerMenusByPress(shell)     once for a window. Every listener for 'contextmenu' in it then hears of a resting finger
    // Where a long touch means something else it stays away: in text and fields, in the terminal, on links, and on tabs and the
    // lanes beside the code, which look after their own.

    const LONG_PRESS_MS = 600; // later than Android, so that nothing comes twice
    const LONG_PRESS_MOVE = 10;
    const LONG_PRESS_ELSEWHERE = 'input, textarea, select, a[href], iframe, video, audio, [contenteditable="true"], .cm-editor, .xterm, .cs-tab';

    function offerMenusByPress(shell) {
        let press = null; // { x, y, timer, opened } of the finger that is down
        const release = () => {
            if (press) clearTimeout(press.timer);
            press = null;
        };
        shell.addEventListener('touchstart', ({ touches, target }) => {
            release();
            if (touches.length !== 1 || !(target instanceof Element) || target.closest(LONG_PRESS_ELSEWHERE)) return;
            const { clientX, clientY } = touches[0];
            press = { x: clientX, y: clientY, opened: false, timer: 0 };
            press.timer = setTimeout(() => {
                if (!press || !target.isConnected) return;
                press.opened = !target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX, clientY }));
            }, LONG_PRESS_MS);
        }, { passive: true });
        shell.addEventListener('contextmenu', event => {
            if (press && event.isTrusted) clearTimeout(press.timer);
        }, true);
        shell.addEventListener('touchmove', ({ touches }) => {
            if (press && !press.opened && Math.hypot(touches[0].clientX - press.x, touches[0].clientY - press.y) > LONG_PRESS_MOVE) release();
        }, { passive: true });
        // The click behind it would close the menu again.
        shell.addEventListener('touchend', event => {
            if (press && press.opened && event.cancelable) event.preventDefault();
            release();
        });
        shell.addEventListener('touchcancel', release);
        registerDisposer(release);
    }
