package ui

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

func TestAgentSkillTemplateDialogBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)

	names := []string{
		"minimal_skill", "api_client", "data_transformer", "notification_sender", "monitor_check",
		"log_analyzer", "docker_manager", "backup_runner", "database_query", "ssh_executor",
		"mqtt_publisher", "daemon_monitor", "daemon_watcher", "daemon_listener", "daemon_mission",
	}
	templates := make([]map[string]string, 0, len(names))
	for _, name := range names {
		templates = append(templates, map[string]string{"Name": name, "Description": "English fallback: " + name})
	}
	templateReply, err := json.Marshal(map[string]any{"status": "ok", "templates": templates})
	if err != nil {
		t.Fatal(err)
	}
	page := operationalFixture(t, browser, "/skills", "skills.html", "skills", map[string]string{
		"/api/skills/templates": string(templateReply),
	})
	page.MustWait(`() => document.querySelectorAll('#template-select option').length === 16`)
	page.MustElement(`button[data-action="show-template"]`).MustClick()
	page.MustWait(`() => document.querySelector('#template-modal')?.classList.contains('active') && document.activeElement?.id === 'template-select'`)

	// Follow the real Tab sequence to the last field so the modal body scrolls naturally.
	page.Keyboard.MustType(input.Tab)
	page.Keyboard.MustType(input.KeyS, input.KeyY, input.KeyN, input.KeyT, input.KeyH, input.KeyE, input.KeyT, input.KeyI, input.KeyC)
	for range 6 {
		page.Keyboard.MustType(input.Tab)
	}
	if !page.MustEval(`() => {
		const body = document.querySelector('#template-modal .modal-body');
		const doc = document.getElementById('template-documentation').getBoundingClientRect();
		return document.activeElement.id === 'template-documentation' && body.scrollTop > 0 &&
			doc.top >= body.getBoundingClientRect().top && doc.bottom <= body.getBoundingClientRect().bottom;
	}`).Bool() {
		t.Fatal("Tab to documentation must scroll the template form to the focused field")
	}
	page.MustElement("#template-modal .modal-actions .btn-secondary").MustClick()
	page.Keyboard.MustType(input.Escape)
	page.MustElement(`button[data-action="show-template"]`).MustClick()
	page.MustWait(`() => document.querySelector('#template-modal')?.classList.contains('active') && document.activeElement?.id === 'template-select'`)
	if !page.MustEval(`() => {
		const modal = document.getElementById('template-modal'), body = modal.querySelector('.modal-body');
		const first = document.getElementById('template-select').getBoundingClientRect(), box = body.getBoundingClientRect();
		const fields = ['template-skill-name','template-description-input','template-category-input','template-tags-input',
			'template-base-url-input','template-dependencies-input','template-documentation'];
		return body.scrollTop === 0 && modal.querySelector('.modal').scrollTop === 0 &&
			first.top >= box.top && first.bottom <= box.bottom && first.top >= 0 && first.bottom <= innerHeight &&
			fields.every(id => document.getElementById(id).value === '') &&
			document.getElementById('template-select').value === '' &&
			document.getElementById('template-submit-btn').disabled;
	}`).Bool() {
		t.Fatal("reopened template form must be blank, scrolled to its top and focused on the first field")
	}

	for _, name := range names {
		page.MustEval(`name => {
			const select = document.getElementById('template-select');
			select.value = name;
			select.dispatchEvent(new Event('change', {bubbles:true}));
		}`, name)
		if !page.MustEval(`name => {
			const expected = window.I18N['skills.template_info_' + name] || '';
			const select = document.getElementById('template-select');
			const description = document.getElementById('template-description').textContent.trim();
			return select.value === name && expected.trim() !== '' && description === expected &&
				!description.startsWith('English fallback:') && !description.startsWith('skills.template_info_') &&
				!document.getElementById('template-submit-btn').disabled;
		}`, name).Bool() {
			t.Fatalf("template %q must retain its identifier and show the selected-language description", name)
		}
	}
}

