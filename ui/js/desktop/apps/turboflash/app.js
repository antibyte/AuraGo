(function () {
    'use strict';

    const TF = globalThis.AuraTurboFlash;
    const addressText = address => '0x' + address.toString(16).toUpperCase();

    function render(host, id, context) {
        const t = key => context.t('turboflash.' + key);
        const events = new AbortController();
        const signal = events.signal;
        const state = {
            profile: null, files: [], addresses: [], device: null, plan: null, wireError: '',
            result: null, stage: '', request: false, job: null, boot: null, generation: 0, permissionEpoch: 0, ended: false
        };
        let planTimer;
        host.innerHTML = '<div class="tf"><div class="tf-body">' +
            '<header class="tf-header"><p data-t="intro"></p><span class="tf-transport"></span></header>' +
            '<div class="tf-fields">' +
            '<fieldset><legend data-t="target"></legend><label><span data-t="board"></span><select class="tf-board"><option value="" data-t="select_board"></option></select></label>' +
            '<p class="tf-wiring"></p><div class="tf-device-row"><button type="button" class="tf-select" data-t="choose"></button>' +
            '<output class="tf-device"></output></div><p class="tf-policy"></p></fieldset>' +
            '<fieldset class="tf-drop"><legend data-t="firmware"></legend><button type="button" class="tf-browse" data-t="files"></button><input type="file" class="tf-files" hidden data-vd-picker="turboflash" data-vd-picker-path="Downloads">' +
            '<ul class="tf-images"></ul><div class="tf-plan" hidden><h3 data-t="ranges"></h3><ul></ul></div>' +
            '<p class="tf-input-error" role="status"></p></fieldset></div>' +
            '<div class="tf-art" aria-hidden="true"><img alt="" decoding="async" draggable="false"></div></div>' +
            '<div class="tf-run"><label class="tf-erase" hidden><input type="checkbox" class="tf-consent"><span data-t="erase_warning"></span></label>' +
            '<div class="tf-actions"><button type="button" class="tf-start" data-t="start"></button><button type="button" class="tf-stop" data-t="cancel" hidden></button>' +
            '<button type="button" class="tf-boot" data-t="choose_boot" hidden></button></div>' +
            '<div class="tf-run-state"><progress hidden></progress><p class="tf-status" role="status"></p><p class="tf-detail"></p></div></div></div>';
        const get = selector => host.querySelector(selector);
        host.querySelectorAll('[data-t]').forEach(node => { node.textContent = t(node.dataset.t); });
        const groupSelect = get('.tf-board');
        const upload = get('.tf-files');
        const browse = get('.tf-browse');
        const start = get('.tf-start');
        const choose = get('.tf-select');
        const stop = get('.tf-stop');
        const boot = get('.tf-boot');
        const consent = get('.tf-consent');
        const status = get('.tf-status');
        const meter = get('progress');
        meter.setAttribute('aria-label', t('progress'));
        const planList = get('.tf-plan ul');
        const imageList = get('.tf-images');
        const wiring = get('.tf-wiring');
        const artwork = get('.tf-art img');
        const transport = get('.tf-transport');
        const policy = get('.tf-policy');
        const drop = get('.tf-drop');
        const errorGroups = { count: 'format', size: 'format', empty: 'format', alignment: 'address', protocol: 'communication', refused: 'communication', read: 'communication' };
        const localizedError = code => t('error.' + (errorGroups[code] || code));
        const authorize = () => state.ended ? 'unavailable' : state.profile ? TF.availability(state.profile, context.getBootstrap()) : '';

        for (const profile of TF.profiles) {
            let group = [...groupSelect.children].find(node => node.label === profile.family);
            if (!group) {
                group = document.createElement('optgroup');
                group.label = profile.family;
                groupSelect.append(group);
            }
            const option = document.createElement('option');
            option.value = profile.id;
            option.textContent = profile.title;
            group.append(option);
        }

        function defaultOptions() {
            const profile = state.profile;
            artwork.src = window.AuraLazyAssets.versionedURL('/img/turboflash/' + (profile?.artwork || 'logo') + '.webp');
            wiring.textContent = profile ? t('hint.' + profile.hint) : '';
            transport.hidden = !profile;
            transport.textContent = profile?.transport === 'serial' ? 'Web Serial' : 'WebUSB';
            upload.accept = profile ? profile.formats.map(format => '.' + format).join(',') : '';
            upload.multiple = profile?.driver === 'esp';
            get('.tf-erase').hidden = !profile?.eraseChip;
        }

        function stateChanged() {
            if (signal.aborted) return;
            const reason = authorize();
            const running = Boolean(state.job);
            const pending = state.request || running;
            groupSelect.disabled = pending;
            upload.disabled = pending || !state.profile;
            browse.disabled = upload.disabled;
            imageList.querySelectorAll('input, button').forEach(node => { node.disabled = pending; });
            consent.disabled = pending;
            choose.disabled = upload.disabled || Boolean(reason);
            start.disabled = choose.disabled || !state.device || !state.plan || (state.profile?.eraseChip && !consent.checked);
            stop.hidden = !running;
            boot.hidden = !state.boot;
            boot.disabled = state.boot?.picking === true || Boolean(reason);
            policy.textContent = reason ? localizedError(reason) : '';
            get('.tf-device').textContent = state.device ? t('selected') : '';
            get('.tf-input-error').textContent = state.wireError ? localizedError(state.wireError) : '';
            get('.tf-plan').hidden = !state.plan;
            const outcome = state.result;
            const announcement = running ? t('stage.' + state.stage) : outcome ? t(outcome.title) : '';
            if (status.textContent !== announcement) status.textContent = announcement;
            status.dataset.tone = !running && outcome ? outcome.tone : '';
            get('.tf-detail').textContent = !running && outcome?.detail ? localizedError(outcome.detail) : '';
            if (!running) meter.hidden = true;
        }

        function updatePreview() {
            const ranges = state.plan ? TF.affectedRanges(state.profile, state.plan) : [];
            planList.replaceChildren(...ranges.map(range => {
                const item = document.createElement('li');
                item.textContent = addressText(range.start) + ' – ' + addressText(range.end - 1);
                return item;
            }));
        }

        function schedulePlan() {
            clearTimeout(planTimer);
            const generation = ++state.generation;
            state.plan = null;
            state.wireError = '';
            state.result = null;
            consent.checked = false;
            stateChanged();
            if (!state.files.length) return;
            planTimer = setTimeout(async () => {
                try {
                    const plan = await TF.readFirmware(state.profile, state.files, state.addresses);
                    if (generation !== state.generation || signal.aborted) return;
                    if (state.profile.driver === 'esp') TF.checkESPImages(state.profile, plan.segments);
                    state.plan = plan;
                } catch (error) {
                    if (generation !== state.generation || signal.aborted) return;
                    state.wireError = TF.normalizeError(error).code;
                }
                updatePreview();
                stateChanged();
            }, 100);
        }

        function selectedFiles(files) {
            state.files = state.profile ? files : [];
            state.addresses = state.files.map(() => state.files.length === 1 ? addressText(state.profile.start) : '');
            imageList.replaceChildren(...state.files.map((file, index) => {
                const li = document.createElement('li');
                const name = document.createElement('span');
                name.textContent = file.name;
                name.title = file.name;
                li.append(name);
                if (TF.fileKind(file) === 'bin') {
                    const label = document.createElement('label');
                    label.textContent = t('address');
                    const addr = document.createElement('input');
                    addr.value = state.addresses[index];
                    addr.placeholder = '0x…';
                    addr.maxLength = 10;
                    addr.spellcheck = false;
                    addr.addEventListener('input', () => {
                        state.addresses[index] = addr.value.trim();
                        schedulePlan();
                    });
                    label.append(addr);
                    li.append(label);
                }
                return li;
            }));
            schedulePlan();
        }

        browse.addEventListener('click', () => upload.click(), { signal });
        upload.addEventListener('change', () => {
            selectedFiles(Array.from(upload.files).slice(0, 17));
            upload.value = '';
        }, { signal });
        drop.addEventListener('dragover', event => {
            if (event.dataTransfer.types.includes('Files')) event.preventDefault();
        }, { signal });
        drop.addEventListener('drop', event => {
            if (!event.dataTransfer.files.length) return;
            event.preventDefault();
            event.stopPropagation();
            if (!upload.disabled) selectedFiles(Array.from(event.dataTransfer.files).slice(0, 17));
        }, { signal });
        groupSelect.addEventListener('change', () => {
            state.profile = TF.profiles.find(profile => profile.id === groupSelect.value) || null;
            state.device = null;
            defaultOptions();
            selectedFiles([]);
        }, { signal });
        choose.addEventListener('click', async () => {
            if (!state.profile || authorize() || state.request || state.job) return;
            const permissionEpoch = state.permissionEpoch;
            const profile = state.profile;
            state.request = true;
            state.result = null;
            stateChanged();
            try {
                const device = await TF.requestDevice(profile, navigator);
                if (!signal.aborted && !authorize() && permissionEpoch === state.permissionEpoch) {
                    state.device = device;
                    consent.checked = false;
                }
            } catch (error) {
                state.result = { title: 'result.selection', tone: 'error', detail: TF.normalizeError(error).code };
            } finally {
                state.request = false;
                stateChanged();
            }
        }, { signal });
        consent.addEventListener('change', stateChanged, { signal });
        stop.addEventListener('click', () => stopRun('cancelled'), { signal });

        function stopRun(code) {
            state.job?.abort(new TF.FlashError(code));
        }
        function progress(stage, done, total) {
            if (signal.aborted) return;
            state.stage = stage;
            meter.hidden = false;
            if (total) {
                meter.max = total;
                meter.value = done;
            } else meter.removeAttribute('value');
            stateChanged();
        }
        function pickBootloader(profile, touch) {
            return new Promise((resolve, reject) => {
                state.boot = { profile, touch, resolve, reject, picking: false };
                progress('boot');
                boot.focus();
            });
        }
        boot.addEventListener('click', () => {
            const request = state.boot;
            if (!request || request.picking || authorize()) return;
            request.picking = true;
            stateChanged();
            const filters = [0x2341, 0x2a03].flatMap(usbVendorId => request.profile.bootPIDs.map(usbProductId => ({ usbVendorId, usbProductId })));
            // Open the chooser while the click still has browser activation. A second touch
            // brings back a Caterina bootloader that timed out while the chooser was opening.
            let choice;
            try {
                choice = navigator.serial.requestPort({ filters });
            } catch (error) {
                request.reject(error);
                return;
            }
            const wake = request.touch().catch(() => {});
            choice.then(async port => {
                await wake;
                if (state.boot !== request || signal.aborted || state.job?.signal.aborted) return;
                state.boot = null;
                request.resolve(port);
                progress('detect');
            }, error => {
                if (state.boot !== request) return;
                state.boot = null;
                request.reject(error);
            });
        }, { signal });

        start.addEventListener('click', async () => {
            if (start.disabled) return;
            const job = new AbortController();
            state.job = job;
            state.result = null;
            progress('detect');
            try {
                const result = await TF.flash({
                    profile: state.profile, plan: state.plan, device: state.device, signal: job.signal,
                    confirmedErase: consent.checked, progress, authorize, pickBootloader, navigator, stop: stopRun
                });
                state.result = { title: result.manualReset ? 'result.reset' : 'result.ok', tone: 'success' };
            } catch (error) {
                const failure = TF.normalizeError(error);
                state.device = null;
                state.result = {
                    title: failure.verified ? 'result.reset' : failure.modified ? 'result.interrupted' : 'result.failed',
                    tone: failure.verified ? 'success' : 'error', detail: failure.code
                };
            } finally {
                state.boot = null;
                state.job = null;
                consent.checked = false;
                stateChanged();
            }
        }, { signal });

        function onPolicy() {
            const denied = authorize();
            if (denied) {
                state.permissionEpoch++;
                state.device = null;
                stopRun(denied);
            }
            stateChanged();
        }
        document.addEventListener('aurago:desktop-policy', onPolicy, { signal });
        document.addEventListener('aurago:auth-ended', () => {
            state.ended = true;
            onPolicy();
        }, { signal });
        window.addEventListener('pagehide', () => stopRun('cancelled'), { signal });
        context.registerWindowCleanup(id, () => {
            stopRun('cancelled');
            clearTimeout(planTimer);
            events.abort();
            state.files = [];
            state.plan = null;
            state.device = null;
        });
        defaultOptions();
        stateChanged();
    }

    window.TurboFlashApp = { render };
})();
