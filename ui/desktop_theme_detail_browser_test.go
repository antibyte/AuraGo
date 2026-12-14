package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/proto"
)

// Exercise the actual generated controls. A skin can accidentally paint a running
// light on a closed launcher, or reset the padding that keeps the lens off the text.
func TestDesktopThemeLauncherDetailsBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	combos := themeSweepCombinations(t, parseDesktopThemeRegistry(t))
	s.setViewport(t, 1280)
	s.openApps(t, "calculator")
	for _, viewport := range []struct {
		width int
		touch bool
	}{{1280, false}, {390, true}} {
		if viewport.touch {
			if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(s.page); err != nil {
				t.Fatal(err)
			}
			s.setViewport(t, viewport.width)
		}
		for _, c := range combos {
			settings := map[string]string{"appearance.theme": c.theme.ID, "appearance.icon_theme": c.theme.IconTheme}
			if c.theme.SchemeSetting != "" {
				settings[c.theme.SchemeSetting] = c.mode
			}
			s.store.set(settings)
			s.pushSettings(t)
			s.eval(t, `() => document.getElementById('vd-start-button').click()`)
			s.settle(t)
			var issues []string
			s.evalInto(t, &issues, `async (theme, touch) => {
				const issues = [];
				const menu = document.getElementById('vd-start-menu');
				const field = document.getElementById('vd-start-search');
				const lens = getComputedStyle(field.parentElement, '::before');
				const box = menu.getBoundingClientRect();
				if (document.body.dataset.theme !== theme || !field.offsetWidth) issues.push('Start is not open in the requested theme');
				if (lens.maskImage === 'none' || lens.pointerEvents !== 'none' ||
					parseFloat(lens.marginInlineStart) + parseFloat(lens.width) >= parseFloat(getComputedStyle(field).paddingInlineStart)) {
					issues.push('missing or overlapping search lens');
				}
				if (touch) {
					if (box.left < 0 || Math.abs(box.left - (innerWidth - box.right)) > 1) issues.push('off-centre touch sheet');
					return issues;
				}

				const buttons = [...document.querySelectorAll('#vd-taskbar-apps [data-window-count]')];
				if (!buttons.some(b => +b.dataset.windowCount) || !buttons.some(b => !+b.dataset.windowCount)) {
					issues.push('expected both a running app and a closed pin');
				}
				for (const b of buttons) {
					const light = getComputedStyle(b, '::after');
					const painted = light.content !== 'none' && light.display !== 'none' && +light.opacity > 0;
					if (painted !== (+b.dataset.windowCount > 0)) issues.push(b.dataset.appId + ' has the wrong running indicator');
				}
				if (theme === 'organic') {
					const wood = new Image();
					wood.src = '/img/themes/organic-walnut.webp';
					await wood.decode();
					for (const selector of ['.vd-taskbar', '.vd-window-titlebar', '.vd-start-menu', '.vd-calc-keys [data-key="7"]']) {
						const style = getComputedStyle(document.querySelector(selector));
						const layer = style.backgroundImage.split(/, (?=url|(?:linear|radial)-gradient)/).findIndex(value => value.includes(wood.src));
						if (layer < 0 || style.backgroundRepeat.split(', ')[layer] !== 'no-repeat') issues.push(selector + ' lacks continuous walnut');
					}
					if (CSS.supports('background-position', 'mod(sibling-index() * 1%, 100%) 50%')) {
						const grain = key => getComputedStyle(document.querySelector('.vd-calc-keys [data-key="' + key + '"]')).backgroundPosition;
						if (grain(7) === grain(8)) issues.push('neighbouring keys repeat the same wood grain');
					}
				}
				return issues;
			}`, c.theme.ID, viewport.touch)
			for _, issue := range issues {
				t.Errorf("%s at %d px: %s", c.label(), viewport.width, issue)
			}
			s.eval(t, `() => document.getElementById('vd-start-button').click()`)
		}
	}
}
