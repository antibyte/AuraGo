package tools

import "testing"

func TestTTSCacheKeyNamesTheSpeakerAndChangesWithTextAndLanguage(t *testing.T) {
	base := TTSConfig{Provider: "SanoTTS", Language: "de"}
	key, provider := TTSCacheKey(base, "Guten Abend.")
	if provider != "sanotts" {
		t.Fatalf("provider = %q, want sanotts", provider)
	}
	if again, _ := TTSCacheKey(base, "Guten Abend."); again != key {
		t.Fatal("the key is not stable for the same config and text")
	}
	if other, _ := TTSCacheKey(base, "Guten Morgen."); other == key {
		t.Fatal("the key does not change with the text")
	}
	en := base
	en.Language = "en"
	if other, _ := TTSCacheKey(en, "Guten Abend."); other == key {
		t.Fatal("the key does not change with the language")
	}
	if key != ttsCacheKey(base, "Guten Abend.") {
		t.Fatal("a config that needs no resolving must give ttsCacheKey unchanged")
	}

	// Phonon hands a language it does not speak to sanoTTS before it caches; the key follows the speaker.
	phononCS := TTSConfig{Provider: "phonon", Language: "cs"}
	if _, speaker := TTSCacheKey(phononCS, "Dobry den."); speaker != "sanotts" {
		t.Fatalf("speaker for phonon+cs = %q, want sanotts", speaker)
	}
}
