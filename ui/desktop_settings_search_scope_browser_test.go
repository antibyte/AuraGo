package ui

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestDesktopSettingsSearchScopeBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	s.eval(t, `() => auditTest.openApp('settings')`)
	s.waitFor(t, "Settings window", 10*time.Second, `() => !!document.querySelector('.vd-settings-app')`)
	s.eval(t, `() => document.querySelector('[data-section="system"]').click()`)
	s.waitFor(t, "About category scope", 5*time.Second, `() =>
		document.querySelector('[data-settings-search-section]')?.textContent === t('desktop.settings_category_system')`)

	s.eval(t, `() => {
		const search = document.querySelector('.vd-settings-search-input');
		search.value = 'Fenster';
		search.dispatchEvent(new Event('input', {bubbles:true}));
	}`)
	s.waitFor(t, "zero-result feedback with an accessible way out", 5*time.Second, `() => {
		const results = document.querySelector('[data-settings-search-results]');
		return results && !results.hidden
			&& document.querySelector('[data-settings-search-count]').textContent.startsWith('0 ')
			&& !document.querySelector('[data-settings-search-no-results]').hidden
			&& !document.querySelector('[data-settings-search-reset]').hidden
			&& !document.querySelector('[data-section="windows"]').hidden;
	}`)

	s.eval(t, `() => document.querySelector('[data-section="windows"]').click()`)
	s.waitFor(t, "same query in the newly named category", 5*time.Second, `() => {
		const rows = [...document.querySelectorAll('.vd-settings-list .vd-setting-row')];
		const visible = rows.filter(row => !row.hidden).length;
		const count = parseInt(document.querySelector('[data-settings-search-count]').textContent, 10);
		return document.querySelector('[data-settings-search-section]').textContent === t('desktop.settings_category_windows')
			&& visible > 0 && count === visible
			&& document.querySelector('[data-settings-search-no-results]').hidden
			&& !document.querySelector('[data-settings-search-reset]').hidden;
	}`)

	s.eval(t, `() => document.querySelector('[data-settings-search-reset]').click()`)
	s.waitFor(t, "search reset restores category settings", 5*time.Second, `() => {
		const search = document.querySelector('.vd-settings-search-input');
		return search.value === '' && document.activeElement === search
			&& document.querySelector('[data-settings-search-results]').hidden
			&& document.querySelectorAll('.vd-settings-nav:not([hidden])').length > 1
			&& [...document.querySelectorAll('.vd-settings-list .vd-setting-row')].every(row => !row.hidden);
	}`)
}

func TestDesktopSettingsSearchScopeLocaleCoverage(t *testing.T) {
	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	keys := []string{
		"desktop.settings_search_scope",
		"desktop.settings_search_count",
		"desktop.settings_search_no_results",
		"desktop.settings_search_reset",
	}
	english := map[string]string{}
	translations := make(map[string]map[string]string, len(locales))
	for _, locale := range locales {
		var words map[string]string
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, filepath.Join("lang", "desktop", locale+".json"))), &words); err != nil {
			t.Fatalf("parse %s locale: %v", locale, err)
		}
		translations[locale] = words
		for _, key := range keys {
			if strings.TrimSpace(words[key]) == "" {
				t.Errorf("%s is missing %s", locale, key)
			}
			if locale == "en" {
				english[key] = words[key]
			}
		}
	}
	for _, locale := range locales {
		if locale == "en" {
			continue
		}
		for _, key := range keys {
			if translations[locale][key] == english[key] {
				t.Errorf("%s copies English text for %s", locale, key)
			}
		}
	}
}
