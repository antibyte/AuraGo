    // Sound and films in the player of the browser. Nothing plays by itself. The browser gets the bytes with the type of the
    // ending, so a file cannot pass itself off as something that is run.

    function mediaTime(seconds) {
        if (!Number.isFinite(seconds)) return '';
        const all = Math.round(seconds);
        const [hours, minutes, rest] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
        const two = value => String(value).padStart(2, '0');
        return hours ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`;
    }

    async function runMediaView(view, tag) {
        const { tab } = view;
        const blob = await view.blob();
        if (!blob || !view.alive()) return;
        runWithInstance(view.target, () => {
            const name = baseName(tab.path);
            const player = document.createElement(tag);
            player.controls = true;
            player.preload = 'auto'; // The file is already in memory, and the first picture shows what the film is.
            player.playsInline = true;
            player.dataset.viewFocus = '';
            player.setAttribute('aria-label', name);
            player.addEventListener('loadedmetadata', bind(() => {
                // A film without a picture track is sound, and the other way round.
                view.facts(mediaTime(player.duration), player.videoWidth ? pictureSizeText({ width: player.videoWidth, height: player.videoHeight }) : '', formatBytes(blob.size));
                view.body.classList.toggle('is-sound', tag === 'audio' || !player.videoWidth);
            }));
            player.addEventListener('error', bind(() => {
                if (!view.alive()) return;
                view.facts();
                view.tools();
                view.broken(tr('codeStudio.mediaBroken', '{{name}} cannot be played', { name }), tr('codeStudio.mediaBrokenHint', 'The file is damaged, or this browser cannot play this kind of recording.'));
            }));
            // Taking the source away also ends a download inside the player.
            view.ends(() => {
                player.pause();
                player.removeAttribute('src');
                player.load();
            });
            // The browser itself pauses what leaves the page, so nothing goes on playing in a tab that is not on screen.
            view.tools(downloadTool(tab));
            view.facts(formatBytes(blob.size));
            view.body.className = `cs-viewer-body is-media${tag === 'audio' ? ' is-sound' : ''}`;
            const box = document.createElement('div');
            box.className = 'cs-media';
            if (tag === 'audio') box.innerHTML = `<span class="cs-media-sign">${csIcon('sound', 34)}</span><strong>${signHTML(name)}</strong>`;
            box.append(player);
            view.body.replaceChildren(box);
            player.src = tabBlobURL(tab, blob);
        });
    }

    registerFileView('audio', { run: view => runMediaView(view, 'audio') });
    registerFileView('video', { run: view => runMediaView(view, 'video') });
