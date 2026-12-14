package svggen

import (
	"context"
	"errors"
	"image"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

func TestSVGPreviewOnlyRendersValidatedElements(t *testing.T) {
	area := image.Rect(0, 512, 2048, 1536)
	const open = `<svg viewBox="0 0 2048 2048"><g><circle cx="7" cy="8" r="3"/>`
	draft, err := sanitizeSVG(open+`<path d="M 1`, area, true)
	if err != nil || !strings.Contains(draft, `viewBox="0 512 2048 1024"`) ||
		!strings.HasSuffix(draft, "</circle></g></svg>") || strings.Contains(draft, "<path") {
		t.Fatalf("draft=%s error=%v", draft, err)
	}
	for _, invalid := range []string{
		open + `<rect onclick="handler" width="10" height="10"/>`,
		open + `<path fill="url(https://example.invalid/a)" d="M 1 1"/>`,
		open + `<foreignObject>`,
		open + `</path>`,
		open + `<circle fill="url(#missing)"/>`,
		open + `<path id="a" id="b" d="M1 1"/>`,
		open + strings.Repeat(" ", maxPreviewBytes),
		`<svg viewBox="0 0 2048 2048"><defs><circle r="4"/></defs>`,
	} {
		if draft, err := sanitizeSVG(invalid, area, true); !errors.Is(err, ErrSVG) || draft != "" {
			t.Fatalf("unsafe preview returned %q, err=%v", draft, err)
		}
	}
	if _, err := safeSVG(open, area); !errors.Is(err, ErrSVG) {
		t.Fatalf("partial export was accepted: %v", err)
	}
}

func TestSVGPreviewUpdates(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var frames []string
		update := previewUpdates(image.Rect(0, 0, 2048, 2048), func(svg string) { frames = append(frames, svg) })
		const header = `<svg viewBox="0 0 2048 2048">`
		const shape = header + `<circle cx="100" cy="30" r="5"/>`
		const more = shape + `<rect width="7" height="4"/>`
		update(header)
		update(shape)
		update(more)
		if len(frames) != 1 || !strings.Contains(frames[0], "</circle>") || strings.Contains(frames[0], "<rect") {
			t.Fatalf("first geometry was skipped or updates were not throttled: %v", frames)
		}
		time.Sleep(400 * time.Millisecond)
		update(more + `<path d="M 4`)
		time.Sleep(time.Second)
		update(more + `<path d="M 4 5`)
		if len(frames) != 2 || !strings.Contains(frames[1], "</rect>") || strings.Contains(frames[1], "<path") {
			t.Fatalf("expected a single new drawing, got %v", frames)
		}
	})
}

func TestSVGPreviewOmitsUnsupportedEffects(t *testing.T) {
	area := image.Rect(0, 0, 2048, 2048)
	const raw = `<svg viewBox="0 0 2048 2048"><defs>
		<linearGradient id="sky"><stop stop-color="#abcdef"/></linearGradient>
		<filter id="blur"><feGaussianBlur stdDeviation="3"/></filter>
		<pattern id="texture"><use href="#motif"/></pattern>
		<g id="motif"><circle r="4"/></g>
		</defs><g filter="url(#blur)"><rect width="99" height="33" fill="url(#sky)"/>
		<path d="M1 1L4 2" stroke="url(#texture)"/></g></svg>`
	draft, err := sanitizeSVG(raw, area, true)
	if err != nil || !strings.Contains(draft, `fill="url(#sky)"`) || !strings.Contains(draft, "<path") {
		t.Fatalf("base drawing missing: %q, err=%v", draft, err)
	}
	for _, removed := range []string{"filter", "pattern", "texture", "blur", "href", "motif"} {
		if strings.Contains(draft, removed) {
			t.Errorf("preview retained %q", removed)
		}
	}
	if _, err := safeSVG(raw, area); !errors.Is(err, ErrSVG) {
		t.Error("the simplified preview bypassed final validation")
	}
	if _, err := sanitizeSVG(strings.Replace(raw, "url(#sky)", "url(https://example.invalid)", 1), area, true); !errors.Is(err, ErrSVG) {
		t.Error("simplified preview allowed an external paint")
	}
}

