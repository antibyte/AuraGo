(function () {
    'use strict';
    const languages = ['de','en','fr','es','it','nl','pl','pt','cs','da','el','hi','ja','no','sv','zh'];
    function render(host, station, deps) {
        const { t, esc } = deps, p = JSON.parse(JSON.stringify(station));
        let step = 0;
        const field = (name, label, type, min, max) => '<label class="pr-field"><span>' + esc(t(label)) + '</span><input name="' + name + '" type="' + (type || 'text') + '" value="' + esc(p[name] == null ? '' : p[name]) + '"' + (min != null ? ' min="' + min + '"' : '') + (max != null ? ' max="' + max + '"' : '') + (type === 'number' ? ' required' : '') + '></label>';
        const select = (name, label, values) => '<label class="pr-field"><span>' + esc(t(label)) + '</span><select name="' + name + '">' + values.map(([value, text]) => '<option value="' + value + '"' + (String(p[name]) === String(value) ? ' selected' : '') + '>' + esc(text) + '</option>').join('') + '</select></label>';
        const check = (name, label) => '<label class="pr-check"><input name="' + name + '" type="checkbox"' + (p[name] ? ' checked' : '') + '><span>' + esc(t(label)) + '</span></label>';
        let timezones = []; try { timezones = Intl.supportedValuesOf('timeZone'); } catch (_) {}
        timezones = [...new Set([p.timezone || 'UTC','UTC',...timezones])];
        let display; try { display = new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'language' }); } catch (_) {}
        const steps = ['station','music','news','operation'];
        const title = t(p.id ? 'settings' : 'new_station');
        host.setAttribute('aria-label', title);
        host.innerHTML = '<form class="pr-settings" novalidate><h2 class="pr-settings-title" tabindex="-1">' + esc(title) + '</h2>' +
            '<div class="pr-settings-scroll"><nav class="pr-steps" aria-label="' + esc(t('settings')) + '">' + steps.map((label, i) => '<button type="button" data-step="' + i + '">' + esc(t(label)) + '</button>').join('') + '</nav>' +
            '<div data-panel="0">' + field('name','name') + '<label class="pr-field"><span>' + esc(t('topics')) + '</span><textarea name="topics" maxlength="2000" rows="3">' + esc(p.topics) + '</textarea></label>' + select('language','language',languages.map(l => [l, display ? display.of(l) : l])) + field('moderation_style','style') + select('moderation','moderation',[['off',t('off')],['little',t('little')],['balanced',t('balanced')],['much',t('much')]]) + '</div>' +
            '<div data-panel="1" hidden>' + select('mode','source',[['local',t('local')],['generated',t('generated')],['mixed',t('mixed')]]) + '<label class="pr-field"><span>' + esc(t('genres')) + '</span><textarea name="genre_lines" rows="4">' + esc((p.genres || []).map(g => g.name + ':' + g.weight).join('\n')) + '</textarea><small>' + esc(t('genres_hint')) + '</small></label>' + field('mood','mood') + select('vocals','vocals',[['instrumental',t('instrumental')],['vocals',t('vocals')],['mixed',t('mixed')]]) + field('bpm','tempo','number',0,300) + field('generated_percent','mix','number',0,100) + '</div>' +
            '<div data-panel="2" hidden>' + select('news_minutes','interval',[[0,t('off')],[30,'30 '+t('minutes')],[60,'60 '+t('minutes')]]) + '<p class="pr-hint">' + esc(t('news_hint')) + '</p>' + check('news_topics','topic_news') + check('international','international') + check('national','national') + check('regional','regional') + field('country','country') + field('region','region') + select('timezone','timezone',timezones.map(z => [z,z])) + '</div>' +
            '<div data-panel="3" hidden><p class="pr-hint">' + esc(t('reserve_hint')) + '</p><div class="pr-form-grid">' + field('reserve_minutes','reserve','number',0,180) + field('min_tracks','min_tracks','number',2,100) + field('repeat_minutes','repeat','number',0,1440) + field('repeat_tracks','repeat_tracks','number',0,200) + field('library_minutes','target','number',5,1440) + field('library_mb','storage','number',100,20000) + field('daily_generations','daily_music','number',0,200) + field('daily_editorial','daily_editorial','number',0,200) + field('daily_tts_chars','daily_tts','number',0,200000) + '</div>' + check('strict','strict') + '</div>' +
            (p.id ? '<div class="pr-settings-danger"><button type="button" class="pr-quiet pr-danger" data-action="delete">' + esc(t('delete')) + '</button><button type="button" class="pr-quiet" data-action="preview">' + esc(t('preview')) + '</button></div>' : '') +
            '</div><div class="pr-settings-footer"><button type="button" data-action="cancel">' + esc(t('cancel')) + '</button><button type="button" data-action="back">' + esc(t('back')) + '</button><button type="button" data-action="next">' + esc(t('next')) + '</button><button class="pr-primary" type="submit">' + esc(t('save')) + '</button></div></form>';
        const form = host.querySelector('form');
        const scroller = form.querySelector('.pr-settings-scroll');
        const show = () => {
            form.querySelectorAll('[data-panel]').forEach(el => { el.hidden = Number(el.dataset.panel) !== step; });
            form.querySelectorAll('[data-step]').forEach(el => {
                const index = Number(el.dataset.step);
                el.classList.toggle('is-active', index === step);
                el.classList.toggle('is-done', index < step);
                el.setAttribute('aria-current', index === step ? 'step' : 'false');
            });
            form.querySelector('[data-action="back"]').disabled = step === 0; form.querySelector('[data-action="next"]').hidden = step === 3;
            scroller.scrollTop = 0;
        };
        form.addEventListener('click', e => {
            const button = e.target.closest('button'); if (!button) return;
            if (button.dataset.action === 'cancel') return deps.cancel();
            const previousStep = step;
            if (button.dataset.step) step = Number(button.dataset.step);
            if (button.dataset.action === 'next') step = Math.min(3, step + 1);
            if (button.dataset.action === 'back') step = Math.max(0, step - 1);
            if (step !== previousStep) {
                show();
                if (button.hidden || button.disabled) form.querySelector('[aria-current="step"]').focus();
            }
        });
        form.addEventListener('submit', async e => {
            e.preventDefault();
            const invalid=form.querySelector(':invalid');if(invalid){step=Number(invalid.closest('[data-panel]').dataset.panel);show();invalid.focus();invalid.reportValidity();return;}
            for (const input of form.elements) {
                if (!input.name || input.name === 'genre_lines') continue;
                p[input.name] = input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value;
            }
            p.news_minutes = Number(p.news_minutes); p.country = p.country.trim().toUpperCase();
            p.genres = form.elements.genre_lines.value.split('\n').map(x => x.trim()).filter(Boolean).map(x => { const split = x.lastIndexOf(':'); return { name: split < 0 ? x : x.slice(0, split).trim(), weight: split < 0 ? 1 : Number(x.slice(split + 1)) }; });
            const button = form.querySelector('[type="submit"]'); button.disabled = true;
            try { await deps.save(p); } finally { button.disabled = false; }
        });
        show();
        form.querySelector('.pr-settings-title').focus();
    }
    window.PersonalRadioSettings = { render };
})();
