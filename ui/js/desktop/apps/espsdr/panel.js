// Static structure only. All translations, measurements and device values are assigned as text.
(() => {
    'use strict';
    const E = globalThis.ESPDesktop;
    function panel(host, t, tf) {
        host.innerHTML = `<section class="espsdr">
          <header class="es-bar">
            <div class="es-brand">
              <svg width="66" height="32" viewBox="0 0 66 32" aria-hidden="true">
                <path d="M1 17H9L13 12L17 23L22 7L27 27L33 2L38 30L43 9L48 23L53 14L57 17H65" stroke="currentColor" fill="none" stroke-width="2.6" stroke-linejoin="round"/>
              </svg>
              <strong>ESP<span>SDR</span></strong>
            </div>
            <div class="es-link" role="status"><i data-el="led"></i><span data-el="status"></span>
              <b data-el="chip"></b><span data-el="baud"></span></div>
            <select data-el="api" data-label="connection"><option value="serial">Web Serial</option><option value="usb">WebUSB</option></select>
            <button type="button" class="es-primary" data-el="connect"></button>
            <button type="button" data-el="firmware"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="4" y="4" width="12" height="12" rx="2"/><path d="M7 1v3m6-3v3M7 16v3m6-3v3M1 7h3m-3 6h3m12-6h3m-3 6h3M8 8h4v4H8z"/></svg> <span data-tf="firmware"></span></button>
            <button type="button" data-el="settings" aria-expanded="false" data-t="settings"></button>
          </header>
          <div class="es-note" data-el="notice" role="status" hidden></div>
          <div class="es-body">
            <aside data-el="side">
              <fieldset data-el="controls" disabled>
                <label><span><span data-t="frequency"></span> <small>MHz</small></span>
                  <input type="number" value="2412" step="1" min="100" max="6000" data-el="frequency"></label>
                <div class="es-buttons"><button data-el="low">2.442 GHz</button><button data-el="high" disabled>5.500 GHz</button></div>
                <p class="es-warn" data-el="offband" hidden data-t="offband"></p>
                <label>0 Hz · Zero-IF<select data-el="dc"><option value="raw" data-t="raw"></option><option value="fill" data-t="fill"></option><option value="offset" data-t="offset"></option></select></label>
                <div class="es-group"><span data-t="gain"></span><div class="es-buttons">
                  <button data-el="agc" aria-pressed="true">AGC</button><button data-el="manual" data-t="manual" aria-pressed="false"></button></div></div>
                <label><span><span data-t="index"></span> <output data-el="gainText">40</output></span>
                  <input data-el="gain" type="range" min="0" max="80" value="40" disabled></label>
                <p class="es-warn" data-el="clip" data-t="clipping" hidden></p>
                <label data-el="bandGroup"><span><span data-t="band"></span> <small>MHz</small></span>
                  <select data-el="band"><option data-t="open" value="0"></option></select></label>
                <label><span data-t="rate"></span><select data-el="rate"><option value="80000000">80 MS/s · 80 MHz</option></select></label>
                <h3 data-t="capture"></h3>
                <div class="es-buttons"><button data-el="spec" aria-pressed="true" data-t="onchip"></button><button data-el="iq" aria-pressed="false">I/Q</button></div>
                <div class="es-pair">
                  <label>FFT<select data-el="fft"><option>2048</option></select></label>
                  <label data-el="bitsGroup" hidden>I/Q<select data-el="bits"><option value="8">8 + 8 bit</option></select></label>
                  <label data-el="rowGroup"><span data-t="row"></span><select data-el="row"><option value="0" data-t="every"></option><option value="10">10 ms</option><option value="50">50 ms</option></select></label>
                </div>
                <label data-el="detGroup"><span data-t="detector"></span><select data-el="detector"><option value="mean" data-t="mean"></option><option value="max" data-t="max"></option></select></label>
              </fieldset>
              <h3 data-t="display"></h3>
              <label><span><span data-t="floor"></span><output data-el="floorText"></output></span>
                <input type="range" min="-140" max="-40" value="-100" data-el="floor"></label>
              <label><span><span data-t="range"></span><output data-el="rangeText"></output></span>
                <input type="range" min="20" max="120" value="80" data-el="range"></label>
              <label><span data-t="average"></span><select data-el="average">
                <option value="0" data-t="off"></option><option value="0.3" selected>30 %</option><option value="0.65">65 %</option><option value="0.9">90 %</option>
              </select></label>
              <label class="es-check"><input type="checkbox" data-el="hold"><span data-t="hold"></span></label>
              <label class="es-check"><input type="checkbox" data-el="auto"><span data-t="auto"></span></label>
              <label class="es-check"><input type="checkbox" data-el="channels"><span data-t="channels"></span></label>
              <details data-el="gpio" hidden><summary>GPIO</summary>
                <label class="es-check"><input type="checkbox" data-el="enablePins"><span data-t="unlock"></span></label>
                <p class="es-warn" data-t="gpioWarning"></p><div data-el="pins"></div>
              </details>
              <small class="es-credit">ESPARGOS · ESP-WebSDR · Z2Labs<br>
                <a data-el="source" download="esp-sdr-source.zip" data-t="source"></a> · <a data-el="license" download="GPL-3.0.txt">GPLv3+</a>
              </small>
            </aside>
            <section class="es-display">
              <div class="es-tools">
                <span data-el="center"></span>
                <button data-el="slow" hidden>1 MBaud</button>
                <button data-el="pause" disabled data-t="pause"></button>
                <button data-el="clear" data-t="clear"></button>
              </div>
              <div class="es-charts" data-el="charts">
                <div class="es-screen">
                  <div class="es-title"><strong data-t="spectrum"></strong><output data-el="cursor"></output></div>
                  <canvas data-el="spectrum" data-label="spectrum"></canvas>
                  <div class="es-measure" data-el="measure"></div>
                </div>
                <div class="es-grip" role="separator" aria-orientation="horizontal" tabindex="0" data-label="split" data-el="divider" aria-valuemin="26" aria-valuemax="74" aria-valuenow="46"></div>
                <div class="es-screen es-fall">
                  <div class="es-title"><strong data-t="waterfall"></strong><i></i><output data-el="scale"></output></div>
                  <canvas data-el="water" data-label="waterfall"></canvas>
                  <div class="es-empty" data-el="empty">
                    <svg width="54" height="40" viewBox="0 0 54 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                      <circle cx="27" cy="17" r="3" fill="currentColor"/><path d="M27 21v15m-7 0h14M19 9a11 11 0 0 0 0 16M35 9a11 11 0 0 1 0 16M14 4a18 18 0 0 0 0 26M40 4a18 18 0 0 1 0 26"/>
                    </svg>
                    <strong data-el="emptyText" data-t="empty"></strong>
                  </div>
                </div>
              </div>
              <footer class="es-metrics"><span data-el="fps"></span><span data-el="speed"></span><span data-el="time"></span><span data-el="peak"></span><span data-el="crc"></span></footer>
              <small class="es-tips" data-el="tips" data-t="tips"></small>
            </section>
          </div>
          <section class="es-overlay" data-el="overlay" hidden>
            <div class="es-wizard" role="dialog" aria-modal="true" data-label="install">
              <div class="es-title"><strong data-t="install"></strong><small>TurboFlash</small></div>
              <p data-tf="hint.esp_boot"></p>
              <div class="es-version" data-el="version"></div>
              <div data-el="review" hidden>
                <ul data-el="images"></ul>
                <label class="es-check es-warn"><input data-el="consent" type="checkbox"><span data-t="replace"></span></label>
              </div>
              <progress max="1" data-el="progress" hidden></progress>
              <p role="status" data-el="flashStatus"></p>
              <div class="es-buttons"><button data-el="cancel" data-tf="cancel"></button>
                <button data-el="next" class="es-primary" data-tf="choose"></button></div>
            </div>
          </section>
        </section>`;
        const root = host.querySelector('.espsdr');
        const ui = { root };
        for (const el of root.querySelectorAll('[data-el]')) ui[el.dataset.el] = el;
        for (const el of root.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
        for (const el of root.querySelectorAll('[data-tf]')) el.textContent = tf(el.dataset.tf);
        for (const el of root.querySelectorAll('[data-label]')) el.setAttribute('aria-label', t(el.dataset.label));
        ui.progress.setAttribute('aria-label', tf('progress'));
        ui.source.href = E.asset('source.zip');
        ui.license.href = E.asset('GPL-3.0.txt');
        return ui;
    }
    function options(select, values, desired, format = String) {
        select.replaceChildren(...values.map(value => new Option(format(value), String(value))));
        select.value = String(values.includes(desired) ? desired : values[0]);
    }
    function limits(ui, radio, spec) {
        ui.spec.disabled = !radio.canStreamSpectrum;
        ui.spec.setAttribute('aria-pressed', spec);
        ui.iq.setAttribute('aria-pressed', !spec);
        ui.bitsGroup.hidden = spec;
        ui.detGroup.hidden = ui.rowGroup.hidden = !spec;
        // Browser-side I/Q spectra are always DC-free, so filling the center bins has no effect there.
        ui.dc.querySelector('option[value="fill"]').disabled = !spec;
        const rates = radio.rxRates.filter(rate => !spec || radio.spectrumProfiles(rate).length);
        options(ui.rate, rates, +ui.rate.value, r => {
            const rate = +(r / 1e6).toFixed(3);
            return rate + ' MS/s · ' + rate + ' MHz';
        });
        const sizes = spec ? radio.spectrumProfiles(+ui.rate.value).map(p => p[2]) : [512,1024,2048,4096];
        options(ui.fft, sizes, sizes.includes(+ui.fft.value) ? +ui.fft.value : Math.max(...sizes));
    }
    function profile(ui, radio, t) {
        ui.high.disabled = radio.family !== 'C5';
        Object.assign(ui.frequency, radio.frequencyInput());
        if (!radio.validFrequency(+ui.frequency.value)) ui.frequency.value = 2412;
        Object.assign(ui.gain, { min: radio.gainMin, max: radio.gainMax, step: radio.gainStep, value: 40 });
        ui.agc.disabled = !radio.hasHardwareAgc;
        ui.manual.disabled = !radio.hasGain;
        ui.bandGroup.hidden = !radio.bandwidthRange;
        if (radio.bandwidthRange) {
            const [lo, hi, step, fallback] = radio.bandwidthRange;
            const values = [0];
            for (let i = lo; i <= hi; i += step) values.push(i);
            options(ui.band, values, values.includes(20) ? 20 : fallback, v => v || t('open'));
        } else options(ui.band, [0], 0, () => t('open'));
        options(ui.bits, radio.sampleBits, 8, b => b + ' + ' + b + ' bit');
        options(ui.rate, radio.rxRates, Math.max(...radio.rxRates));
        ui.gpio.hidden = !radio.hasGpio || !radio.gpioPins.length;
        ui.gpio.open = ui.enablePins.checked = false;
        ui.pins.replaceChildren();
        for (const { pin } of radio.gpioPins) {
            const group = document.createElement('div');
            group.className = 'es-buttons es-pin';
            group.append('GPIO ' + pin);
            for (const state of ['Z', '0', '1']) {
                const button = document.createElement('button');
                button.textContent = state;
                button.dataset.pin = pin;
                button.setAttribute('aria-label', 'GPIO ' + pin + ' · ' + state);
                group.append(button);
            }
            ui.pins.append(group);
        }
    }
    Object.assign(E, { panel, profile, limits });
})();
