    // AUDIT(Task27 / 2026-06-02): All 28 `.style.*` assignments in this file were reviewed.
    // No tokenizable hard-coded colors/sizes/radii were found. Every match is one of:
    //   - Reading current inline state (parseInt on style.left/top) for drag/persist math
    //   - Writing a dynamic computed value (drag clamp, cascade placement, min/max size)
    //   - Writing a CSS custom property via setProperty('--vd-*' / '--dock-index')
    //   - CSS keyword ('none' for resize, '0px'/'100%' for fullscreen layout)
    // No migration needed for Task 28. See reports/virtual_desktop_js_audit_2026-06-01.md
    // for the line-by-line breakdown (lines 442-1001).

    function renderBuiltinWidget(card, widget) {
        const container = card.querySelector('.vd-widget-builtin');
        if (!container) return;
        if (widget.id === 'builtin-leafy') {
            renderLeafyWidget(container);
        } else if (widget.id === 'builtin-analog-clock') {
            renderAnalogClockWidget(container);
        } else if (widget.id === 'builtin-quickchat') {
            renderQuickChatWidget(container);
        } else if (widget.id === 'builtin-weather') {
            renderWeatherWidget(container, widget);
        } else if (widget.id === 'builtin-sysmon') {
            renderSysmonWidget(container);
        } else if (widget.id === 'builtin-meshcore') {
            renderMeshCoreWidget(container);
        } else if (widget.id === 'builtin-printer') {
            renderPrinterWidget(container);
        } else if (widget.id === 'builtin-fritzbox') {
            renderFritzBoxWidget(container);
        } else if (widget.id === 'builtin-network-cameras') {
            renderNetworkCamerasWidget(container, widget);
        } else {
            container.innerHTML = `<div class="vd-widget-body">${esc(widgetDisplayTitle(widget))}</div>`;
        }
    }

    function ensureAnalogClockSvg(container, svgSize) {
        let svg = container.querySelector('.vd-analog-clock-svg');
        if (!svg) {
            container.innerHTML = `<svg class="vd-analog-clock-svg" viewBox="0 0 200 200" width="${svgSize}" height="${svgSize}">
            <circle cx="100" cy="100" r="95" fill="none" stroke="var(--vd-border)" stroke-width="2"/>
            <g class="vd-clock-ticks"></g>
            <line class="vd-clock-hour" x1="100" y1="100" x2="100" y2="50" stroke="var(--vd-text)" stroke-width="4" stroke-linecap="round"/>
            <line class="vd-clock-minute" x1="100" y1="100" x2="100" y2="30" stroke="var(--vd-text)" stroke-width="2.5" stroke-linecap="round"/>
            <line class="vd-clock-second" x1="100" y1="100" x2="100" y2="25" stroke="var(--vd-accent)" stroke-width="1.2" stroke-linecap="round"/>
            <circle cx="100" cy="100" r="4" fill="var(--vd-accent)"/>
        </svg>`;
            svg = container.querySelector('.vd-analog-clock-svg');
            const ticksG = container.querySelector('.vd-clock-ticks');
            for (let i = 0; i < 12; i++) {
                const angle = (i * 30) * Math.PI / 180, isMain = i % 3 === 0, r1 = isMain ? 78 : 84, r2 = 90;
                const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                [['x1', 100 + r1 * Math.sin(angle)], ['y1', 100 - r1 * Math.cos(angle)], ['x2', 100 + r2 * Math.sin(angle)], ['y2', 100 - r2 * Math.cos(angle)], ['stroke', isMain ? 'var(--vd-text)' : 'var(--vd-muted)'], ['stroke-width', isMain ? '2.5' : '1.2'], ['stroke-linecap', 'round']].forEach(([name, value]) => line.setAttribute(name, value));
                ticksG.appendChild(line);
            }
        }
        if (svg && svg.dataset.clockSize !== String(svgSize)) {
            svg.dataset.clockSize = String(svgSize);
            svg.setAttribute('width', svgSize);
            svg.setAttribute('height', svgSize);
        }
        return svg;
    }

    function updateClockHands(container) {
        const now = new Date();
        const h = now.getHours() % 12, m = now.getMinutes(), s = now.getSeconds();
        const hourAngle = (h + m / 60) * 30, minuteAngle = (m + s / 60) * 6, secondAngle = s * 6;
        const hourHand = container.querySelector('.vd-clock-hour'), minuteHand = container.querySelector('.vd-clock-minute'), secondHand = container.querySelector('.vd-clock-second');
        if (hourHand) hourHand.setAttribute('transform', `rotate(${hourAngle}, 100, 100)`);
        if (minuteHand) minuteHand.setAttribute('transform', `rotate(${minuteAngle}, 100, 100)`);
        if (secondHand) secondHand.setAttribute('transform', `rotate(${secondAngle}, 100, 100)`);
    }

    function renderAnalogClockWidget(container) {
        const size = Math.min(container.parentElement.offsetWidth || 200, container.parentElement.offsetHeight || 200);
        const svgSize = Math.max(80, size - 20);
        ensureAnalogClockSvg(container, svgSize);
        updateClockHands(container);
        if (container._clockTimer) return;
        container._clockTimer = setInterval(() => updateClockHands(container), 1000);
        registerWidgetCleanup(() => {
            clearInterval(container._clockTimer);
            container._clockTimer = 0;
        });
    }

    function renderQuickChatWidget(container) {
        let disposed = false;
        let controller = null;
        const stop = () => {
            controller?.abort();
            if (controller && state.quickChatOwner === controller) {
                state.quickChatOwner = null;
                state.chatBusy = false;
            }
        };
        const onPolicy = event => { if (event.detail?.readonly || event.detail?.enabled === false) stop(); };
        document.addEventListener('aurago:desktop-policy', onPolicy);
        registerWidgetCleanup(() => { disposed = true; stop(); document.removeEventListener('aurago:desktop-policy', onPolicy); });
        container.innerHTML = `<div class="vd-quickchat vd-quickchat-collapsed">
            <div class="vd-quickchat-response"></div>
            <form class="vd-quickchat-form">
                <input class="vd-quickchat-input" autocomplete="off" aria-label="${esc(t('desktop.chat_placeholder'))}" placeholder="${esc(t('desktop.chat_placeholder'))}">
                ${window.AuraDictation ? window.AuraDictation.buttonMarkup({ target: '.vd-quickchat-input', scope: '.vd-quickchat-form', className: 'vd-quickchat-dictate' }) : ''}
                <button class="vd-quickchat-send" type="submit" aria-label="${esc(t('desktop.send'))}">${iconMarkup('chat', 'S', 'vd-quickchat-send-icon', 14)}</button>
            </form>
        </div>`;
        const input = container.querySelector('.vd-quickchat-input');
        const responseEl = container.querySelector('.vd-quickchat-response');
        const wrapper = container.querySelector('.vd-quickchat');
        container.querySelector('form').addEventListener('submit', async (event) => {
            event.preventDefault();
            if (disposed || state.chatBusy || desktopReadonly()) return;
            const message = input.value.trim();
            if (!message) return;
            input.value = '';
            state.chatBusy = true;
            controller = new AbortController();
            const request = controller;
            state.quickChatOwner = request;
            responseEl.textContent = t('desktop.thinking');
            responseEl.classList.add('vd-quickchat-active');
            wrapper.classList.remove('vd-quickchat-collapsed');
            try {
                await sendQuickChatStream(responseEl, message, request.signal);
            } catch (err) {
                if (!disposed && !request.signal.aborted) {
                    const error = document.createElement('p');
                    error.setAttribute('role', 'alert');
                    error.textContent = err.message || t('desktop.quickchat_error');
                    responseEl.appendChild(error);
                }
            } finally {
                if (state.quickChatOwner === request) { state.chatBusy = false; state.quickChatOwner = null; }
            }
        });
    }

    function normalizeQuickChatResponseForPetBubble(text) {
        return String(text || '')
            .replace(/```[\s\S]*?```/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function announceQuickChatResponseToPet(text) {
        const message = normalizeQuickChatResponseForPetBubble(text);
        if (!message) return;
        if (window.PetRuntime && typeof window.PetRuntime.announceAgentResponse === 'function') {
            window.PetRuntime.announceAgentResponse(message);
        } else if (window.PetRuntime && typeof window.PetRuntime.say === 'function') {
            window.PetRuntime.say(message, 'info');
        }
    }

    async function sendQuickChatStream(responseEl, message, signal) {
        let streamingContent = '';
        let petAnnouncementText = '';
        let finalized = false;
        let recoveryMessage = '';
        return new Promise((resolve, reject) => {
            let reader = null;
            const onAbort = () => {
                if (reader) reader.cancel().catch(() => {});
                doReject(new DOMException('Chat cancelled', 'AbortError'));
            };
            signal.addEventListener('abort', onAbort, { once: true });
            function doFinalize() {
                if (finalized) return;
                finalized = true;
                signal.removeEventListener('abort', onAbort);
                if (signal.aborted || !responseEl.isConnected) { resolve(); return; }
                announceQuickChatResponseToPet(petAnnouncementText || streamingContent);
                resolve();
            }
            function doReject(err) {
                if (finalized) return;
                finalized = true;
                signal.removeEventListener('abort', onAbort);
                responseEl.textContent = streamingContent;
                reject(err);
            }
            if (signal.aborted) { onAbort(); return; }
            fetch('/api/desktop/chat/stream', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message }),
                signal
            }).then(response => {
                if (!response.ok) return response.text().then(text => { throw new Error(text || ('HTTP ' + response.status)); });
                reader = response.body.getReader();
                if (signal.aborted || !responseEl.isConnected) { onAbort(); return; }
                const decoder = new TextDecoder();
                let buffer = '';
                function processChunk() {
                    reader.read().then(({ done, value }) => {
                        if (finalized || signal.aborted || !responseEl.isConnected) { onAbort(); return; }
                        if (done) { doFinalize(); return; }
                        buffer += decoder.decode(value, { stream: true });
                        const lines = buffer.split('\n');
                        buffer = lines.pop();
                        for (const line of lines) {
                            if (line.startsWith('data: ')) {
                                const data = line.slice(6).trim();
                                if (data === '[DONE]') { doFinalize(); reader.cancel().catch(() => {}); return; }
                                try {
                                    const parsed = JSON.parse(data);
                                    const event = parsed.event || parsed.type;
                                    if (event === 'error_recovery') recoveryMessage = parsed.detail || parsed.message || '';
                                    if (event === 'error' || event === 'llm_stream_done' && parsed.finish_reason === 'error') {
                                        doReject(new Error(parsed.error || parsed.detail || parsed.message || recoveryMessage || t('desktop.quickchat_error')));
                                        reader.cancel().catch(() => {});
                                        return;
                                    } else if (event === 'llm_stream_delta') {
                                        const content = parsed.content || '';
                                        if (content) {
                                            streamingContent += content;
                                            responseEl.textContent = streamingContent;
                                            responseEl.classList.add('vd-quickchat-active');
                                        }
                                    } else if (event === 'final_response') {
                                        const text = parsed.detail || parsed.message || '';
                                        if (text.trim()) {
                                            petAnnouncementText = text;
                                        }
                                        if (text.trim()) {
                                            streamingContent = text;
                                            responseEl.textContent = text;
                                            responseEl.classList.add('vd-quickchat-active');
                                        }
                                    }
                                } catch (_) {}
                            }
                        }
                        processChunk();
                    }).catch(doReject);
                }
                processChunk();
            }).catch(doReject);
        });
    }

    const WMO_WEATHER = {
        0:  { icon: '\u2600\ufe0f', key: 'desktop.weather_wmo_0' },
        1:  { icon: '\ud83c\udf24\ufe0f', key: 'desktop.weather_wmo_1' },
        2:  { icon: '\u26c5', key: 'desktop.weather_wmo_2' },
        3:  { icon: '\u2601\ufe0f', key: 'desktop.weather_wmo_3' },
        45: { icon: '\ud83c\udf2b\ufe0f', key: 'desktop.weather_wmo_45' },
        48: { icon: '\ud83c\udf2b\ufe0f', key: 'desktop.weather_wmo_48' },
        51: { icon: '\ud83c\udf26\ufe0f', key: 'desktop.weather_wmo_51' },
        53: { icon: '\ud83c\udf26\ufe0f', key: 'desktop.weather_wmo_53' },
        55: { icon: '\ud83c\udf27\ufe0f', key: 'desktop.weather_wmo_55' },
        56: { icon: '\ud83c\udf27\ufe0f', key: 'desktop.weather_wmo_56' },
        57: { icon: '\ud83c\udf27\ufe0f', key: 'desktop.weather_wmo_57' },
        61: { icon: '\ud83c\udf27\ufe0f', key: 'desktop.weather_wmo_61' },
        63: { icon: '\ud83c\udf27\ufe0f', key: 'desktop.weather_wmo_63' },
        65: { icon: '\ud83c\udf27\ufe0f', key: 'desktop.weather_wmo_65' },
        66: { icon: '\ud83c\udf27\ufe0f', key: 'desktop.weather_wmo_66' },
        67: { icon: '\ud83c\udf27\ufe0f', key: 'desktop.weather_wmo_67' },
        71: { icon: '\ud83c\udf28\ufe0f', key: 'desktop.weather_wmo_71' },
        73: { icon: '\ud83c\udf28\ufe0f', key: 'desktop.weather_wmo_73' },
        75: { icon: '\u2744\ufe0f', key: 'desktop.weather_wmo_75' },
        77: { icon: '\u2744\ufe0f', key: 'desktop.weather_wmo_77' },
        80: { icon: '\ud83c\udf26\ufe0f', key: 'desktop.weather_wmo_80' },
        81: { icon: '\ud83c\udf27\ufe0f', key: 'desktop.weather_wmo_81' },
        82: { icon: '\ud83c\udf27\ufe0f', key: 'desktop.weather_wmo_82' },
        85: { icon: '\ud83c\udf28\ufe0f', key: 'desktop.weather_wmo_85' },
        86: { icon: '\ud83c\udf28\ufe0f', key: 'desktop.weather_wmo_86' },
        95: { icon: '\u26c8\ufe0f', key: 'desktop.weather_wmo_95' },
        96: { icon: '\u26c8\ufe0f', key: 'desktop.weather_wmo_96' },
        99: { icon: '\u26c8\ufe0f', key: 'desktop.weather_wmo_99' }
    };

    function wmoInfo(code) {
        const entry = WMO_WEATHER[code];
        if (!entry) return { icon: '\ud83c\udf21\ufe0f', label: t('desktop.weather_wmo_unknown') };
        return { icon: entry.icon, label: t(entry.key) };
    }

    async function renderWeatherWidget(container, widget) {
        const WEATHER_REFRESH_MS = 30 * 60 * 1000;
        const STORAGE_KEY = 'vd-weather-location';
        const DEFAULT_WEATHER_LOCATION = { lat: 52.52, lon: 13.41, name: 'Berlin', country: 'Germany' };
        const card = container && container.closest ? container.closest('.vd-widget') : null;
        const record = (widget && widget.id) ? widget : ((card && card._widgetData) || widget || {});

        container.innerHTML = `<div class="vd-weather">
            <div class="vd-weather-location-row">
                <div class="vd-weather-location-name">${esc('\u2014')}</div>
                <button class="vd-weather-geo-btn" type="button" title="${esc(t('desktop.weather_use_location'))}">\ud83d\udccd</button>
                <button class="vd-weather-edit-btn" type="button" title="${esc(t('desktop.weather_change_location'))}">\u270f\ufe0f</button>
            </div>
            <div class="vd-weather-search-row" hidden>
                <input class="vd-weather-search-input" type="text" placeholder="${esc(t('desktop.weather_search_city'))}" autocomplete="off" spellcheck="false" inputmode="search" enterkeyhint="search" autocapitalize="off">
                <button class="vd-weather-search-btn" type="button">${esc(t('desktop.weather_set'))}</button>
            </div>
            <div class="vd-weather-suggestions" hidden></div>
            <div class="vd-weather-main">
                <div class="vd-weather-loading">${esc(t('desktop.weather_loading'))}</div>
            </div>
            <div class="vd-weather-forecast"></div>
            <div class="vd-weather-updated"></div>
        </div>`;

        const $ = sel => container.querySelector(sel);
        const root = $('.vd-weather');
        const locationName = $('.vd-weather-location-name');
        const searchRow = $('.vd-weather-search-row');
        const searchInput = $('.vd-weather-search-input');
        const searchBtn = $('.vd-weather-search-btn');
        const suggestions = $('.vd-weather-suggestions');
        const mainArea = $('.vd-weather-main');
        const forecastArea = $('.vd-weather-forecast');
        const editBtn = $('.vd-weather-edit-btn');
        const geoBtn = $('.vd-weather-geo-btn');
        const updatedEl = $('.vd-weather-updated');

        let location = null;
        let refreshTimer = null;
        let searchDebounce = null;

        function isWeatherLocation(loc) {
            return !!(loc && typeof loc === 'object' && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lon)));
        }

        function normalizeWeatherLocation(loc) {
            const lat = Number(loc.lat);
            const lon = Number(loc.lon);
            const name = String(loc.name || '').trim() || (lat + ', ' + lon);
            const country = String(loc.country || '');
            return { lat: lat, lon: lon, name: name, country: country };
        }

        function formatWeatherLocationName(loc) {
            return loc.name + (loc.country && loc.country !== loc.name ? ', ' + loc.country : '');
        }

        function readImportedWeatherLocation() {
            try {
                const saved = localStorage.getItem(STORAGE_KEY);
                if (!saved) return null;
                const loc = JSON.parse(saved);
                return isWeatherLocation(loc) ? normalizeWeatherLocation(loc) : null;
            } catch (_) {
                return null;
            }
        }

        function applyWeatherLocationLabel(loc) {
            location = loc;
            locationName.textContent = formatWeatherLocationName(loc);
        }

        async function persistWeatherLocation(loc, imported) {
            if (desktopReadonly() || !record || !record.id) return;
            try {
                await persistWidgetConfig(record, { location: loc }, { skipReload: true });
                try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
            } catch (err) {
                if (!imported) {
                    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(loc)); } catch (_) {}
                    showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.widget_update_failed') });
                }
            }
        }

        function saveLocation(loc) {
            if (!isWeatherLocation(loc)) return;
            const next = normalizeWeatherLocation(loc);
            applyWeatherLocationLabel(next);
            persistWeatherLocation(next, false);
        }

        async function fetchWeather() {
            if (!location) return;
            const url = 'https://api.open-meteo.com/v1/forecast?latitude=' +
                encodeURIComponent(location.lat) + '&longitude=' + encodeURIComponent(location.lon) +
                '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m' +
                '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=6';
            try {
                const res = await fetch(url);
                if (!res.ok) throw new Error('HTTP');
                const data = await res.json();
                renderWeatherData(data);
            } catch (_) {
                mainArea.innerHTML = '<div class="vd-weather-error">' + esc(t('desktop.weather_load_error', { error: t('desktop.weather_network_error') })) + '</div>';
            }
        }

        function renderWeatherData(data) {
            const c = data.current;
            const d = data.daily;
            if (!c || !d) return;
            const wmo = wmoInfo(c.weather_code);
            mainArea.innerHTML = '<div class="vd-weather-icon">' + wmo.icon + '</div>' +
                '<div class="vd-weather-info">' +
                    '<div class="vd-weather-temp">' + Math.round(c.temperature_2m) + '\u00b0</div>' +
                    '<div class="vd-weather-condition">' + esc(wmo.label) + '</div>' +
                    '<div class="vd-weather-meta">' +
                        '<div class="vd-weather-meta-item"><span class="vd-weather-meta-icon">\ud83c\udf21\ufe0f</span>' + Math.round(c.apparent_temperature) + '\u00b0</div>' +
                        '<div class="vd-weather-meta-item"><span class="vd-weather-meta-icon">\ud83d\udca7</span>' + Math.round(c.relative_humidity_2m) + '%</div>' +
                        '<div class="vd-weather-meta-item"><span class="vd-weather-meta-icon">\ud83d\udca8</span>' + esc(t('desktop.weather_wind_kmh', { speed: Math.round(c.wind_speed_10m) })) + '</div>' +
                    '</div>' +
                '</div>';
            const days = (d.time || []).slice(0, 6);
            forecastArea.innerHTML = days.map((date, i) => {
                const dt = new Date(date + 'T12:00:00');
                const weatherLocale = String(window.SYSTEM_LANG || document.documentElement.lang || 'en');
                const dayName = dt.toLocaleDateString(weatherLocale, { weekday: 'short' }).slice(0, 2).toUpperCase();
                const dwm = wmoInfo(d.weather_code[i]);
                return '<div class="vd-weather-day' + (i === 0 ? ' is-today' : '') + '">' +
                    '<div class="vd-weather-day-name">' + esc(dayName) + '</div>' +
                    '<div class="vd-weather-day-icon">' + dwm.icon + '</div>' +
                    '<div class="vd-weather-day-temps">' +
                        '<div class="vd-weather-day-temp-high">' + Math.round(d.temperature_2m_max[i]) + '\u00b0</div>' +
                        '<div class="vd-weather-day-temp-low">' + Math.round(d.temperature_2m_min[i]) + '\u00b0</div>' +
                    '</div>' +
                '</div>';
            }).join('');
            updatedEl.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            root.classList.add('is-ready');
        }

        async function searchLocations(query) {
            if (!query || query.length < 2) {
                suggestions.hidden = true;
                suggestions.innerHTML = '';
                return;
            }
            try {
                const url = 'https://geocoding-api.open-meteo.com/v1/search?name=' +
                    encodeURIComponent(query) + '&count=6&language=en&format=json';
                const res = await fetch(url);
                const data = await res.json();
                const results = (data.results || []).slice(0, 6);
                suggestions.innerHTML = results.map(r =>
                    '<button class="vd-weather-suggestion" type="button" data-lat="' + esc(String(r.latitude)) + '" data-lon="' + esc(String(r.longitude)) + '" data-name="' + esc(r.name) + '" data-country="' + esc(r.country || '') + '">' +
                        esc(r.name) + (r.admin1 ? ', ' + esc(r.admin1) : '') + (r.country ? ', ' + esc(r.country) : '') +
                    '</button>'
                ).join('');
                suggestions.hidden = results.length === 0;
            } catch (_) {
                suggestions.hidden = true;
            }
        }

        async function geolocate() {
            if (!navigator.geolocation) {
                showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.weather_geolocation_unavailable') });
                return;
            }
            geoBtn.disabled = true;
            navigator.geolocation.getCurrentPosition(async (pos) => {
                geoBtn.disabled = false;
                const lat = pos.coords.latitude.toFixed(3);
                const lon = pos.coords.longitude.toFixed(3);
                saveLocation({ lat: parseFloat(lat), lon: parseFloat(lon), name: lat + ', ' + lon, country: '' });
                fetchWeather();
            }, () => {
                geoBtn.disabled = false;
            }, { timeout: 10000, maximumAge: 300000 });
        }

        root.addEventListener('click', function (event) {
            const btn = event.target.closest('button');
            if (!btn) return;
            if (btn.classList.contains('vd-weather-edit-btn')) {
                const opening = searchRow.hidden;
                searchRow.hidden = !opening;
                if (opening) {
                    searchInput.value = '';
                    setTimeout(function () { searchInput.focus(); }, 10);
                }
                suggestions.hidden = true;
            } else if (btn.classList.contains('vd-weather-geo-btn')) {
                geolocate();
            } else if (btn.classList.contains('vd-weather-search-btn')) {
                searchLocations(searchInput.value.trim());
            } else if (btn.classList.contains('vd-weather-suggestion')) {
                saveLocation({
                    lat: parseFloat(btn.dataset.lat),
                    lon: parseFloat(btn.dataset.lon),
                    name: btn.dataset.name,
                    country: btn.dataset.country
                });
                searchRow.hidden = true;
                suggestions.hidden = true;
                searchInput.value = '';
                fetchWeather();
            }
        });

        searchInput.addEventListener('input', () => {
            clearTimeout(searchDebounce);
            searchDebounce = setTimeout(() => searchLocations(searchInput.value.trim()), 300);
        });

        searchBtn.addEventListener('click', () => searchLocations(searchInput.value.trim()));

        searchInput.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                searchLocations(searchInput.value.trim());
            } else if (event.key === 'Escape') {
                searchRow.hidden = true;
                suggestions.hidden = true;
            }
        });

        const fromConfig = record && record.config && isWeatherLocation(record.config.location)
            ? normalizeWeatherLocation(record.config.location)
            : null;
        const imported = fromConfig ? null : readImportedWeatherLocation();
        applyWeatherLocationLabel(fromConfig || imported || DEFAULT_WEATHER_LOCATION);
        if (!fromConfig) persistWeatherLocation(location, !!imported);
        fetchWeather();

        refreshTimer = setInterval(fetchWeather, WEATHER_REFRESH_MS);
        registerWidgetCleanup(() => {
            if (refreshTimer) clearInterval(refreshTimer);
            clearTimeout(searchDebounce);
        });
    }

    function widgetWidth() {
        return Math.max(1, Math.min(WIDGET_WIDTH, (($('vd-workspace')?.clientWidth) || window.innerWidth) - 16));
    }

    function snapWidgetPosition(x, y, w, h) {
        const pos = clampToWorkspace(Math.round(x / WIDGET_GRID) * WIDGET_GRID, Math.round(y / WIDGET_GRID) * WIDGET_GRID, w, h);
        // Round clamped edges inward so every position stays on the same grid.
        return { x: Math.floor(pos.x / WIDGET_GRID) * WIDGET_GRID, y: Math.floor(pos.y / WIDGET_GRID) * WIDGET_GRID };
    }

    function defaultWidgetBounds(widget, index) {
        const workspace = $('vd-workspace');
        const workspaceWidth = (workspace && workspace.clientWidth) || window.innerWidth;
        const width = widgetWidth();
        const top = 8;
        const gap = 8;
        const right = Math.max(8, workspaceWidth - width - 8);
        const widgetID = String(widget && widget.id || '');
        if (widgetID === 'builtin-printer') return { x: 8, y: top, w: width, h: 320 };
        if (widgetID === 'builtin-fritzbox') return { x: 8, y: top + 320 + gap, w: width, h: 300 };
        if (widgetID === 'builtin-quickchat') {
            return { x: Math.max(12, Math.round((workspaceWidth - width) / 2)), y: top, w: width, h: 56 };
        }
        if (widgetID === 'builtin-weather') {
            return { x: right, y: top, w: width, h: 220 };
        }
        if (widgetID === 'builtin-sysmon') {
            return { x: right, y: top + 220 + gap, w: width, h: 220 };
        }
        if (widgetID === 'builtin-meshcore') {
            return { x: right, y: top + 2 * (220 + gap), w: width, h: 220 };
        }
        if (widgetID === 'builtin-network-cameras') {
            return { x: right, y: top + 3 * (220 + gap), w: width, h: 260 };
        }
        const height = 56;
        return { x: right, y: top + index * (height + gap), w: width, h: height };
    }

    // Rectangles of the other widgets that already stand on the desktop.
    function placedWidgetRects(ignoreId) {
        const host = $('vd-widgets');
        if (!host) return [];
        const rects = [];
        host.querySelectorAll(':scope > .vd-widget[data-widget-id]').forEach(card => {
            if (card.dataset.widgetId === String(ignoreId || '')) return;
            const data = card._widgetData || {};
            rects.push({
                x: parseInt(card.style.left, 10) || Number(data.x || data.X || 0) || 0,
                y: parseInt(card.style.top, 10) || Number(data.y || data.Y || 0) || 0,
                w: Math.round(card.offsetWidth) || Number(data.w || data.W || 0) || WIDGET_WIDTH,
                h: Math.round(card.offsetHeight) || Number(data.h || data.H || 0) || WIDGET_MIN_HEIGHT
            });
        });
        return rects;
    }

    function widgetRectsOverlap(a, b) {
        return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }

    // A widget never opens on top of another one: its default slot is only used
    // while that slot is free, otherwise the first free grid slot wins (right
    // column first, top to bottom, then towards the left).
    function freeWidgetSlot(rect, ignoreId) {
        const taken = placedWidgetRects(ignoreId);
        if (!taken.some(other => widgetRectsOverlap(rect, other))) return { x: rect.x, y: rect.y, auto: false };
        const workspace = $('vd-workspace');
        const workspaceWidth = (workspace && workspace.clientWidth) || window.innerWidth;
        const workspaceHeight = (workspace && workspace.clientHeight) || window.innerHeight;
        const gap = 8;
        const right = Math.max(8, workspaceWidth - rect.w - 8);
        const bottom = Math.max(8, workspaceHeight - rect.h - 8);
        for (let y = 8; y <= bottom; y += rect.h + gap) {
            for (let x = right; x >= 8; x -= rect.w + gap) {
                const candidate = { x: x, y: y, w: rect.w, h: rect.h };
                if (taken.some(other => widgetRectsOverlap(candidate, other))) continue;
                const snapped = snapWidgetPosition(x, y, rect.w, rect.h);
                return { x: snapped.x, y: snapped.y, auto: true };
            }
        }
        return { x: rect.x, y: rect.y, auto: false };
    }

    function widgetBounds(widget, index) {
        const fallback = defaultWidgetBounds(widget, index);
        const h = Number(widget.h || widget.H || 0);
        const height = h > 16 ? h : fallback.h;
        const placed = Number(widget.x || widget.X || 0) > 0 || Number(widget.y || widget.Y || 0) > 0;
        const pos = snapWidgetPosition(
            Number(widget.x || widget.X || fallback.x) || fallback.x,
            Number(widget.y || widget.Y || fallback.y) || fallback.y,
            fallback.w, height
        );
        const bounds = { x: pos.x, y: pos.y, w: fallback.w, h: height, auto: false };
        // A widget that was never placed opens on a free slot when another
        // widget already stands on its default one.
        if (!placed) {
            const free = freeWidgetSlot(bounds, widget && widget.id);
            bounds.x = free.x;
            bounds.y = free.y;
            bounds.auto = free.auto;
        }
        return bounds;
    }

    function isWidgetInteractiveTarget(target) { return !!(target && target.closest && target.closest('button, input, textarea, select, option, a[href], [contenteditable="true"], [contenteditable=""]')); }

    function wireDraggableWidget(card, widget) {
        const handle = card; let drag = null;
        function finishDrag(event) {
            if (!drag) return;
            if (event && event.pointerId != null && event.pointerId !== drag.pointerId) return;
            if (drag.holdTimer) window.clearTimeout(drag.holdTimer);
            if (event && handle.hasPointerCapture && handle.hasPointerCapture(drag.pointerId)) {
                handle.releasePointerCapture(drag.pointerId);
            }
            card.classList.remove('vd-dragging');
            document.body.classList.remove('vd-touch-drag-active');
            if (drag.moved) {
                persistWidgetBounds(card._widgetData || widget, card);
                if (event) event.preventDefault();
            }
            drag = null;
        }
        handle.addEventListener('pointerdown', event => {
            if (desktopReadonly()) return;
            if (window.getComputedStyle(card).position !== 'absolute') return;
            if (widgetIsPinned(card._widgetData || widget)) return;
            if (event.button !== 0 || isWidgetInteractiveTarget(event.target)) return;
            const touchDrag = isTouchLikePointer(event);
            drag = {
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                left: parseInt(card.style.left, 10) || 0,
                top: parseInt(card.style.top, 10) || 0,
                moved: false,
                ready: !touchDrag,
                touchDrag,
                holdTimer: 0
            };
            if (touchDrag) {
                drag.holdTimer = window.setTimeout(() => {
                    if (drag) drag.ready = true;
                }, TOUCH_DRAG_HOLD_MS);
            }
            handle.setPointerCapture(event.pointerId);
        });
        handle.addEventListener('pointermove', event => {
            if (!drag) return;
            const dx = event.clientX - drag.x;
            const dy = event.clientY - drag.y;
            if (card.__vdLongPressTriggered) return;
            if (drag.touchDrag && !drag.ready) {
                if (Math.hypot(dx, dy) > LONG_PRESS_MOVE_TOLERANCE) finishDrag(event);
                return;
            }
            if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
            drag.moved = true;
            card.classList.add('vd-dragging');
            if (drag.touchDrag) document.body.classList.add('vd-touch-drag-active');
            const pos = snapWidgetPosition(drag.left + dx, drag.top + dy, card.offsetWidth, card.offsetHeight);
            card.style.left = pos.x + 'px';
            card.style.top = pos.y + 'px';
        });
        handle.addEventListener('pointerup', finishDrag);
        handle.addEventListener('pointercancel', finishDrag);
    }

    function widgetConfig(widget) {
        const cfg = widget && widget.config;
        return cfg && typeof cfg === 'object' && !Array.isArray(cfg) ? Object.assign({}, cfg) : {};
    }

    function updateBootstrapWidget(updated) {
        const boot = state.bootstrap;
        if (!boot || !updated || !updated.id) return;
        ['widgets', 'all_widgets'].forEach(function (key) {
            const list = boot[key];
            if (!Array.isArray(list)) return;
            const idx = list.findIndex(function (item) { return item && item.id === updated.id; });
            if (idx >= 0) list[idx] = Object.assign({}, list[idx], updated);
        });
    }

    function syncLiveWidgetRecord(widget, extras) {
        if (!widget) return widget;
        if (extras) Object.assign(widget, extras);
        updateBootstrapWidget(widget);
        if (widget.id) {
            const card = document.querySelector('.vd-widget[data-widget-id="' + cssSel(widget.id) + '"]');
            if (card) card._widgetData = widget;
        }
        return widget;
    }

    async function persistWidgetRecord(widget, extras, options) {
        const opts = options || {};
        const payload = Object.assign({}, widget, extras || {});
        if (widgetShouldAutoSize(payload)) {
            delete payload.w;
            delete payload.h;
        }
        await api('/api/desktop/widgets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        syncLiveWidgetRecord(widget, extras);
        if (!opts.skipReload) await loadBootstrap();
        return widget;
    }

    async function persistWidgetConfig(widget, patch, options) {
        const config = Object.assign(widgetConfig(widget), patch || {});
        return persistWidgetRecord(widget, { config: config }, options);
    }

    async function toggleWidgetAutoSize(widget) {
        if (!widget || !widget.id || desktopReadonly()) return;
        const nextEnabled = !widgetShouldAutoSize(widget);
        const extras = { config: Object.assign(widgetConfig(widget), { auto_size: nextEnabled }) };
        if (!nextEnabled) {
            const card = document.querySelector('.vd-widget[data-widget-id="' + cssSel(widget.id) + '"]');
            if (card) {
                extras.x = parseInt(card.style.left, 10) || widget.x || 0;
                extras.y = parseInt(card.style.top, 10) || widget.y || 0;
                extras.w = Math.round(card.offsetWidth);
                extras.h = Math.round(card.offsetHeight);
            }
        }
        try {
            await persistWidgetRecord(widget, extras);
        } catch (_) {
            showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.widget_update_failed') });
        }
    }

    async function toggleWidgetPinned(widget) {
        if (!widget || !widget.id || desktopReadonly()) return;
        const nextPinned = !widgetIsPinned(widget);
        const extras = { config: Object.assign(widgetConfig(widget), { pinned: nextPinned }) };
        if (nextPinned) {
            // Freeze the position the widget is standing on right now, not the one from the last record.
            const card = document.querySelector('.vd-widget[data-widget-id="' + cssSel(widget.id) + '"]');
            if (card) {
                extras.x = parseInt(card.style.left, 10) || widget.x || 0;
                extras.y = parseInt(card.style.top, 10) || widget.y || 0;
            }
        }
        try {
            await persistWidgetRecord(widget, extras);
        } catch (_) {
            showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.widget_update_failed') });
        }
    }

    async function persistWidgetBounds(widget, card) {
        if (widgetIsPinned(widget)) return;
        const updated = Object.assign({}, widget, {
            x: parseInt(card.style.left, 10) || 0,
            y: parseInt(card.style.top, 10) || 0,
            w: Math.round(card.offsetWidth),
            h: Math.round(card.offsetHeight)
        });
        try {
            await api('/api/desktop/widgets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updated)
            });
            await loadBootstrap();
        } catch (_) {
            showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.widget_update_failed') });
        }
    }

    async function renderWidgetFrame(card, widget) {
        card.innerHTML = `<div class="vd-widget-body">${esc(t('desktop.loading'))}</div>`;
        const path = widgetFramePath(widget);
        try {
            const src = await desktopEmbedURL(path, { widget_id: widget.id });
            await ensureDesktopEmbedHasContent(src);
            card.replaceChildren(makeSandboxedFrame(src, widget.app_id, widget.id, '', 'vd-widget-frame', widget.title || widget.id));
            scheduleWidgetAutoSize(card.closest('.vd-widget'), widget);
        } catch (err) {
            card.innerHTML = `<div class="vd-widget-body">${esc(t('desktop.load_failed'))}</div>`;
            scheduleWidgetAutoSize(card.closest('.vd-widget'), widget);
        }
    }

    async function reloadWidgetFrame(widgetId, options) {
        const card = document.querySelector(`.vd-widget[data-widget-id="${cssSel(String(widgetId || ''))}"]`);
        const frameWrap = card && card.querySelector('.vd-widget-frame-wrap');
        const widget = card && card._widgetData;
        if (!card || !frameWrap || !widget || !widget.entry) throw new Error('Widget frame is unavailable.');
        const reason = String(options && options.reason || '');
        if (reason === 'error' && card._widgetStreamErrorReloaded) return false;
        const now = Date.now();
        if (now - Number(card._widgetStreamReloadAt || 0) < 2000) return false;
        card._widgetStreamReloadAt = now;
        card._widgetStreamErrorReloaded = reason === 'error';
        await renderWidgetFrame(frameWrap, widget);
        return true;
    }

    function widgetFramePath(widget) {
        return widget.app_id
            ? 'Apps/' + widget.app_id + '/' + widget.entry
            : 'Widgets/' + widget.entry;
    }

    function appIsBroken(app) {
        return !!(app && (app.health === 'broken' || app.health_reason));
    }

    function brokenAppLabel(app) {
        return appIsBroken(app) ? `<span class="vd-app-health" title="${esc(t('desktop.app_missing_entry'))}">!</span>` : '';
    }

    // Start menu categories in rail order. Labels come from desktop.category_<id>; "installed"
    // collects non-builtin apps without a known category. Mirrors desktop.DesktopAppCategories()
    // in internal/desktop/types.go (TestDesktopStartMenuCategoriesStayInSync).
    const START_MENU_CATEGORIES = [
        { id: 'office', icon: 'writer' },
        { id: 'media', icon: 'audio-player' },
        { id: 'creative', icon: 'pixel' },
        { id: 'ai', icon: 'agent-chat' },
        { id: 'dev', icon: 'code' },
        { id: 'system', icon: 'settings' },
        { id: 'comms', icon: 'phone' },
        { id: 'games', icon: 'chess' },
        { id: 'installed', icon: 'software-store' }
    ];
    const START_CATEGORY_KEY = 'aurago.desktop.startCategory.v1';
    const START_RECENT_KEY = 'aurago.desktop.recentApps.v1';
    const START_HOVER_INTENT_MS = 140;
    const START_SWITCH_MS = 420;
    let startCategoryHoverTimer = 0;
    let startPaneSwitchTimer = 0;

    function startAppCategory(app) {
        const id = String((app && app.category) || '').toLowerCase();
        if (id && id !== 'installed' && START_MENU_CATEGORIES.some(category => category.id === id)) return id;
        return app && app.builtin ? 'system' : 'installed';
    }

    function startCategoryLabel(id) {
        return id === 'recent' ? t('desktop.recent_apps') : t('desktop.category_' + id);
    }

    function startCategoryIcon(id) {
        if (id === 'recent') return 'refresh';
        if (id === 'all') return 'apps';
        const category = START_MENU_CATEGORIES.find(entry => entry.id === id);
        return category ? category.icon : 'apps';
    }

    function compareAppsByName(a, b) {
        return appName(a).localeCompare(appName(b), undefined, { sensitivity: 'base' });
    }

    // Groups the visible apps per category and lists the rail entries that have content:
    // "recent" only with history, "all", then every category with at least one app.
    function startMenuModel() {
        const allApps = startMenuApps();
        const groups = new Map(START_MENU_CATEGORIES.map(category => [category.id, []]));
        allApps.forEach(app => groups.get(startAppCategory(app)).push(app));
        groups.forEach(list => list.sort(compareAppsByName));
        const recentApps = readJSONStorage(START_RECENT_KEY, []).slice(0, 5).map(id => allApps.find(app => app.id === id)).filter(Boolean);
        const recentFiles = readRecentFiles().slice(0, 5);
        const rail = [];
        if (recentApps.length || recentFiles.length) rail.push({ id: 'recent', count: 0 });
        rail.push({ id: 'all', count: allApps.length });
        START_MENU_CATEGORIES.forEach(category => {
            const apps = groups.get(category.id);
            if (apps.length) rail.push({ id: category.id, count: apps.length });
        });
        return { allApps, groups, recentApps, recentFiles, rail };
    }

    function activeStartCategory(model) {
        const wanted = state.startCategory || String(readJSONStorage(START_CATEGORY_KEY, 'all') || 'all');
        state.startCategory = model.rail.some(entry => entry.id === wanted) ? wanted : 'all';
        return state.startCategory;
    }

    function startAppItemMarkup(app, index, extraClass) {
        return `<button class="vd-start-item${extraClass ? ' ' + extraClass : ''}" type="button" data-app-id="${esc(app.id)}" style="--start-index:${Math.min(index, 16)}">
            ${iconMarkup(iconForApp(app), iconGlyph(app), 'vd-sprite-start-item', 30)}
            <span>${esc(appName(app))}${brokenAppLabel(app)}</span>
        </button>`;
    }

    function startFileItemMarkup(entry, index) {
        return `<button class="vd-start-item vd-start-recent-file" type="button" data-recent-path="${esc(entry.path)}" style="--start-index:${Math.min(index, 16)}">
            ${iconMarkup('documents', entry.name.slice(0, 2), 'vd-sprite-start-item', 30)}
            <span>${esc(entry.name)}</span>
        </button>`;
    }

    function startSectionMarkup(label, items) {
        return `<section class="vd-start-section">${label ? `<div class="vd-start-recent-label vd-start-section-label">${esc(label)}</div>` : ''}<div class="vd-start-grid">${items}</div></section>`;
    }

    function startEmptyMarkup(text) {
        return `<div class="vd-start-empty">${esc(text)}</div>`;
    }

    function renderStartRail(model, active) {
        const rail = $('vd-start-rail');
        if (!rail) return;
        const firstCategory = model.rail.findIndex(entry => entry.id !== 'recent' && entry.id !== 'all');
        let html = '<span class="vd-start-rail-indicator" aria-hidden="true"></span>';
        model.rail.forEach((entry, index) => {
            if (index === firstCategory) html += '<span class="vd-start-rail-separator" aria-hidden="true"></span>';
            const label = startCategoryLabel(entry.id);
            const selected = entry.id === active;
            html += `<button class="vd-start-category" type="button" role="tab" data-category="${esc(entry.id)}" aria-label="${esc(label)}" title="${esc(label)}" aria-selected="${selected ? 'true' : 'false'}" tabindex="${selected ? '0' : '-1'}" style="--start-index:${index}">
                ${iconMarkup(startCategoryIcon(entry.id), label.slice(0, 1), 'vd-start-category-icon', 20)}
                <span class="vd-start-category-label">${esc(label)}</span>
                ${entry.count ? `<span class="vd-start-category-count">${entry.count}</span>` : ''}
            </button>`;
        });
        rail.innerHTML = html;
        rail.querySelectorAll('.vd-start-category').forEach(btn => {
            const id = btn.dataset.category;
            btn.addEventListener('click', () => selectStartCategory(id, { clearQuery: true }));
            // Hover switches after a short intent delay (mouse only), so a diagonal move towards
            // the pane does not flip through every category on the way.
            btn.addEventListener('pointerenter', event => {
                if (event.pointerType && event.pointerType !== 'mouse') return;
                window.clearTimeout(startCategoryHoverTimer);
                if (state.startQuery.trim()) return;
                startCategoryHoverTimer = window.setTimeout(() => selectStartCategory(id), START_HOVER_INTENT_MS);
            });
            btn.addEventListener('pointerleave', () => window.clearTimeout(startCategoryHoverTimer));
            btn.addEventListener('keydown', handleStartRailKeydown);
        });
        positionStartRailIndicator();
    }

    // The active category's pill slides along the rail (desktop-start-menu.css transitions its
    // transform from --vd-rail-y); the horizontal mobile rail hides it.
    function positionStartRailIndicator(options) {
        const rail = $('vd-start-rail');
        if (!rail) return;
        const indicator = rail.querySelector('.vd-start-rail-indicator');
        const active = rail.querySelector('.vd-start-category[aria-selected="true"]');
        if (!indicator) return;
        if (!active) { indicator.style.opacity = '0'; return; }
        // Measuring needs layout: a hidden menu reports 0, so openStartMenu() positions again
        // once the panel is visible, without the slide (instant).
        const instant = !!(options && options.instant);
        if (instant) indicator.style.transition = 'none';
        rail.style.setProperty('--vd-rail-y', active.offsetTop + 'px');
        rail.style.setProperty('--vd-rail-h', active.offsetHeight + 'px');
        indicator.style.opacity = '';
        if (instant) { void indicator.offsetWidth; indicator.style.transition = ''; }
    }

    function handleStartRailKeydown(event) {
        const rail = $('vd-start-rail');
        if (!rail) return;
        const buttons = [...rail.querySelectorAll('.vd-start-category')];
        const idx = buttons.indexOf(event.currentTarget);
        if (idx < 0) return;
        let next = -1;
        if (event.key === 'ArrowDown') next = Math.min(buttons.length - 1, idx + 1);
        else if (event.key === 'ArrowUp') next = Math.max(0, idx - 1);
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = buttons.length - 1;
        else if (event.key === 'ArrowRight') {
            event.preventDefault();
            event.stopPropagation();
            selectStartCategory(buttons[idx].dataset.category, { clearQuery: true });
            const first = $('vd-start-apps').querySelector('.vd-start-item');
            if (first) first.focus();
            return;
        } else return;
        event.preventDefault();
        event.stopPropagation();
        selectStartCategory(buttons[next].dataset.category, { focus: true, clearQuery: true });
    }

    function focusStartCategory(id) {
        const rail = $('vd-start-rail');
        const btn = rail && [...rail.querySelectorAll('.vd-start-category')].find(entry => entry.dataset.category === id);
        if (btn) btn.focus();
    }

    // Switching only re-renders the pane; the rail keeps its buttons, hover and focus.
    function selectStartCategory(id, options) {
        options = options || {};
        window.clearTimeout(startCategoryHoverTimer);
        let leavingSearch = false;
        if (options.clearQuery && state.startQuery.trim()) {
            // Leaving a search keeps the rail (and the clicked button) in place; only the pane changes.
            state.startQuery = '';
            const search = $('vd-start-search');
            if (search) search.value = '';
            const menu = $('vd-start-menu');
            if (menu) menu.classList.remove('vd-start-searching');
            leavingSearch = true;
        }
        const model = startMenuModel();
        if (!model.rail.some(entry => entry.id === id)) return;
        const changed = state.startCategory !== id || leavingSearch;
        state.startCategory = id;
        writeJSONStorage(START_CATEGORY_KEY, id);
        const rail = $('vd-start-rail');
        if (rail) rail.querySelectorAll('.vd-start-category').forEach(btn => {
            const on = btn.dataset.category === id;
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
            btn.tabIndex = on ? 0 : -1;
        });
        positionStartRailIndicator();
        if (changed) renderStartPane(model, id, { switching: true });
        if (options.focus) focusStartCategory(id);
    }

    function playStartPaneSwitch(head, host) {
        if (!animationsEnabled()) return;
        window.clearTimeout(startPaneSwitchTimer);
        [head, host].forEach(el => {
            if (!el) return;
            el.classList.remove('vd-start-pane-switching');
            void el.offsetWidth;
            el.classList.add('vd-start-pane-switching');
        });
        startPaneSwitchTimer = window.setTimeout(() => [head, host].forEach(el => el && el.classList.remove('vd-start-pane-switching')), START_SWITCH_MS);
    }

    function renderStartPane(model, active, options) {
        const head = $('vd-start-pane-head');
        const host = $('vd-start-apps');
        if (!host) return;
        const query = state.startQuery.trim().toLowerCase();
        if (query) { renderStartSearch(query); return; }
        cancelStartSearch();
        let title = '';
        let count = 0;
        let html = '';
        if (active === 'recent') {
            title = t('desktop.recent_apps');
            count = model.recentApps.length + model.recentFiles.length;
            if (model.recentApps.length) html += startSectionMarkup(t('desktop.recent_apps'), model.recentApps.map((app, index) => startAppItemMarkup(app, index, 'vd-start-recent-item')).join(''));
            if (model.recentFiles.length) html += startSectionMarkup(t('desktop.recent_files'), model.recentFiles.map((entry, index) => startFileItemMarkup(entry, model.recentApps.length + index)).join(''));
            if (!html) html = startEmptyMarkup(t('desktop.start_category_empty'));
        } else if (active === 'all') {
            title = t('desktop.category_all');
            count = model.allApps.length;
            let index = 0;
            html = START_MENU_CATEGORIES.map(category => {
                const apps = model.groups.get(category.id);
                if (!apps.length) return '';
                return startSectionMarkup(startCategoryLabel(category.id), apps.map(app => startAppItemMarkup(app, index++)).join(''));
            }).join('');
        } else {
            const apps = model.groups.get(active) || [];
            title = startCategoryLabel(active);
            count = apps.length;
            html = apps.length ? startSectionMarkup('', apps.map((app, index) => startAppItemMarkup(app, index)).join('')) : startEmptyMarkup(t('desktop.start_category_empty'));
        }
        if (head) head.innerHTML = `<span class="vd-start-pane-title">${esc(title)}</span>${count ? `<span class="vd-start-pane-count">${count}</span>` : ''}`;
        host.innerHTML = html;
        host.scrollTop = 0;
        wireStartPaneItems(host);
        if (options && options.switching) playStartPaneSwitch(head, host);
    }

    function wireStartPaneItems(host) {
        host.querySelectorAll('[data-app-id]').forEach(btn => {
            btn.addEventListener('click', () => {
                closeStartMenu();
                const appId = btn.dataset.appId;
                const recent = readJSONStorage(START_RECENT_KEY, []);
                writeJSONStorage(START_RECENT_KEY, [appId, ...recent.filter(id => id !== appId)].slice(0, 5));
                openApp(appId);
            });
            btn.addEventListener('contextmenu', event => showStartAppContextMenu(event, btn.dataset.appId));
        });
        host.querySelectorAll('[data-recent-path]').forEach(btn => {
            btn.addEventListener('click', () => {
                closeStartMenu();
                openDesktopPath(btn.dataset.recentPath);
            });
        });
    }

    function renderStartApps(options) {
        const model = startMenuModel();
        const active = activeStartCategory(model);
        const menu = $('vd-start-menu');
        if (menu) menu.classList.toggle('vd-start-searching', !!state.startQuery.trim());
        renderStartRail(model, active);
        renderStartPane(model, active, options);
        renderStartMenuVariant();
    }

    function renderStartMenuVariant() {
        const menu = $('vd-start-menu');
        if (!menu) return;
        const xp = currentDesktopTheme().startMenu === 'xp';
        const startButton = $('vd-start-button');
        if (!xp) {
            menu.querySelector('.vd-start-xp-header')?.remove();
            menu.querySelector('.vd-start-xp-links')?.remove();
            startButton?.querySelector('.vd-start-xp-label')?.remove();
            return;
        }
        if (startButton) {
            let label = startButton.querySelector('.vd-start-xp-label');
            if (!label) {
                label = document.createElement('span');
                label.className = 'vd-start-xp-label';
                startButton.appendChild(label);
            }
            label.textContent = t('desktop.start_menu');
        }
        let header = menu.querySelector('.vd-start-xp-header');
        if (!header) {
            header = document.createElement('div');
            header.className = 'vd-start-xp-header';
            menu.prepend(header);
        }
        header.innerHTML = iconMarkup('desktop', '', 'vd-start-xp-avatar', 36) + '<strong>AuraGo</strong>';
        let links = menu.querySelector('.vd-start-xp-links');
        if (!links) {
            links = document.createElement('div');
            links.className = 'vd-start-xp-links';
            menu.querySelector('.vd-start-body').appendChild(links);
        }
        const shortcuts = [
            ['files', 'Documents', 'folder', 'desktop.settings_folder_documents'],
            ['files', 'Pictures', 'image', 'desktop.settings_folder_pictures'],
            ['system-info', '', 'desktop', 'desktop.app_system_info'],
            ['settings', '', 'settings', 'desktop.app_settings']
        ];
        links.innerHTML = shortcuts.map(([app, folder, icon, key]) => `<button type="button" class="vd-start-xp-link" data-xp-app="${app}" data-xp-folder="${folder}">${iconMarkup(icon, '', '', 24, folder ? 'folder' : 'icon')}<span>${esc(t(key))}</span></button>`).join('');
        links.querySelectorAll('[data-xp-app]').forEach(button => button.addEventListener('click', () => {
            closeStartMenu();
            openApp(button.dataset.xpApp, button.dataset.xpFolder ? { path: button.dataset.xpFolder } : {});
        }));
    }

    function renderTaskbar() {
        syncDesktopMenuBar();
        window.AuraDesktopWindowOverview?.refresh();
        const host = $('vd-taskbar-apps');
        if (!host) return;
        host.classList.toggle('vd-dock', shellLayout() === 'dock');
        if (shellLayout() === 'dock') {
            renderFruityDock();
            scheduleFruityDockOcclusionCheck();
            return;
        }
        document.body.classList.remove('fruity-dock-collapsed');
        state.fruityDockFootprint = null;
        host.classList.remove('vd-dock-overflowing', 'vd-dock-at-start', 'vd-dock-at-end');
        if (host._fruityDockResizeObserver) {
            host._fruityDockResizeObserver.disconnect();
            host._fruityDockResizeObserver = null;
        }
        renderStandardTaskbar();
        ensureMobileTaskbarSwipe();
    }

    function taskbarAppGroups() {
        const groups = new Map();
        const pins = new Set(dockPinIds());
        pins.forEach(appId => {
            if (appById(appId)) groups.set(appId, { appId, pinned: true, windows: [] });
        });
        windowOverviewWindows({ scope: 'visible' }).forEach(win => {
            if (!groups.has(win.appId)) groups.set(win.appId, { appId: win.appId, pinned: pins.has(win.appId), windows: [] });
            groups.get(win.appId).windows.push(win);
        });
        return [...groups.values()];
    }

    function windowGroupCountMarkup(count) {
        return count > 1 ? `<span class="vd-task-count" aria-hidden="true">${count}</span>` : '';
    }

    function updateTaskbarButton(btn, group, index) {
        const app = appById(group.appId);
        const active = group.windows.find(win => win.id === state.activeWindowId);
        const representative = active || group.windows[0];
        const label = windowTitle(group.appId);
        const count = group.windows.length;
        btn.className = 'vd-task-button';
        btn.classList.toggle('active', !!active);
        btn.classList.toggle('running', count > 0);
        btn.classList.toggle('pinned', group.pinned);
        btn.dataset.appId = group.appId;
        btn.dataset.windowCount = String(count);
        if (representative) btn.dataset.windowId = representative.id;
        else delete btn.dataset.windowId;
        if (group.pinned) btn.dataset.pinAppId = group.appId;
        else delete btn.dataset.pinAppId;
        btn.title = count ? t('desktop.window_group_count', { name: label, count }) : label;
        btn.setAttribute('aria-label', btn.title);
        if (count > 1) btn.setAttribute('aria-haspopup', 'dialog');
        else btn.removeAttribute('aria-haspopup');
        if (active) btn.setAttribute('aria-current', 'true');
        else btn.removeAttribute('aria-current');
        btn.style.setProperty('--dock-index', index);
        const icon = iconMarkup(iconForApp(app), iconGlyph(app), 'vd-task-icon', 16);
        const nextHTML = `${icon}<span class="vd-task-label">${esc(label)}</span>${windowGroupCountMarkup(count)}`;
        if (btn.dataset.renderedHtml !== nextHTML) {
            btn.innerHTML = nextHTML;
            btn.dataset.renderedHtml = nextHTML;
        }
    }

    function activateTaskbarApp(appId, opener) {
        const windows = windowOverviewWindows({ mode: 'app-group', appId, scope: 'visible' });
        // Compact taskbars count visible windows; the chooser still requires an explicit All scope.
        if (windows.length > 1) openDesktopWindowOverview({ mode: 'app-group', appId, scope: 'current', opener });
        else if (windows.length) activateOverviewWindow(windows[0].id);
        else openApp(appId);
    }

    function bindTaskbarButton(btn) {
        if (btn.getAttribute('data-taskbar-bound') === 'true') return;
        btn.setAttribute('data-taskbar-bound', 'true');
        btn.addEventListener('click', () => activateTaskbarApp(btn.dataset.appId, btn));
        btn.addEventListener('contextmenu', event => showStartAppContextMenu(event, btn.dataset.appId));
        wireLongPress(btn, event => showStartAppContextMenu(event, btn.dataset.appId));
        wireTaskbarThumbnailHover(btn);
    }

    function reconcileStandardTaskbar() {
        hideTaskbarThumbnail();
        const host = $('vd-taskbar-apps');
        if (!host) return;
        if (host.querySelector('[data-fruity-dock-track]')) host.replaceChildren();
        const winHost = host.querySelector('[data-taskbar-windows]') || (() => {
            const node = document.createElement('div');
            node.className = 'vd-taskbar-windows';
            node.dataset.taskbarWindows = 'true';
            host.appendChild(node);
            return node;
        })();
        const seenAppIds = new Set();
        taskbarAppGroups().forEach((group, index) => {
            seenAppIds.add(group.appId);
            let btn = winHost.querySelector(`[data-app-id="${cssSel(group.appId)}"]`);
            if (!btn) {
                btn = document.createElement('button');
                btn.type = 'button';
                winHost.insertBefore(btn, winHost.children[index] || null);
                bindTaskbarButton(btn);
            } else if (btn !== winHost.children[index]) {
                winHost.insertBefore(btn, winHost.children[index] || null);
            }
            updateTaskbarButton(btn, group, index);
        });
        winHost.querySelectorAll('[data-app-id]').forEach(btn => {
            if (!seenAppIds.has(btn.dataset.appId)) btn.remove();
        });
    }

    function renderStandardTaskbar() { reconcileStandardTaskbar(); }

    function ensureFruityDockShell(host) {
        let track = host && host.querySelector('[data-fruity-dock-track]');
        if (track) return track;
        host.replaceChildren();
        host.innerHTML = `<button type="button" class="vd-dock-orb" data-fruity-dock-orb title="${esc(t('desktop.start_menu'))}">
            ${iconMarkup('home', 'A', 'vd-dock-orb-icon', 34)}
        </button>
        <button type="button" class="vd-dock-scroll-button vd-dock-scroll-button-left" data-fruity-dock-scroll-button="left" aria-label="${esc(t('desktop.dock_scroll_left'))}">
            ${iconMarkup('arrow-left', '<', 'vd-dock-scroll-icon', 18)}
        </button>
        <div class="vd-dock-scroll" data-fruity-dock-scroll-region>
            <div class="vd-dock-track" data-fruity-dock-track></div>
        </div>
        <button type="button" class="vd-dock-scroll-button vd-dock-scroll-button-right" data-fruity-dock-scroll-button="right" aria-label="${esc(t('desktop.dock_scroll_right'))}">
            ${iconMarkup('arrow-right', '>', 'vd-dock-scroll-icon', 18)}
        </button>`;
        const orb = host.querySelector('[data-fruity-dock-orb]');
        if (orb) orb.addEventListener('click', event => { event.stopPropagation(); toggleStartMenu(); });
        wireFruityDockScroll(host);
        return host.querySelector('[data-fruity-dock-track]');
    }

    function dockButtonHTML(app, count) {
        return `${iconMarkup(iconForApp(app), iconGlyph(app), 'vd-dock-icon', 34)}<span class="vd-dock-label">${esc(appName(app))}${brokenAppLabel(app)}</span>${windowGroupCountMarkup(count)}`;
    }

    function updateDockButton(btn, app, index, runningWindows) {
        const count = runningWindows.filter(win => win.appId === app.id).length;
        const active = runningWindows.some(win => win.appId === app.id && win.id === state.activeWindowId);
        const broken = appIsBroken(app);
        btn.type = 'button';
        btn.className = 'vd-dock-button';
        btn.classList.toggle('running', count > 0);
        btn.classList.toggle('active', active);
        btn.classList.toggle('broken', broken);
        btn.dataset.appId = app.id;
        btn.dataset.windowCount = String(count);
        const label = count ? t('desktop.window_group_count', { name: appName(app), count }) : appName(app);
        btn.title = broken ? `${label} - ${t('desktop.app_missing_entry')}` : label;
        btn.setAttribute('aria-label', btn.title);
        if (count > 1) btn.setAttribute('aria-haspopup', 'dialog');
        else btn.removeAttribute('aria-haspopup');
        btn.style.setProperty('--dock-index', index);
        const nextHTML = dockButtonHTML(app, count);
        if (btn.dataset.renderedHtml !== nextHTML) {
            btn.innerHTML = nextHTML;
            btn.dataset.renderedHtml = nextHTML;
        }
    }

    function bindDockButton(btn) {
        if (btn.getAttribute('data-dock-bound') === 'true') return;
        btn.setAttribute('data-dock-bound', 'true');
        btn.addEventListener('click', () => activateTaskbarApp(btn.dataset.appId, btn));
        btn.addEventListener('contextmenu', event => showStartAppContextMenu(event, btn.dataset.appId));
        wireLongPress(btn, event => showStartAppContextMenu(event, btn.dataset.appId));
        wireDockThumbnailHover(btn);
    }

    function reconcileFruityDock() {
        const host = $('vd-taskbar-apps');
        const runningWindows = windowOverviewWindows({ scope: 'visible' });
        const track = ensureFruityDockShell(host);
        if (!track) return;
        const seenDockAppIds = new Set();
        dockApps().forEach((app, index) => {
            seenDockAppIds.add(app.id);
            let btn = track.querySelector(`[data-app-id="${cssSel(app.id)}"]`);
            if (!btn) {
                btn = document.createElement('button');
                track.insertBefore(btn, track.children[index] || null);
                bindDockButton(btn);
            } else if (btn !== track.children[index]) {
                track.insertBefore(btn, track.children[index] || null);
            }
            updateDockButton(btn, app, index, runningWindows);
        });
        track.querySelectorAll('[data-app-id]').forEach(btn => {
            if (!seenDockAppIds.has(btn.dataset.appId)) btn.remove();
        });
        updateFruityDockScrollControls(host);
    }

    function windowTitle(appId) {
        if (appId === 'system-info') return t('desktop.system_info_title');
        if (appId === 'log-viewer') return t('desktop.app_log_viewer');
        if (appId === 'virtual-computers') return t('desktop.virtual_computers_title');
        if (appId === 'people') return t('desktop.app_people');
        const app = allApps().find(item => item.id === appId);
        return app ? appName(app) : appId;
    }

    function appWindowSize(appId) {
        if (appearanceAppKind(appById(appId))) return { width: 920, height: 676 };
        const presets = {
            kaggle: { width: 1180, height: 780 },
            dyndns: { width: 760, height: 610 },
            'ha-switchboard': { width: 1300, height: 820 },
            'fritz-deluxe': { width: 1160, height: 760 },
            files: { width: 920, height: 600 },
            writer: { width: 960, height: 700 },
            sheets: { width: 1040, height: 690 },
            calculator: { width: 380, height: 640 },
            todo: { width: 900, height: 600 },
            'music-player': { width: 430, height: 260 },
            'audio-player': { width: 1180, height: 760 },
            radio: { width: 960, height: 660 },
            'personal-radio': { width: 1060, height: 780 },
            'rtl-sdr': { width: 1000, height: 760 },
            espsdr: { width: 1200, height: 800 },
            bluetooth: { width: 720, height: 620 },
            openscad: { width: 1240, height: 760 },
            teevee: { width: 1500, height: 845 },
            tubewatch: { width: 1080, height: 720 },
            unkernel: { width: 1180, height: 760 },
            gallery: { width: 1040, height: 700 },
            calendar: { width: 950, height: 650 },
            infra: { width: 1280, height: 820 },
            'docker-manager': { width: 1180, height: 760 },
            homedash: { width: 1180, height: 780 },
            'quick-connect': { width: 960, height: 680 },
            'virtual-computers': { width: 980, height: 680 },
            'code-studio': { width: 1280, height: 850 },
            terminal: { width: 960, height: 720 },
            notes: { width: 1060, height: 680 },
            findit: { width: 1320, height: 820 },
            ecalc: { width: 1100, height: 760 },
            storymaker: { width: 1320, height: 840 },
            'chibi-sensei': { width: 1280, height: 820 },
            wasbas: { width: 1280, height: 820 },
            'wasbas-manual': { width: 1180, height: 800 },
            tresor: { width: 1060, height: 700 },
            launchpad: { width: 1100, height: 700 },
            'system-info': { width: 800, height: 600 },
            'log-viewer': { width: 920, height: 640 },
            systemguard: { width: 880, height: 650 },
            'disk-management': { width: 850, height: 620 },
            'svg-magic': { width: 860, height: 600 },
            'agent-chat': { width: 800, height: 620 },
            'looper': { width: 1120, height: 720 },
            'easydrag': { width: 1320, height: 840 },
            camera: { width: 720, height: 600 },
            'network-cameras': { width: 1120, height: 720 },
            meshcore: { width: 1080, height: 720 },
            'sip-phone': { width: 420, height: 796 },
            'live-speech': { width: 520, height: 620 },
            viewer: { width: 900, height: 700 },
            'viewer-3d': { width: 900, height: 700 },
            pixel: { width: 1100, height: 750 },
            'galaxa-deluxe': { width: 600, height: 800 },
            'aura-drift': { width: 1120, height: 720 },
            runenpfad: { width: 1180, height: 740 },
            startrader: { width: 1280, height: 800 },
            'aura-saga': { width: 1280, height: 800 },
            beyond: { width: 1280, height: 800 },
            chess: { width: 980, height: 680 },
            layerling: { width: 1280, height: 850 },
            nasscad: { width: 1280, height: 850 },
            'store-ziro-designer': { width: 1280, height: 850 },
            people: { width: 1020, height: 700 },
            'mission-control': { width: 1100, height: 750 },
            'pet-picker': { width: 760, height: 620 },
            'system-world': { width: 1440, height: 900 },
            noisemaker: { width: 1120, height: 740 },
            'homepage-studio': { width: 1240, height: 760 },
            'retro-games': { width: 1100, height: 720 },
            'local-wikipedia': { width: 1080, height: 760 },
            bookshelf: { width: 1440, height: 920 }
        };
        if (presets[appId]) return presets[appId];
        return defaultWindowSize();
    }

    function appWindowMinSize(appId) {
        if (appId === 'kaggle') return { width: 360, height: 420 };
        if (appId === 'infra') return { width: 360, height: 480 };
        if (appId === 'docker-manager') return { width: 440, height: 400 };
        if (appId === 'homedash') return { width: 420, height: 360 };
        if (appId === 'dyndns') return { width: 350, height: 435 };
        if (appId === 'ha-switchboard') return { width: 360, height: 540 };
        if (appId === 'fritz-deluxe') return { width: 340, height: 460 };
        if (appId === 'findit') return { width: 360, height: 480 };
        if (appId === 'ecalc') return { width: 640, height: 480 };
        if (appId === 'storymaker') return { width: 640, height: 480 };
        if (appId === 'unkernel') return { width: 640, height: 480 };
        if (appId === 'chibi-sensei') return { width: 900, height: 600 };
        if (appId === 'wasbas') return { width: 900, height: 560 };
        if (appId === 'wasbas-manual') return { width: 420, height: 360 };
        if (appId === 'radio') return { width: 360, height: 540 };
        if (appId === 'teevee') return { width: 1140, height: 540 }; // Keep the sidebar above its 1050px content breakpoint plus wood trim.
        if (appId === 'meshcore') return { width: 360, height: 480 };
        if (appId === 'bookshelf') return { width: 620, height: 460 };
        const mins = { 'system-info': { width: 560, height: 460 }, 'log-viewer': { width: 640, height: 420 }, 'virtual-computers': { width: 640, height: 480 }, 'network-cameras': { width: 680, height: 480 }, 'sip-phone': { width: 340, height: 580 }, 'live-speech': { width: 340, height: 460 }, calculator: { width: 280, height: 420 }, gallery: { width: 640, height: 480 }, pixel: { width: 360, height: 420 }, chess: { width: 720, height: 520 }, 'retro-games': { width: 640, height: 480 }, noisemaker: { width: 760, height: 520 }, easydrag: { width: 360, height: 480 }, 'aura-saga': { width: 720, height: 520 }, beyond: { width: 900, height: 620 } };
        return mins[appId] || { width: WINDOW_MIN_W, height: WINDOW_MIN_H };
    }

    function shouldOpenMaximized(app) {
        return !!(app && app.metadata && (app.metadata.open_maximized === 'true' || app.metadata.store_app_id === 'quakejs-rootless'));
    }

    // Apps with a fixed shape: the terminal is a tube monitor and keeps its 4:3 picture, also while the
    // window grows. The ratio lives in whole steps (4 px of width per 3 px of height), so the picture
    // never drifts and the window stays exactly 4:3.
    const APP_WINDOW_ASPECTS = { terminal: { width: 4, height: 3 } };

    function appWindowAspect(appId) {
        return APP_WINDOW_ASPECTS[appId] || null;
    }

    // The steps a fixed-shape window may take: its own units inside the app's minimum size and the
    // workspace (the unit is the height's step, 3 px for the terminal's 4:3).
    function aspectUnitBounds(aspect, minimum, maximum) {
        const min = Math.max(Math.ceil(minimum.width / aspect.width), Math.ceil(minimum.height / aspect.height));
        const max = Math.min(Math.floor(maximum.width / aspect.width), Math.floor(maximum.height / aspect.height));
        return { min: min, max: Math.max(min, max) };
    }

    // The size of a fixed-shape window in the shape's own steps.
    function aspectWindowSize(aspect, unit) {
        const steps = Math.max(1, Math.round(unit));
        return { width: steps * aspect.width, height: steps * aspect.height };
    }

    function windowTaskbarReserve(workspaceRect) {
        const taskbar = document.querySelector('.vd-taskbar');
        if (!taskbar) return 0;
        if (shellLayout() === 'taskbar') return taskbar.offsetHeight;
        if (!isCompactViewport() && !(workspaceRect && workspaceRect.height <= 500)) return 0;
        const taskbarRect = taskbar.getBoundingClientRect();
        const dock = taskbar.querySelector('.vd-taskbar-apps');
        const dockRect = dock && dock.getBoundingClientRect();
        const bottom = Number.isFinite(workspaceRect && workspaceRect.bottom)
            ? workspaceRect.bottom
            : window.innerHeight;
        const occlusionTop = dockRect && dockRect.height > 0 ? Math.min(taskbarRect.top, dockRect.top) : taskbarRect.top;
        return Math.max(taskbar.offsetHeight, Math.ceil(bottom - occlusionTop));
    }

    // The room a window may use: the workspace without its margin and the taskbar/dock.
    function windowWorkspaceSize() {
        const workspace = $('vd-workspace') || document.body;
        const workspaceRect = workspace.getBoundingClientRect();
        const margin = 16;
        const taskbarReserve = windowTaskbarReserve(workspaceRect);
        return {
            width: Math.max(1, workspaceRect.width - margin * 2),
            height: Math.max(1, workspaceRect.height - taskbarReserve - margin * 2)
        };
    }

    function clampWindowSize(size) {
        const room = windowWorkspaceSize();
        return {
            width: Math.min(size.width, room.width),
            height: Math.min(size.height, room.height)
        };
    }

    function nextWindowPosition(size) {
        const workspace = $('vd-workspace') || document.body;
        const workspaceRect = workspace.getBoundingClientRect();
        const margin = 16;
        const topStart = 72;
        const stepX = 28;
        const stepY = 24;
        const taskbarReserve = windowTaskbarReserve(workspaceRect);
        const maxLeft = Math.max(margin, workspaceRect.width - size.width - margin);
        const maxTop = Math.max(margin, workspaceRect.height - taskbarReserve - size.height - margin);
        const slotsX = Math.max(1, Math.floor((maxLeft - margin) / stepX) + 1);
        const slotsY = Math.max(1, Math.floor((maxTop - topStart) / stepY) + 1);
        const index = state.windows.size;
        const left = margin + (index % slotsX) * stepX;
        const top = topStart + (Math.floor(index / slotsX) % slotsY) * stepY;
        return {
            left: Math.min(maxLeft, Math.max(margin, left)),
            top: Math.min(maxTop, Math.max(margin, top))
        };
    }

    function normalizeDesktopPath(path) {
        return String(path || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.\//, '').trim();
    }

    function updateWindowContext(windowId, patch) {
        const win = state.windows.get(windowId);
        if (!win) return;
        win.context = Object.assign({}, win.context || {}, patch || {});
        if (win.context.path != null) win.context.path = normalizeDesktopPath(win.context.path);
    }

    // mode 'home' (HomeDash only): the window shows the home list, so it can be navigated to context.dashboard_id.
    function matchesExistingAppWindow(win, appId, context, mode) {
        if (win.appId !== appId) return false;
        if (appId === 'mailer') return !win.context?.compose && !context?.compose;
        // Keep a Docker editor or connected shell intact when Infra opens another container.
        if (appId === 'docker-manager' && context?.section === 'containers') return window.DockerManagerApp?.canNavigate?.(win.id) !== false;
        if (appId === 'quick-connect') return !!(context && typeof context.device_id === 'string' && context.device_id.length > 0);
        if ((appId === 'editor' || appId === 'writer' || appId === 'sheets' || appId === 'notes' || appId === 'synth-studio' || appId === 'layerling' || appId === 'store-ziro-designer') && context && context.path != null) {
            const requestedPath = normalizeDesktopPath(context.path);
            return win.context && normalizeDesktopPath(win.context.path) === requestedPath;
        }
        // A file of the desktop belongs to this computer, so a window that shows another one over SSH does not take it.
        if (appId === 'code-studio' && context && context.path != null) return window.CodeStudio?.showsThisComputer?.(win.id) !== false;
        if (appId === 'homedash') {
            const want = context && context.dashboard_id;
            if (!want) return true;
            const shown = win.context && win.context.dashboard_id;
            return mode === 'home' ? !shown : shown === want;
        }
        return !['editor', 'writer', 'sheets', 'synth-studio', 'layerling', 'chibi-sensei'].includes(appId);
    }

    function findExistingAppWindow(appId, context) {
        const dead = [];
        state.windows.forEach((win, id) => {
            if (!win || !win.element || !win.element.isConnected) {
                dead.push(id);
            }
        });
        dead.forEach(id => {
            clearWindowMenus(id);
            disposeAppWindow(state.windows.get(id));
            state.windows.delete(id);
            if (state.activeWindowId === id) state.activeWindowId = '';
        });
        if (appId === 'virtual-computers') return undefined;
        const ctx = context || {};
        // A dashboard shortcut prefers the window showing it, then one on the home list.
        const modes = appId === 'homedash' && ctx.dashboard_id ? ['exact', 'home'] : ['exact'];
        for (const mode of modes) {
            const inActive = [...state.windows.values()].find(win => matchesExistingAppWindow(win, appId, ctx, mode) && isWindowOnActiveSpace(win));
            if (inActive) return inActive;
            const inOther = [...state.windows.values()].find(win => matchesExistingAppWindow(win, appId, ctx, mode) && !isWindowOnActiveSpace(win));
            if (inOther) {
                switchSpace(windowSpaceId(inOther));
                return inOther;
            }
        }
        return undefined;
    }

    function isStandaloneWidgetPath(path) {
        const normalized = normalizeDesktopPath(path);
        return /^Widgets\/[^/]+\.html$/i.test(normalized);
    }

    function standaloneWidgetIDFromPath(path) {
        const file = normalizeDesktopPath(path).split('/').pop() || '';
        return file.replace(/\.html$/i, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '');
    }

    function standaloneWidgetById(widgetId) {
        const boot = state.bootstrap || {};
        const widgets = [...(boot.widgets || []), ...(boot.all_widgets || [])];
        return widgets.find(item => item && item.id === widgetId);
    }

    function findExistingStandaloneWidgetWindow(path, widgetId) {
        const normalizedPath = normalizeDesktopPath(path);
        return [...state.windows.values()].find(win => {
            const context = win.context || {};
            return context.standaloneWidget === true &&
                normalizeDesktopPath(context.path) === normalizedPath &&
                (!widgetId || context.widgetId === widgetId);
        });
    }

    function openStandaloneWidget(path, widgetId, options) {
        const normalizedPath = normalizeDesktopPath(path);
        if (!isStandaloneWidgetPath(normalizedPath)) {
            showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.app_missing') });
            return;
        }
        const safeWidgetId = widgetId || standaloneWidgetIDFromPath(normalizedPath);
        const existing = findExistingStandaloneWidgetWindow(normalizedPath, safeWidgetId);
        if (existing) {
            focusWindow(existing.id);
            return;
        }
        const widget = standaloneWidgetById(safeWidgetId) || {};
        const title = (options && options.title) || widget.title || windowTitle(safeWidgetId);
        const icon = (options && options.icon) || widget.icon || 'apps';
        const id = 'w-widget-' + safeWidgetId + '-' + Date.now();
        const win = document.createElement('section');
        win.className = 'vd-window';
        win.dataset.windowId = id;
        assignWindowSpace({ element: win }, state.activeSpaceId);
        const size = clampWindowSize({ width: 900, height: 650 });
        const position = nextWindowPosition(size);
        win.style.left = position.left + 'px';
        win.style.top = position.top + 'px';
        win.style.width = size.width + 'px';
        win.style.height = size.height + 'px';
        win.style.minWidth = Math.min(WINDOW_MIN_W, size.width) + 'px';
        win.style.minHeight = Math.min(WINDOW_MIN_H, size.height) + 'px';
        win.style.zIndex = String(++state.z);
        win.innerHTML = `<header class="vd-window-titlebar">
            <div class="vd-window-title-group">
                <span class="vd-window-header-icon-wrap">${iconMarkup(icon, '', 'vd-window-header-icon', 16)}</span>
                <div class="vd-window-title">${esc(title)}</div>
                <div class="vd-window-subtitle"></div>
            </div>
            <div class="vd-window-actions">
                ${aiButtonMarkup('widget:' + safeWidgetId)}<button class="vd-window-button" type="button" data-action="minimize" title="${esc(t('desktop.minimize'))}" aria-label="${esc(t('desktop.minimize'))}">${iconMarkup('minus', '', 'vd-window-control-icon', 14, 'action')}</button>
                <button class="vd-window-button" type="button" data-action="maximize" title="${esc(t('desktop.maximize'))}" aria-label="${esc(t('desktop.maximize'))}">${iconMarkup('maximize', '', 'vd-window-control-icon', 14, 'action')}</button>
                <button class="vd-window-button" type="button" data-action="close" title="${esc(t('desktop.close'))}" aria-label="${esc(t('desktop.close'))}">${iconMarkup('x', '', 'vd-window-control-icon', 14, 'action')}</button>
            </div>
        </header>
        <div class="vd-window-content" data-window-content><div class="vd-empty">${esc(t('desktop.loading'))}</div></div>
        ${resizeHandleMarkup()}`;
        $('vd-window-layer').appendChild(win);
        const context = { path: normalizedPath, widgetId: safeWidgetId, standaloneWidget: true };
        state.windows.set(id, { id, appId: 'widget:' + safeWidgetId, title, element: win, maximized: false, restoreBounds: null, context, icon, iconGlyph: '', spaceId: win.dataset.spaceId });
        wireWindow(win, id);
        animateThen(win, 'vd-window-opening', themeMotionMs('open'));
        focusWindow(id);
        applySpaceVisibility();
        renderStandaloneWidgetContent(id, normalizedPath, safeWidgetId, title);
        renderTaskbar();
    }

    function renderStandaloneWidgetContent(id, path, widgetId, title) {
        const host = contentEl(id);
        if (!host) return;
        host.innerHTML = `<div class="vd-empty">${esc(t('desktop.loading'))}</div>`;
        desktopEmbedURL(path, { widget_id: widgetId })
            .then(async src => {
                await ensureDesktopEmbedHasContent(src);
                if (!contentEl(id)) return;
                host.replaceChildren(makeSandboxedFrame(src, '', widgetId, id, 'vd-generated-frame', title));
            })
            .catch(err => {
                if (!contentEl(id)) return;
                host.innerHTML = `<div class="vd-empty">${esc(t('desktop.load_failed'))}</div>`;
            });
    }

    function openApp(appId, context) {
        clearShowDesktopPeek();
        if (context && context.path && isStandaloneWidgetPath(context.path) && !appById(appId)) {
            openStandaloneWidget(context.path, context.widgetId || appId, context);
            return;
        }
        if (appId === 'music-player') {
            launchStandaloneWebamp(context).catch(err => {
                const raw = err && err.message ? String(err.message) : String(err || '');
                const unsupported = t('desktop.winamp_unsupported');
                const message = (raw === 'Webamp is not supported in this browser.' || raw === unsupported)
                    ? unsupported
                    : t('desktop.load_failed');
                showDesktopNotification({ title: t('desktop.notification'), message });
            });
            return;
        }
        const existing = (context && context.forceNew) ? null : findExistingAppWindow(appId, context || {});
        if (existing) {
            focusWindow(existing.id);
            if (context?.targetApp && appearanceAppKind(appById(appId)) === 'icons') {
                existing.context.targetApp = context.targetApp;
                window.DesktopAppearanceApp?.selectApp(existing.id, context.targetApp);
            }
            // reload: true shows an installed app anew, for the program that has just published it.
            if (context && context.reload === true && !isBuiltinApp(appId)) {
                renderAppContent(existing.id, appId, existing.context);
                return;
            }
            if (appId === 'mailer' && (context?.view || context?.showSettings)) {
                if (window.MailerApp) window.MailerApp.open(existing.id, context);
                else Object.assign(existing.context, context);
            }
            if (appId === 'findit' && context && (context.item_id || context.location_id)) {
                updateWindowContext(existing.id, context.item_id ? { item_id: context.item_id } : { location_id: context.location_id });
                window.FindItApp?.open?.(existing.id, context);
            }
            if (appId === 'bookshelf' && context && context.path != null) {
                updateWindowContext(existing.id, { path: context.path, provider: context.provider || 'local', mount_id: context.mount_id || '' });
                window.BookshelfApp?.open?.(existing.id, context);
            }
            if (appId === 'audio-player' && context && context.path != null) {
                window.AudioPlayerApp?.open?.(existing.id, context);
            }
            if (appId === 'viewer' && context && context.path != null) {
                window.ViewerApp?.open?.(existing.id, context);
            }
            if (appId === 'files' && context && context.path != null) {
                if (window.FileManager && typeof window.FileManager.navigateTo === 'function') window.FileManager.navigateTo(existing.id, context.path);
                else renderFiles(existing.id, context.path);
            }
            if (appId === 'editor' && context && context.path != null) renderEditor(existing.id, context.path, context.content);
            if (appId === 'writer' && context && context.path != null && window.WriterApp && window.WriterApp.instances.has(existing.id)) window.WriterApp.instances.get(existing.id).reloadIfChanged();
            if (appId === 'code-studio' && context && context.path != null && window.CodeStudio && typeof window.CodeStudio.openPath === 'function') window.CodeStudio.openPath(context.path, true, existing.id);
            if (appId === 'quick-connect' && context && context.device_id) {
                updateWindowContext(existing.id, { device_id: context.device_id });
                applyQuickConnectLaunchContext(existing.id, context);
            }
            if (appId === 'docker-manager' && context?.section === 'containers') {
                // The lazy renderer holds this same object until the module has loaded.
                Object.assign(existing.context, { section: 'containers', host_id: context.host_id, container_id: context.container_id });
                window.DockerManagerApp?.open?.(existing.id, context);
            }
            if (appId === 'homedash' && context && context.dashboard_id && !(existing.context && existing.context.dashboard_id === context.dashboard_id)) window.HomeDashApp?.open?.(existing.id, context.dashboard_id);
            if (appId === 'agent-chat' && context && typeof applyChatLaunchContext === 'function') applyChatLaunchContext(existing.id, context);
            if (appId === 'settings' && context && context.category) renderAppContent(existing.id, appId, context);
            if (appId === 'calculator' && context && typeof context.expression === 'string') {
                if (window.CalculatorApp) window.CalculatorApp.openExpression?.(existing.id, context.expression);
                else window.AuraDesktopModules.loadAppScript('calculator')
                    .then(() => window.CalculatorApp?.openExpression?.(existing.id, context.expression))
                    .catch(() => {}); // The original lazy renderer reports load failures.
            }
            if (appId === 'teevee') window.TeeVeeApp?.receive?.(existing.id);
            if (appId === 'sip-phone' && context && typeof context.dial === 'string' && context.dial.trim()) {
                window.SipPhoneApp?.open?.(existing.id, context);
            }
            if (appId === 'meshcore' && context && window.MeshCoreApp) window.MeshCoreApp.openConversation(existing.id, context);
            if (appId === 'software-store' && context && context.app_id) {
                updateWindowContext(existing.id, { app_id: context.app_id });
                window.SoftwareStoreApp?.open?.(existing.id, context);
            }
            if (appId === 'easydrag' && context && window.EasyDragApp && typeof window.EasyDragApp.open === 'function') window.EasyDragApp.open(existing.id, context);
            if (appId === 'retro-games' && context && context.game && window.RetroGamesApp && typeof window.RetroGamesApp.open === 'function') window.RetroGamesApp.open(existing.id, context);
            if (appId === 'storymaker' && context && typeof context.projectId === 'string' && context.projectId) window.StorymakerApp?.open?.(existing.id, context.projectId, context.storymakerExport);
            if (appId === 'ecalc' && context && context.launch && window.ECalcApp && typeof window.ECalcApp.launch === 'function') window.ECalcApp.launch(existing.id, context.launch);
            if (appId === 'wasbas' && context && context.path != null && window.WasBasApp && typeof window.WasBasApp.open === 'function') window.WasBasApp.open(existing.id, { path: context.path });
            if (appId === 'wasbas' && context && context.source && typeof context.source === 'object' && window.WasBasApp && typeof window.WasBasApp.open === 'function') window.WasBasApp.open(existing.id, { source: context.source });
            if (appId === 'wasbas-manual' && context && typeof context.anchor === 'string' && context.anchor && window.WasBasManualApp && typeof window.WasBasManualApp.open === 'function') window.WasBasManualApp.open(existing.id, { anchor: context.anchor });
            if (appId === 'detective' && context && context.case_id && window.DetectiveApp && typeof window.DetectiveApp.open === 'function') {
                updateWindowContext(existing.id, context);
                window.DetectiveApp.open(existing.id, context);
            }
            if (appId === 'network-cameras' && context && (context.event_id || context.camera_id)) {
                updateWindowContext(existing.id, context);
                window.NetworkCamerasApp?.open?.(existing.id, context);
            }
            if (appId === 'video-studio' && context && !context.sessionRestore && typeof context.importPath === 'string' && context.importToken) {
                const offer = { importPath: context.importPath, importToken: context.importToken };
                if (window.VideoStudioApp?.instances?.has(existing.id)) window.VideoStudioApp.receiveImport(existing.id, offer);
                else if (!existing.pendingCameraImport) existing.pendingCameraImport = offer;
            }
            if (appId === 'video-studio' && context && !context.sessionRestore && typeof context.projectId === 'string' && context.projectId) {
                if (window.VideoStudioApp?.instances?.has(existing.id)) window.VideoStudioApp.openProject(existing.id, context.projectId);
                else existing.pendingProjectId = context.projectId;
            }
            if (context && context.path) recordRecentFile(context.path, appId, context.pathKind);
            return;
        }
        const title = windowTitle(appId);
        const app = appById(appId);
        if (appIsBroken(app)) {
            showDesktopNotification({ title: t('desktop.app_broken'), message: t('desktop.app_missing_entry') + ' ' + t('desktop.app_recreate_hint') });
            return;
        }
        const id = 'w-' + appId + '-' + Date.now();
        const win = document.createElement('section');
        win.className = 'vd-window';
        win.dataset.windowId = id;
        win.dataset.appId = appId;
        const sessionRestore = context && context.sessionRestore;
        assignWindowSpace({ element: win }, sessionRestore && sessionRestore.spaceId != null
            ? sessionRestore.spaceId
            : state.activeSpaceId);

        const isMobileMode = window.useMobileDesktopMode && window.useMobileDesktopMode();
        const forceMaximized = window.shouldForceMobileMaximizedWindow && window.shouldForceMobileMaximizedWindow(appId);

        // On mobile, most apps open maximized (single window experience)
        if (isMobileMode && forceMaximized) {
            win.classList.add('maximized', 'vd-mobile-forced-maximized');
        } else {
            win.classList.toggle('vd-mobile-wide-window', shouldUseMobileWideWindow(appId));
        }

        const requestedSize = appWindowSize(appId);
        const minSize = appWindowMinSize(appId);
        const size = sessionRestore
            ? clampWindowSize({ width: sessionRestore.width || requestedSize.width, height: sessionRestore.height || requestedSize.height })
            : clampWindowSize(requestedSize);
        if ((appId === 'teevee' || appId === 'terminal') && !sessionRestore && !isMobileMode) {
            // Fit monitor windows proportionally when the desktop limits either dimension.
            const scale = Math.min(size.width / requestedSize.width, size.height / requestedSize.height);
            size.width = Math.floor(requestedSize.width * scale);
            size.height = Math.floor(requestedSize.height * scale);
        }
        if (appId === 'teevee') {
            const availableMinimum = clampWindowSize(minSize);
            size.width = Math.max(size.width, availableMinimum.width);
            size.height = Math.max(size.height, availableMinimum.height);
        }
        const aspect = appWindowAspect(appId);
        if (aspect) {
            // The tube monitor keeps its shape: the window opens 4:3, whatever the desktop allows and
            // whatever the session restored. The width leads (it holds the columns), the height follows
            // the ratio in whole steps.
            const bounds = aspectUnitBounds(aspect, minSize, windowWorkspaceSize());
            const unit = Math.min(Math.max(Math.round(size.width / aspect.width), bounds.min), bounds.max);
            const shaped = aspectWindowSize(aspect, unit);
            size.width = shaped.width;
            size.height = shaped.height;
        }
        const position = sessionRestore
            ? { left: sessionRestore.left || 0, top: sessionRestore.top || 0 }
            : nextWindowPosition(size);

        // Mobile fullscreen is temporary; retain ordinary pixel bounds for desktop/restore.
        win.style.left = position.left + 'px';
        win.style.top = position.top + 'px';
        win.style.width = size.width + 'px';
        win.style.height = size.height + 'px';
        if (isMobileMode && forceMaximized) {
            // Enforce Single Window behavior on mobile:
            // Minimize all other open windows when opening a new normal app
            state.windows.forEach((existingWin, existingId) => {
                if (existingId !== id && !existingWin.minimized) {
                    minimizeWindow(existingId);
                }
            });
        }
        const isResizable = appId !== 'calculator';
        const viewportRestoreSize = !isResizable && (!sessionRestore || (!sessionRestore.maximized && !sessionRestore.snapped))
            ? {
                width: sessionRestore?.viewportRestoreSize?.width || requestedSize.width,
                height: sessionRestore?.viewportRestoreSize?.height || requestedSize.height
            }
            : null;

        win.style.minWidth = Math.min(WINDOW_MIN_W, size.width) + 'px';
        win.style.minHeight = Math.min(WINDOW_MIN_H, size.height) + 'px';
        win.style.minWidth = Math.min(minSize.width, size.width) + 'px';
        win.style.minHeight = Math.min(minSize.height, size.height) + 'px';

        if (!isResizable) {
            const maxSize = viewportRestoreSize || size;
            win.style.maxWidth = maxSize.width + 'px';
            win.style.maxHeight = maxSize.height + 'px';
        }
        if (!isResizable || (isMobileMode && forceMaximized)) {
            win.style.resize = 'none';
        }
        win.style.zIndex = String(++state.z);
        win.innerHTML = `<header class="vd-window-titlebar">
            <div class="vd-window-title-group">
                <span class="vd-window-header-icon-wrap">${iconMarkup(iconForApp(app), iconGlyph(app), 'vd-window-header-icon', 16)}</span>
                <div class="vd-window-title">${esc(title)}</div>
                <div class="vd-window-subtitle"></div>
            </div>
            <div class="vd-window-actions">
                ${aiButtonMarkup(appId)}<button class="vd-window-button" type="button" data-action="minimize" title="${esc(t('desktop.minimize'))}" aria-label="${esc(t('desktop.minimize'))}">${iconMarkup('minus', '', 'vd-window-control-icon', 14, 'action')}</button>
                ${isResizable ? `<button class="vd-window-button" type="button" data-action="maximize" title="${esc(t('desktop.maximize'))}" aria-label="${esc(t('desktop.maximize'))}">${iconMarkup('maximize', '', 'vd-window-control-icon', 14, 'action')}</button>` : ''}
                <button class="vd-window-button" type="button" data-action="close" title="${esc(t('desktop.close'))}" aria-label="${esc(t('desktop.close'))}">${iconMarkup('x', '', 'vd-window-control-icon', 14, 'action')}</button>
            </div>
        </header>
        <div class="vd-window-content" data-window-content></div>
        ${isResizable ? resizeHandleMarkup() : ''}`;
        $('vd-window-layer').appendChild(win);
        const windowContext = Object.assign({}, context || {});
        const cameraImport = appId === 'video-studio' && !windowContext.sessionRestore && windowContext.importPath
            ? { importPath: windowContext.importPath, importToken: windowContext.importToken }
            : null;
        delete windowContext.importPath;
        delete windowContext.importToken;
        if (windowContext.sessionRestore) delete windowContext.sessionRestore;
        if (windowContext.path != null) windowContext.path = normalizeDesktopPath(windowContext.path);
        state.windows.set(id, { id, sessionKey: sessionRestore?.key || id, appId, title, element: win, maximized: false, restoreBounds: null, viewportRestoreSize, context: windowContext, spaceId: win.dataset.spaceId, alwaysOnTop: !!(sessionRestore && sessionRestore.alwaysOnTop) });
        wireWindow(win, id);
        emitDesktopWindowEffect('open', id, { silent: !!sessionRestore });
        animateThen(win, 'vd-window-opening', themeMotionMs('open'));
        if (!sessionRestore) desktopSound('window.open', { element: win });
        if (sessionRestore && sessionRestore.maximized) toggleMaximizeWindow(id);
        else if (sessionRestore && sessionRestore.snapped) applyWindowSnap(win, sessionRestore.snapped, { showPartnerChooser: false });
        else if (!sessionRestore && shouldOpenMaximized(app)) toggleMaximizeWindow(id);
        if (sessionRestore && sessionRestore.z) win.style.zIndex = String(sessionRestore.z);
        focusWindow(id);
        if (sessionRestore && sessionRestore.minimized) {
            win.style.display = 'none';
            if (state.activeWindowId === id) state.activeWindowId = '';
        }
        applySpaceVisibility();
        if (cameraImport) state.windows.get(id).pendingCameraImport = cameraImport;
        renderAppContent(id, appId, windowContext);
        if (!sessionRestore && windowContext.path) recordRecentFile(windowContext.path, appId, windowContext.pathKind);
        renderTaskbar();
        scheduleSessionPersist();
    }
    function resizeHandleMarkup() {
        return ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
            .map(edge => `<span class="vd-resize-handle vd-resize-${edge}" data-resize="${edge}"></span>`).join('');
    }