func TestSVGCompletionRequiresTerminalEvent(t *testing.T) {
	for _, tc := range []struct {
		frame string
		want  error
	}{
		{`{"content":"<svg></svg>","stop":false}`, ErrRuntime},
		{`{"content":"","stop":true,"stop_type":"limit"}`, ErrOutputLimit},
		{`{"error":{"code":500}}`, ErrRuntime},
		{`{"content":`, ErrRuntime},
	} {
		got, err := readCompletion(strings.NewReader("data: "+tc.frame+"\n\n"), nil)
		if !errors.Is(err, tc.want) || got != "" {
			t.Fatalf("output=%q error=%v, want %v", got, err, tc.want)
		}
	}
}

func TestSVGWaitForVRAM(t *testing.T) {
	for _, tc := range []struct {
		name  string
		after int
		want  error
	}{
		{"freed", 2, nil},
		{"still occupied", 0, ErrVRAMBusy},
		{"cancelled", 1, context.Canceled},
		{"probe failed", 1, ErrRuntime},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				ctx, cancel := context.WithCancel(t.Context())
				defer cancel()
				start := time.Now()
				calls := 0
				device := Device{TotalMiB: 8192, FreeMiB: 100}
				got, err := waitForVRAM(ctx, device, func(d Device) {
					if d.FreeMiB != 100+calls {
						t.Errorf("waiting status lost the latest reading: %+v", d)
					}
					if tc.want == context.Canceled {
						cancel()
					}
				}, func() (Device, error) {
					calls++
					device.FreeMiB++
					if tc.after == calls {
						device.FreeMiB = 5697
						return device, tc.want
					}
					return device, ErrVRAMBusy
				})
				if !errors.Is(err, tc.want) || got != device {
					t.Fatalf("device=%+v err=%v", got, err)
				}
				if tc.want == ErrVRAMBusy && (time.Since(start) != 30*time.Second || calls > 10) {
					t.Fatalf("probes=%d elapsed=%v", calls, time.Since(start))
				}
				if tc.want == context.Canceled && calls != 0 {
					t.Fatal("probed after cancellation")
				}
				if tc.want == nil && calls != 2 {
					t.Fatalf("unexpected probe count %d", calls)
				}
			})
		})
	}
}

func TestSVGGenerationLimits(t *testing.T) {
	for _, tc := range []struct{ free, size, tokens int }{
		{4500, 16384, 14000}, {5499, 16384, 14000}, {5500, 24576, 22000},
		{5697, 24576, 22000}, {8191, 24576, 22000}, {8192, 32768, 30000},
	} {
		size, tokens := generationLimits(tc.free)
		if size != tc.size || tokens != tc.tokens {
			t.Errorf("%d MiB: got %d/%d", tc.free, size, tokens)
		}
	}
	for _, tc := range []struct {
		name     string
		free     int
		emitted  bool
		cause    error
		attempts int
	}{
		{"fallback", 5697, false, &runtimeSetupFailure{setupGPU, "vulkan", ErrVRAMBusy}, 2},
		{"minimum", 4500, false, ErrVRAMBusy, 1},
		{"already streaming", 5697, true, ErrVRAMBusy, 1},
		{"unreaped", 5697, false, &runtimeStopping{cause: ErrVRAMBusy}, 1},
		{"output limit", 5697, false, ErrOutputLimit, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			attempts := 0
			value, err := runWithLimits(t.Context(), tc.free, func(_ context.Context, size, tokens int, started func()) (string, error) {
				attempts++
				if tc.emitted {
					started()
				}
				if attempts == 1 {
					return "", tc.cause
				}
				if size != 16384 || tokens != 14000 {
					t.Fatalf("unexpected fallback %d/%d", size, tokens)
				}
				return "ok", nil
			})
			if attempts != tc.attempts || attempts == 2 && (value != "ok" || err != nil) || attempts == 1 && err != tc.cause {
				t.Fatalf("attempts=%d, value=%q, err=%v", attempts, value, err)
			}
		})
	}
}