func TestOperationalMissionKeyboardAndEmptyStatesBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := operationalFixture(t, browser, "/missions/v2", "missions_v2.html", "missions", map[string]string{
		"/api/missions/v2":                `{"missions":[]}`,
		"/api/missions/v2/remote-targets": `{"targets":[{"nest_id":"1","egg_id":"2","nest_name":"Target nest","egg_name":"Target egg"}]}`,
	})
	page.MustElement("#open-mission-modal-btn").MustClick()
	page.MustWait(`() => document.querySelector('#remote-target-select')?.options.length === 2`)
	page.MustElement(`input[name="runner-type"][value="local"]`).MustFocus()
	page.Keyboard.MustType(input.ArrowRight)
	if !page.MustEval(`() => document.querySelector('input[name="runner-type"][value="remote"]').checked`).Bool() {
		t.Fatal("ArrowRight must select the remote runner")
	}
	page.Keyboard.MustType(input.Tab)
	if !page.MustEval(`() => {
		const target = document.getElementById('remote-target-select'), box = target.getBoundingClientRect();
		const body = document.querySelector('#modal .modal-body').getBoundingClientRect();
		return document.activeElement === target && box.left >= body.left && box.right <= body.right &&
			document.querySelector('#modal .modal-body').scrollLeft === 0;
	}`).Bool() {
		t.Fatal("the remote target must remain visible and keyboard reachable at 390 px")
	}
	page.KeyActions().Press(input.ShiftLeft).Type(input.Tab).MustDo()
	page.Keyboard.MustType(input.ArrowLeft)
	if !page.MustEval(`() => {
		const local = document.querySelector('input[name="runner-type"][value="local"]');
		const label = local.closest('.mission-runner-option')?.getBoundingClientRect();
		return local.checked && label && label.left >= 0 && label.right <= innerWidth;
	}`).Bool() {
		t.Fatal("ArrowLeft must return to the visible local runner option")
	}
	page.Keyboard.MustType(input.ArrowRight, input.Tab)
	if page.MustEval(`() => document.activeElement.id`).String() != "remote-target-select" {
		t.Fatal("the target select must remain reachable after returning to the remote option")
	}

	for _, id := range []string{"mission-locked", "mission-auto-prepare"} {
		found := false
		for range 48 {
			if page.MustEval(`id => document.activeElement?.id === id`, id).Bool() {
				found = true
				break
			}
			page.Keyboard.MustType(input.Tab)
		}
		if !found {
			t.Fatalf("%s is not reachable in the mission dialog Tab sequence", id)
		}
		if !page.MustEval(`id => {
			const control = document.getElementById(id);
			const text = [...control.labels].map(label => label.textContent.trim()).filter(Boolean).join(' ');
			const wrapper = control.closest('.toggle');
			return text !== '' && control.matches(':focus-visible') && wrapper &&
				getComputedStyle(wrapper).outlineStyle === 'solid' && !!control.getAttribute('aria-describedby');
		}`, id).Bool() {
			t.Fatalf("%s must expose its name, state description and visible keyboard focus", id)
		}
		before := page.MustEval(`() => document.activeElement.checked`).Bool()
		page.Keyboard.MustType(input.Space)
		if page.MustEval(`() => document.activeElement.checked`).Bool() == before {
			t.Fatalf("Space must toggle the focused mission switch %s", id)
		}
	}
	page.Keyboard.MustType(input.Escape)
	page.MustWait(`() => !document.querySelector('#modal')?.classList.contains('active')`)

	page.MustElement("#open-mission-modal-btn").MustClick()
	page.MustElement(`[data-exec-type="triggered"]`).MustClick()
	if !page.MustEval(`() => {
		const buttons = [...document.querySelectorAll('.trigger-type-btn')];
		return buttons.length >= 16 && buttons.every(button => {
			button.click();
			const panel = document.getElementById('trigger-' + button.dataset.trigger);
			return button.getAttribute('aria-pressed') === 'true' && button.classList.contains('active') &&
				document.querySelectorAll('.trigger-type-btn[aria-pressed="true"]').length === 1 &&
				panel?.classList.contains('active') && panel.getClientRects().length > 0;
		});
	}`).Bool() {
		t.Fatal("each trigger must expose the single selected state and its matching visible form")
	}
	page.Keyboard.MustType(input.Escape)

	page.MustElement("#filter-triggered").MustClick()
	assertMissionEmptyHint := func() {
		t.Helper()
		if !page.MustEval(`() => {
			const empty = document.querySelector('#missions-grid .empty-state');
			const title = empty?.querySelector('h3')?.textContent.trim();
			const hint = empty?.querySelector('p')?.textContent.trim();
			return !!title && !!hint && title !== hint &&
				document.querySelectorAll('#missions-clear-filter').length === 1;
		}`).Bool() {
			t.Fatal("empty mission views must show one distinct hint and a working reset control")
		}
	}
	assertMissionEmptyHint()
	page.MustElement(`[data-view-mode="list"]`).MustClick()
	assertMissionEmptyHint()
	page.MustElement("#missions-search").MustInput("synthetic-no-match")
	assertMissionEmptyHint()
	page.MustElement("#missions-clear-filter").MustClick()
	page.MustWait(`() => document.querySelector('#missions-search').value === '' &&
		document.querySelector('#filter-all').getAttribute('aria-pressed') === 'true' &&
		!!document.querySelector('#missions-empty-create-btn')`)
}

