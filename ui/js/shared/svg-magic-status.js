// Shared by the SVG Generator settings and the SVG Magic window.
(() => {
    const setupStates = new Set(['runtime_missing', 'model_missing', 'installing', 'setup_failed']);
    const phases = new Set(['waiting', 'runtime', 'gpu', 'model']);
    const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
    const mib = bytes => number.format(bytes / 1048576);
    const format = (text, values) => text.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
    const backendName = backend => backend === 'cuda' ? 'CUDA' : backend === 'vulkan' ? 'Vulkan' : '';

    // An on-demand backend may admit a conversion while an idle model still holds VRAM.
    function canConvert(data) {
        if (!data?.enabled || !data.desktop_enabled || data.readonly) return false;
        if (data.state === 'ready') return !data.setup?.error && data.can_convert !== false;
        return data.state === 'setup_failed' && data.can_convert === true && data.setup?.error === 'vram_busy';
    }

    function assetName(id, t) {
        if (!id) return '';
        if (id.startsWith('unlimited-svg-mmproj')) return t('svg_magic.setup.asset.projector');
        if (id.startsWith('unlimited-svg-q4')) return t('svg_magic.setup.asset.model');
        if (id.endsWith('-libs')) return t('svg_magic.setup.asset.cuda_libraries');
        return t('svg_magic.setup.asset.runtime');
    }

    function describe(data, t) {
        if (!data.enabled) return { title: t('svg_magic.state.disabled') };
        if (!data.desktop_enabled) return { title: t('svg_magic.state.desktop_disabled') };
        if (data.readonly) return { title: t('svg_magic.state.desktop_readonly') };

        const setup = data.setup || {};
        const device = data.device;
        const gpu = device?.name
            ? [device.name, backendName(device.backend), format(t('svg_magic.setup.memory'), {
                free: number.format(device.free_mib),
                total: number.format(device.total_mib)
            })].filter(Boolean).join(' · ')
            : '';
        const activity = data.state === 'installing' ? setup.phase : data.state;
        if (activity === 'freeing_vram' || activity === 'waiting_for_vram') {
            return { title: t('svg_magic.state.' + activity), gpu };
        }
        if (canConvert(data)) return { title: t('svg_magic.state.ready'), gpu };
        if (!setupStates.has(data.state) && !setup.error) {
            return { title: t('svg_magic.state.' + data.state), gpu };
        }

        const phase = phases.has(setup.phase) ? setup.phase : data.state === 'model_missing' ? 'model' : 'waiting';
        const step = t('svg_magic.setup.phase.' + phase);
        const failure = setup.error || (!data.setup ? data.error : '');
        const download = data.download;
        const asset = assetName(download?.asset || setup.asset, t);
        const total = Number(download?.total) || 0;
        const received = Math.min(total, Math.max(0, Number(download?.downloaded) || 0));
        const progress = !failure && total > 0
            ? {
                total,
                received,
                label: format(t(received === total ? 'svg_magic.setup.verifying' : 'svg_magic.setup.transfer'), {
                    asset, received: mib(received), total: mib(total), percent: Math.floor(100 * received / total)
                })
            }
            : null;
        const seconds = Math.ceil((Date.parse(setup.retry_at) - Date.now()) / 1000);
        return {
            title: failure ? t('svg_magic.setup.failed') : step,
            detail: [failure ? step : '', backendName(setup.backend), progress ? '' : asset].filter(Boolean).join(' · '),
            error: failure ? t('svg_magic.state.' + failure) : '',
            retry: seconds > 0 ? format(t('svg_magic.setup.retry'), { seconds }) : '',
            progress,
            gpu
        };
    }

    function requestError(t, status, code) {
        if (code === 'desktop_disabled') return t('svg_magic.state.desktop_disabled');
        if (status === 401 || status === 403) return t('svg_magic.setup.status_access');
        if (status >= 400) return format(t('svg_magic.setup.status_http'), { status });
        return t('svg_magic.setup.status_unreachable');
    }

    window.AuraSVGMagicStatus = { canConvert, describe, requestError };
})();
