// Shared by the SVG Generator settings and the SVG Magic window.
(() => {
    const setupStates = new Set(['runtime_missing', 'model_missing', 'installing', 'setup_failed']);
    const phases = new Set(['waiting', 'runtime', 'gpu', 'model']);
    const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
    const mib = bytes => number.format(bytes / 1048576);
    const format = (text, values) => text.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
    const backendName = backend => backend === 'cuda' ? 'CUDA' : backend === 'vulkan' ? 'Vulkan' : '';

    function assetName(id, t) {
        if (!id) return '';
        if (id.startsWith('unlimited-svg-mmproj')) return t('setup.asset.projector');
        if (id.startsWith('unlimited-svg-q4')) return t('setup.asset.model');
        if (id.endsWith('-libs')) return t('setup.asset.cuda_libraries');
        return t('setup.asset.runtime');
    }

    function describe(data, t) {
        if (!data.enabled) return { title: t('state.disabled') };
        if (!data.desktop_enabled) return { title: t('state.desktop_disabled') };
        if (data.readonly) return { title: t('state.desktop_readonly') };

        const setup = data.setup || {};
        const device = data.device;
        const gpu = device?.name
            ? [device.name, backendName(device.backend), format(t('setup.memory'), {
                free: number.format(device.free_mib),
                total: number.format(device.total_mib)
            })].filter(Boolean).join(' · ')
            : '';
        if (!setupStates.has(data.state) && !setup.error) {
            return { title: t('state.' + data.state), gpu };
        }

        const phase = phases.has(setup.phase) ? setup.phase : data.state === 'model_missing' ? 'model' : 'waiting';
        const step = t('setup.phase.' + phase);
        const failure = setup.error || (!data.setup ? data.error : '');
        const download = data.download;
        const asset = assetName(download?.asset || setup.asset, t);
        const total = Number(download?.total) || 0;
        const received = Math.min(total, Math.max(0, Number(download?.downloaded) || 0));
        const progress = !failure && total > 0
            ? {
                total,
                received,
                label: format(t(received === total ? 'setup.verifying' : 'setup.transfer'), {
                    asset, received: mib(received), total: mib(total), percent: Math.floor(100 * received / total)
                })
            }
            : null;
        const seconds = Math.ceil((Date.parse(setup.retry_at) - Date.now()) / 1000);
        return {
            title: failure ? t('setup.failed') : step,
            detail: [failure ? step : '', backendName(setup.backend), progress ? '' : asset].filter(Boolean).join(' · '),
            error: failure ? t('state.' + failure) : '',
            retry: seconds > 0 ? format(t('setup.retry'), { seconds }) : '',
            progress,
            gpu
        };
    }

    function requestError(t, status, code) {
        if (code === 'desktop_disabled') return t('state.desktop_disabled');
        if (status === 401 || status === 403) return t('setup.status_access');
        if (status >= 400) return format(t('setup.status_http'), { status });
        return t('setup.status_unreachable');
    }

    window.AuraSVGMagicStatus = { describe, requestError };
})();
