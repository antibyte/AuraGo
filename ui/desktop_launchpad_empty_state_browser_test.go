package ui

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestDesktopLaunchpadEmptyStateBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	s.eval(t, `() => {
		window.launchpadFixtureLinks = [
			{id:'store-one',title:'Store app',description:'Container tools',category:'Store',url:'aurago-store://store-one'},
			{id:'homelab-one',title:'Homelab switch',description:'Main rack',category:'Homelab',url:'http://127.0.0.1'}
		];
		window.launchpadFixtureCategories = ['Store','Homelab'];
		const realFetch = window.fetch;
		window.fetch = (input, options) => {
			const url = new URL(typeof input === 'string' ? input : input.url, location.href);
			if (url.pathname === '/api/desktop/integrations/launchpad/links') {
				return Promise.resolve(new Response(JSON.stringify(window.launchpadFixtureLinks), {headers:{'Content-Type':'application/json'}}));
			}
			if (url.pathname === '/api/desktop/integrations/launchpad/categories') {
				return Promise.resolve(new Response(JSON.stringify(window.launchpadFixtureCategories), {headers:{'Content-Type':'application/json'}}));
			}
			return realFetch(input, options);
		};
		auditTest.openApp('launchpad');
	}`)
	s.waitFor(t, "Launchpad fixture links", 15*time.Second, `() => document.querySelectorAll('.vd-launchpad-tile').length === 2`)
	s.eval(t, `() => {
		const input = document.querySelector('.vd-launchpad-search');
		input.value = 'no such link';
		input.dispatchEvent(new Event('input', {bubbles:true}));
	}`)
	s.waitFor(t, "filtered no-results state", 5*time.Second, `() => {
		const empty = document.querySelector('.vd-launchpad-empty');
		return empty && !empty.hidden && empty.querySelector('[data-launchpad-empty-copy]').textContent === t('desktop.launchpad_no_results')
			&& !empty.querySelector('[data-launchpad-reset]').hidden;
	}`)

	s.eval(t, `() => {
		const input = document.querySelector('.vd-launchpad-search');
		input.value = '';
		input.dispatchEvent(new Event('input', {bubbles:true}));
		const category = document.querySelector('.vd-launchpad-category');
		category.value = 'Homelab';
		category.dispatchEvent(new Event('change', {bubbles:true}));
	}`)
	s.waitFor(t, "category-filtered link", 5*time.Second, `() => {
		const tiles = [...document.querySelectorAll('.vd-launchpad-tile')];
		return tiles.length === 1 && tiles[0].dataset.id === 'homelab-one';
	}`)
	s.eval(t, `() => {
		const input = document.querySelector('.vd-launchpad-search');
		input.value = 'no such link';
		input.dispatchEvent(new Event('input', {bubbles:true}));
	}`)
	s.waitFor(t, "combined category and search no-results", 5*time.Second, `() => {
		const empty = document.querySelector('.vd-launchpad-empty');
		return empty && !empty.hidden && !empty.querySelector('[data-launchpad-reset]').hidden;
	}`)
	s.eval(t, `() => document.querySelector('[data-launchpad-reset]').click()`)
	s.waitFor(t, "reset returns the full link list", 5*time.Second, `() => {
		const search = document.querySelector('.vd-launchpad-search');
		const category = document.querySelector('.vd-launchpad-category');
		return search.value === '' && category.value === '' && document.activeElement === search
			&& document.querySelectorAll('.vd-launchpad-tile').length === 2
			&& document.querySelector('.vd-launchpad-empty').hidden;
	}`)

	s.eval(t, `() => {
		const id = auditTest.state.activeWindowId;
		auditTest.closeWindow(id);
		window.launchpadFixtureLinks = [];
		auditTest.openApp('launchpad');
	}`)
	s.waitFor(t, "truly empty collection state", 5*time.Second, `() => {
		const empty = document.querySelector('.vd-launchpad-empty');
		return empty && !empty.hidden && empty.querySelector('[data-launchpad-empty-copy]').textContent === t('desktop.launchpad_empty')
			&& empty.querySelector('[data-launchpad-reset]').hidden;
	}`)
}

func TestDesktopLaunchpadEmptyStateLocaleCoverage(t *testing.T) {
	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	keys := []string{"desktop.launchpad_no_results", "desktop.launchpad_reset_filters"}
	english := map[string]string{}
	for _, locale := range locales {
		var words map[string]string
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, filepath.Join("lang", "desktop", locale+".json"))), &words); err != nil {
			t.Fatalf("parse %s locale: %v", locale, err)
		}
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
		var words map[string]string
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, filepath.Join("lang", "desktop", locale+".json"))), &words); err != nil {
			t.Fatalf("parse %s locale: %v", locale, err)
		}
		for _, key := range keys {
			if words[key] == english[key] {
				t.Errorf("%s copies English text for %s", locale, key)
			}
		}
	}
}
