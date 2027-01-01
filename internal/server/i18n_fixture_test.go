package server

import (
	"io"
	"log/slog"
	"sync"

	"aurago/internal/i18n"
	"aurago/ui"
)

var uiTranslationsOnce sync.Once

// loadUITranslations loads the real UI translations once per test binary. Every load parses and re-encodes
// all sixteen locales, which takes seconds and tens of seconds under the race detector, so fixtures share
// one load. A test that replaces the global store must restore it with i18n.Load in its cleanup.
func loadUITranslations() {
	uiTranslationsOnce.Do(func() { i18n.Load(ui.Content, slog.New(slog.NewTextHandler(io.Discard, nil))) })
}