func TestOperationalMediaLoadingPagingAndKeyboardBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	images := make([]map[string]any, 33)
	for i := range images {
		images[i] = map[string]any{"id": i + 1, "filename": fmt.Sprintf("image-%02d.png", i+1), "prompt": "Synthetic fixture"}
	}
	imagePage := func(first, last int) string {
		body, err := json.Marshal(map[string]any{"status": "ok", "images": images[first:last], "total": len(images)})
		if err != nil {
			t.Fatal(err)
		}
		return string(body)
	}
	page := operationalFixture(t, browser, "/media", "media.html", "media", map[string]string{
		"/api/image-gallery":           imagePage(0, 30),
		"/api/image-gallery?offset=30": imagePage(30, 33),
		"/api/media?type=audio":        `{"status":"ok","items":[{"id":1,"filename":"test.wav","web_path":"/audio.wav","format":"wav","media_type":"audio"}],"total":1}`,
		"/api/media?type=video":        `{"status":"ok","items":[{"id":2,"filename":"test.mp4","web_path":"","format":"mp4","media_type":"video"}],"total":1}`,
		"/api/media?type=document":     `{"status":"ok","items":[{"id":3,"filename":"notes.pdf","web_path":"","format":"pdf","media_type":"document"}],"total":1}`,
	})
	page.MustWait(`() => document.querySelectorAll('#gallery-grid .gallery-card').length === 30`)
	assertImagePage := func(wantFirstID string, count int, pageNumber string) {
		t.Helper()
		if !page.MustEval(`args => {
			const [wantFirstID,count,pageNumber] = args;
			const cards = [...document.querySelectorAll('#gallery-grid .gallery-card')];
			const first = cards[0]?.getBoundingClientRect();
			const digits = document.getElementById('gallery-page-info').textContent.match(/\d+/g) || [];
			return cards.length === count && cards[0]?.getAttribute('data-media-id') === wantFirstID &&
				digits[0] === pageNumber && document.activeElement.id === 'panel-images' && first &&
				first.top >= 0 && first.top < innerHeight && !document.querySelector('.media-skeleton-grid');
		}`, []any{wantFirstID, count, pageNumber}).Bool() {
			t.Fatalf("image page %s must be visible, current and focused (first image id %s)", pageNumber, wantFirstID)
		}
	}
	for _, width := range []int{390, 1280} {
		page.MustSetViewport(width, 844, 1, false)
		page.MustElement("#gallery-last").MustClick()
		page.MustWait(`() => document.querySelectorAll('#gallery-grid .gallery-card').length === 3`)
		assertImagePage("31", 3, "2")
		page.MustElement("#gallery-prev").MustClick()
		page.MustWait(`() => document.querySelectorAll('#gallery-grid .gallery-card').length === 30`)
		assertImagePage("1", 30, "1")
		page.MustElement("#gallery-next").MustClick()
		page.MustWait(`() => document.querySelectorAll('#gallery-grid .gallery-card').length === 3`)
		assertImagePage("31", 3, "2")
		page.MustElement("#gallery-first").MustClick()
		page.MustWait(`() => document.querySelectorAll('#gallery-grid .gallery-card').length === 30`)
		assertImagePage("1", 30, "1")
	}

	assertTabs := func(selector string, panelPrefix string, count int) {
		t.Helper()
		for _, width := range []int{390, 1280} {
			page.MustSetViewport(width, 844, 1, false)
			tabs := page.MustElements(selector)
			if len(tabs) != count {
				t.Fatalf("%s has %d tabs, want %d", selector, len(tabs), count)
			}
			for direction, key := range []input.Key{input.ArrowRight, input.ArrowLeft} {
				tabs.First().MustClick()
				current := 0
				for step := 0; step < len(tabs); step++ {
					expected := (current + 1) % len(tabs)
					if key == input.ArrowLeft {
						expected = (current - 1 + len(tabs)) % len(tabs)
					}
					page.Keyboard.MustType(key)
					wantID := tabs[expected].MustAttribute("id")
					if got := page.MustEval(`() => document.activeElement?.id`).String(); wantID == nil || got != *wantID {
						t.Fatalf("%s width %d direction %d step %d focused %q, want %v", selector, width, direction, step+1, got, wantID)
					}
					if !page.MustEval(`args => {
						const [selector,panelPrefix,count] = args;
						const tabs = [...document.querySelectorAll(selector)];
						const active = document.activeElement;
						const panel = document.getElementById(panelPrefix + active.id.slice(4));
						return tabs.filter(tab => tab.getAttribute('aria-selected') === 'true').length === 1 &&
							active.getAttribute('aria-selected') === 'true' && active.classList.contains('active') &&
							active.tabIndex === 0 && panel?.classList.contains('active') && panel.getClientRects().length > 0;
					}`, []any{selector, panelPrefix, count}).Bool() {
						t.Fatalf("%s width %d direction %d step %d lost tab/panel synchronization", selector, width, direction, step+1)
					}
					current = expected
				}
			}
		}
	}
	assertTabs(".media-tabs [role=tab]", "panel-", 4)
	page.MustElement("#tab-audio").MustClick()
	page.MustWait(`() => document.querySelector('.audio-progress-bar')?.getAttribute('aria-valuemax') === '3'`)
	page.MustElement(".audio-play-btn").MustFocus()
	page.Keyboard.MustType(input.Tab)
	if !page.MustEval(`() => document.activeElement.matches('.audio-progress-bar') &&
		document.activeElement.getAttribute('aria-label') && document.activeElement.getAttribute('aria-valuemax') === '3' &&
		document.activeElement.getAttribute('aria-valuetext') === '0:00 von 0:03'`).Bool() {
		t.Fatal("Tab from play must reach a named seek slider with current position and duration")
	}
	page.Keyboard.MustType(input.ArrowRight)
	if page.MustEval(`() => document.activeElement.getAttribute('aria-valuenow')`).String() != "1" {
		t.Fatal("ArrowRight must advance the audio seek slider")
	}
	page.Keyboard.MustType(input.ArrowLeft)
	if page.MustEval(`() => document.activeElement.getAttribute('aria-valuenow')`).String() != "0" ||
		page.MustEval(`() => document.activeElement.getAttribute('aria-valuetext')`).String() != "0:00 von 0:03" {
		t.Fatal("ArrowLeft must move the audio seek slider back")
	}

	mediaTabs := []struct{ id, selector string }{
		{"images", "#gallery-grid .gallery-card"},
		{"audio", "#audio-grid .media-audio-card"},
		{"videos", "#video-grid .media-video-card"},
		{"documents", "#doc-list .media-doc-row"},
	}
	for _, width := range []int{390, 1280} {
		page.MustSetViewport(width, 844, 1, false)
		for _, tab := range mediaTabs {
			page.MustElement("#tab-" + tab.id).MustClick()
			page.MustWait(`selector => document.querySelectorAll(selector).length > 0 && !document.querySelector('.media-skeleton-grid')`, tab.selector)
		}
	}

	knowledge := operationalFixture(t, browser, "/knowledge", "knowledge.html", "knowledge", map[string]string{
		"/api/knowledge":    `[]`,
		"/api/devices":      `[]`,
		"/api/contacts":     `[]`,
		"/api/credentials":  `[]`,
		"/api/appointments": `[]`,
		"/api/todos":        `[]`,
	})
	knowledgeTabs := knowledge.MustElements(".kc-tabs [role=tab]")
	for _, width := range []int{390, 1280} {
		knowledge.MustSetViewport(width, 844, 1, false)
		for _, key := range []input.Key{input.ArrowRight, input.ArrowLeft} {
			knowledgeTabs.First().MustClick()
			current := 0
			for step := 0; step < len(knowledgeTabs); step++ {
				expected := (current + 1) % len(knowledgeTabs)
				if key == input.ArrowLeft {
					expected = (current - 1 + len(knowledgeTabs)) % len(knowledgeTabs)
				}
				knowledge.Keyboard.MustType(key)
				wantID := knowledgeTabs[expected].MustAttribute("id")
				if got := knowledge.MustEval(`() => document.activeElement?.id`).String(); wantID == nil || got != *wantID {
					t.Fatalf("knowledge width %d key %v step %d focused %q, want %v", width, key, step+1, got, wantID)
				}
				if !knowledge.MustEval(`() => {
					const active = document.activeElement;
					const panel = document.getElementById(active.getAttribute('aria-controls'));
					return active.getAttribute('aria-selected') === 'true' && active.classList.contains('active') &&
						active.tabIndex === 0 && panel?.classList.contains('active') && panel.getClientRects().length > 0 &&
						document.querySelectorAll('.kc-tabs [role=tab][aria-selected="true"]').length === 1;
				}`).Bool() {
					t.Fatalf("knowledge tabs width %d lost focus, state or visible panel", width)
				}
				current = expected
			}
		}
	}
}

func TestKnowledgeModalInputNamesBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := operationalFixture(t, browser, "/knowledge", "knowledge.html", "knowledge", map[string]string{
		"/api/knowledge":     `[]`,
		"/api/devices":       `[]`,
		"/api/contacts":      `[]`,
		"/api/credentials":   `[]`,
		"/api/appointments":  `[]`,
		"/api/todos":         `[]`,
		"/api/vault/status":  `{"exists":true}`,
		"/api/vault/secrets": `[]`,
	})

	checkDialog := func(modalID, triggerSelector string, expected []string) {
		t.Helper()
		if len(expected) == 0 {
			t.Fatal("dialog needs an explicit expected field list")
		}
		page.MustWait(`id => {
			const modal = document.getElementById(id);
			return modal?.classList.contains('active') && modal.contains(document.activeElement);
		}`, modalID)
		metadataJSON := page.MustEval(`id => {
			const modal = document.getElementById(id);
			const fields = [...modal.querySelectorAll('input:not([type="hidden"]), textarea, select')]
				.filter(el => !el.disabled && el.getClientRects().length > 0);
			return JSON.stringify(fields.map(el => {
				const refs = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
				const referenced = refs.map(ref => document.getElementById(ref)?.textContent || '').join(' ');
				const labels = [...(el.labels || [])].map(label => label.textContent.trim()).filter(Boolean).join(' ');
				const name = (el.getAttribute('aria-label') || referenced || labels || el.getAttribute('title') || '')
					.replace(/\s+/g, ' ').trim();
				return {id:el.id, name, keyboardFocusable:el.tabIndex >= 0};
			}));
		}`, modalID).String()
		var controls []struct {
			ID                string `json:"id"`
			Name              string `json:"name"`
			KeyboardFocusable bool   `json:"keyboardFocusable"`
		}
		if err := json.Unmarshal([]byte(metadataJSON), &controls); err != nil {
			t.Fatalf("decode %s field metadata: %v", modalID, err)
		}
		if len(controls) != len(expected) {
			t.Fatalf("%s has %d visible inputs/switches, want %d: %+v", modalID, len(controls), len(expected), controls)
		}
		seenNames := make(map[string]bool, len(controls))
		for i, control := range controls {
			if control.ID != expected[i] || strings.TrimSpace(control.Name) == "" || !control.KeyboardFocusable {
				t.Fatalf("%s field %d = %+v, want id %q and a stable accessible name", modalID, i, control, expected[i])
			}
			name := strings.ToLower(strings.Join(strings.Fields(control.Name), " "))
			if seenNames[name] {
				t.Fatalf("%s has duplicate accessible name %q", modalID, control.Name)
			}
			seenNames[name] = true
		}

		visited := make([]string, 0, len(expected))
		for steps := 0; steps < len(expected)+20 && len(visited) < len(expected); steps++ {
			activeID := page.MustEval(`() => document.activeElement?.id || ''`).String()
			for i, fieldID := range expected {
				if activeID != fieldID {
					continue
				}
				// Chromium tabs through the date and time segments of one native input.
				if i == len(visited)-1 && page.MustEval(`() => document.activeElement.matches('input[type=date],input[type=datetime-local]')`).Bool() {
					break
				}
				if i != len(visited) {
					t.Fatalf("%s Tab order reached %q at position %d, want %q", modalID, activeID, len(visited), expected[len(visited)])
				}
				if !page.MustEval(`() => document.activeElement.matches(':focus-visible')`).Bool() {
					t.Fatalf("%s field %q did not show keyboard focus", modalID, activeID)
				}
				visited = append(visited, activeID)
				break
			}
			if len(visited) < len(expected) {
				page.Keyboard.MustType(input.Tab)
			}
		}
		if len(visited) != len(expected) {
			t.Fatalf("%s Tab sequence reached %v, want %v", modalID, visited, expected)
		}
		page.Keyboard.MustType(input.Escape)
		page.MustWait(`id => !document.getElementById(id)?.classList.contains('active')`, modalID)
		if !page.MustEval(`selector => document.activeElement?.matches(selector)`, triggerSelector).Bool() {
			t.Fatalf("closing %s without saving must restore the action that opened it", modalID)
		}
	}

	page.MustElement(`[data-kc-action="open-contact"]`).MustClick()
	checkDialog("contact-modal", `[data-kc-action="open-contact"]`, []string{
		"contact-name", "contact-email", "contact-relationship", "contact-phone", "contact-mobile", "contact-address", "contact-notes",
	})
	page.MustElement("#tab-devices").MustClick()
	page.MustElement(`[data-kc-action="open-device"]`).MustClick()
	checkDialog("device-modal", `[data-kc-action="open-device"]`, []string{
		"device-name", "device-type", "device-port", "device-ip", "device-credential", "device-description", "device-mac", "device-tags",
	})
	page.MustElement("#tab-credentials").MustClick()
	page.MustElement(`[data-kc-action="open-credential"]`).MustClick()
	checkDialog("credential-modal", `[data-kc-action="open-credential"]`, []string{
		"credential-name", "credential-type", "credential-host", "credential-username", "credential-password",
		"credential-certificate-mode", "credential-certificate-text", "credential-description", "credential-allow-python", "credential-allow-virtual-computers",
	})
	page.MustElement("#tab-appointments").MustClick()
	page.MustElement(`[data-kc-action="open-appointment"]`).MustClick()
	checkDialog("appointment-modal", `[data-kc-action="open-appointment"]`, []string{
		"appointment-title", "appointment-description", "appointment-datetime", "appointment-notification", "appointment-wake-agent", "appointment-participant-search",
	})
	page.MustElement("#tab-todos").MustClick()
	page.MustElement(`[data-kc-action="open-todo"]`).MustClick()
	checkDialog("todo-modal", `[data-kc-action="open-todo"]`, []string{
		"todo-title", "todo-description", "todo-priority", "todo-due-date", "todo-remind-daily",
	})
	page.MustElement("#tab-secrets").MustClick()
	page.MustWait(`() => !!document.querySelector('#secrets-main .secrets-btn-small')`)
	page.MustElement("#secrets-main .secrets-btn-small").MustClick()
	checkDialog("secrets-dialog", "#secrets-main .secrets-btn-small", []string{"secret-key", "secret-value"})
}