func TestSafeSVGRepeatedIDs(t *testing.T) {
	area := image.Rect(0, 0, 2048, 2048)
	const open = `<svg viewBox="0 0 20 20"><defs>
<linearGradient id="shade"><stop stop-color="#123456"/></linearGradient>
<radialGradient id="shade"><stop stop-color="#654321"/></radialGradient>
<g id="detail"><rect width="4" height="2" fill="url(#shade)"/></g>
<g id="detail"><circle r="3"/></g></defs><use href="#detail"/>`

	for _, preview := range []bool{false, true} {
		raw := open
		if !preview {
			raw += `</svg>`
		}
		got, err := sanitizeSVG(raw, area, preview)
		if err != nil {
			t.Fatalf("preview=%v: %v", preview, err)
		}
		if strings.Count(got, `id="shade"`) != 1 || strings.Count(got, `id="detail"`) != 1 {
			t.Fatalf("preview=%v: repeated IDs in %s", preview, got)
		}
		for _, part := range []string{`<linearGradient id="shade">`, `<radialGradient>`, `<g id="detail"><rect`, `<g><circle`, `fill="url(#shade)"`, `href="#detail"`} {
			if !strings.Contains(got, part) {
				t.Errorf("preview=%v: missing %s in %s", preview, part, got)
			}
		}
	}
}

func TestSafeSVGLocalUse(t *testing.T) {
	area := image.Rect(0, 0, 2048, 2048)
	const start = `<svg viewBox="0 0 1024 1024">`
	const defs = `<defs><linearGradient id="paint"><stop stop-color="#ff077e"/></linearGradient>` +
		`<g id="detail"><ellipse rx="3" ry="2" fill="url(#paint)" stroke="url(#paint)"/><path d="M1 1L4 2"/></g></defs>`
	const use = `<use href="#detail" transform="translate(10 12)"/>`
	for _, preview := range []bool{false, true} {
		raw := start + defs + use + `<use href="#detail" x="10" y="20"/>`
		if !preview {
			raw += `</svg>`
		}
		got, err := sanitizeSVG(raw, area, preview)
		if err != nil || strings.Count(got, `href="#detail"`) != 2 || strings.Count(got, `url(#paint)`) != 2 {
			t.Fatalf("preview=%v: SVG=%q, err=%v", preview, got, err)
		}
	}

	for name, content := range map[string]string{
		"external href":     defs + `<use href="https://example.invalid/paint.svg#detail"/>`,
		"relative href":     defs + `<use href="paint.svg#detail"/>`,
		"wrong target":      defs + `<use href="#paint"/>`,
		"missing target":    defs + `<use href="#missing"/>`,
		"missing href":      defs + `<use x="1"/>`,
		"visible target":    `<g id="detail"><circle r="2"/></g>` + use,
		"descendant target": `<defs><g><circle id="detail" r="2"/></g></defs>` + use,
		"recursive use":     `<defs><g id="detail">` + use + `</g></defs>` + use,
		"chained use":       `<defs><g id="detail"><use href="#other"/></g><circle id="other" r="2"/></defs>` + use,
		"clip-local paint":  `<defs><linearGradient id="paint"/><clipPath id="c"><rect fill="url(#paint)"/></clipPath></defs><rect clip-path="url(#c)"/>`,
		"gradient chaining": `<defs><linearGradient id="other"/><linearGradient id="paint" fill="url(#other)"/></defs><rect fill="url(#paint)"/>`,
		"element expansion": `<defs><g id="detail">` + strings.Repeat(`<circle r="2"/>`, 90) + `</g></defs>` + strings.Repeat(use, 90),
		"byte expansion":    `<defs><path id="detail" d="M0 0 ` + strings.Repeat(`L1 1 `, 6000) + `"/></defs>` + strings.Repeat(use, 70),
	} {
		t.Run(name, func(t *testing.T) {
			raw := start + content + `</svg>`
			for _, preview := range []bool{false, true} {
				if got, err := sanitizeSVG(raw, area, preview); !errors.Is(err, ErrSVG) || got != "" {
					t.Fatalf("invalid use escaped validation (preview=%v, SVG bytes=%d, error=%v)", preview, len(got), err)
				}
			}
		})
	}
}
