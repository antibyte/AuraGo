// Signal processing runs off the desktop thread. Only validated frames reach this worker.
'use strict';
importScripts('/js/vendor/espsdr/radio.js' + self.location.search);
const { decodeIQ, clippedFraction, spectrum, SpectrumAccumulator } = self.ESPReceiver;
let lastEpoch = -1;
let accumulator;
let startTime;

self.onmessage = ({ data }) => {
    const { epoch, config, bytes, header, n } = data;
    let bins, clipped = false;
    if (header) {
        // ESP-WebSDR convention: mirrored FFT order, half-dB codes referenced to IQ10 full scale.
        bins = Float32Array.from(bytes, (_, j) => bytes[(n + n / 2 - j) % n] / header.step - 84.3);
    } else {
        const iq = decodeIQ(bytes, n, config.bits);
        clipped = clippedFraction(iq, config.bits) > 0.001;
        bins = Float32Array.from(spectrum(iq, config.fft));
    }
    if (config.dc === 'fill') {
        const mid = bins.length / 2;
        const mean = (10 ** (bins[mid - 2] / 10) + 10 ** (bins[mid + 2] / 10)) / 2;
        bins[mid - 1] = bins[mid] = bins[mid + 1] = 10 * Math.log10(mean);
    }
    if (header && config.rowMs) {
        if (epoch !== lastEpoch) accumulator = new SpectrumAccumulator(n, config.maxHold);
        lastEpoch = epoch;
        if (!accumulator.weight) startTime = header.t;
        accumulator.add(bins, header.ffts);
        if (header.t + header.pairs / config.rate - startTime < config.rowMs / 1000) {
            self.postMessage({ epoch });
            return;
        }
        const row = accumulator.finish();
        if (row) {
            self.postMessage({ epoch, bins: row.bins, peak: row.peak }, [row.bins.buffer, row.peak.buffer]);
            return;
        }
    }
    self.postMessage({ epoch, bins, clipped }, [bins.buffer]);
};
