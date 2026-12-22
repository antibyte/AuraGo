(function () {
    'use strict';

    // Media layers of the timeline's clips (picture strips and waveforms) and the markup of the timeline panel.
    const P = window.VideoStudioParts;
    const clamp = (...args) => P.clamp(...args);
    const esc = (...args) => P.esc(...args);

    // The timeline panel; the layout (video-studio-layout.js) wraps it.
    function timelineMarkup() {
        return `<div class="vs-timeline-body" data-timeline></div>`;
    }
    function clipMedia(s, asset, clip, track, pxPerFrame, width) {
        if (clip.text || !asset.kind) return '';
        const fps = window.VideoStudioTime.rate(s.project);
        const speed = Number(clip.speed) > 0 ? Number(clip.speed) : 1;
        if (track.kind === 'audio' || asset.kind === 'audio') {
            const data = s.media.peaks(asset);
            if (!data || !data.peaks.length) return '';
            const points = Math.max(2, Math.min(600, Math.round(width / 2)));
            const key = [asset.id, clip.offset, clip.duration, points, clip.volume, fps, speed].join('|');
            s.waveCache = s.waveCache || new Map();
            let path = s.waveCache.get(key);
            if (!path) {
                const top = [], bottom = [];
                for (let k = 0; k < points; k++) {
                    const frame = clip.offset + k / (points - 1) * clip.duration * speed;
                    const value = Math.min(1, (data.peaks[Math.min(data.peaks.length - 1, Math.floor(frame / fps * data.perSecond))] || 0) * Math.max(0.15, Math.min(1.6, Number(clip.volume == null ? 1 : clip.volume))));
                    top.push(`${k},${(50 - value * 46).toFixed(1)}`);
                    bottom.unshift(`${k},${(50 + value * 46).toFixed(1)}`);
                }
                path = 'M' + top.join('L') + 'L' + bottom.join('L') + 'Z';
                if (s.waveCache.size > 400) s.waveCache.clear();
                s.waveCache.set(key, path);
            }
            return `<svg class="vs-wave" viewBox="0 0 ${points - 1} 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/></svg>`;
        }
        const thumbs = s.media.thumbs(asset);
        if (!thumbs.length) return '';
        const ratio = clamp((Number(asset.width) || 16) / (Number(asset.height) || 9), 0.45, 2.4);
        const tile = Math.max(24, Math.round(40 * ratio));
        const count = Math.min(48, Math.ceil(width / tile));
        let tiles = '';
        for (let i = 0; i < count; i++) {
            // Source frames through the clip's time map (speed or ramp), so a ramped clip's tiles show what plays there.
            const thumb = window.VideoStudioMedia.pickThumb(thumbs, (clip.offset + window.VideoStudioEffects.clipSource(clip, (i * tile + tile / 2) / pxPerFrame)) / fps);
            if (thumb) tiles += `<i style="left:${i * tile}px;width:${tile}px;background-image:url('${esc(s, thumb.url)}')"></i>`;
        }
        return `<span class="vs-filmstrip">${tiles}</span>`;
    }

    (P.regions = P.regions || {}).timeline = { ws: 'edit', markup: timelineMarkup };
    Object.assign(P, { clipMedia });
})();
