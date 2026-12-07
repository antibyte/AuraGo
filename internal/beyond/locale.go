package beyond

import "strings"

// languageNames maps a user interface locale to the English name of its language. The prompts are
// written in English and name the language the model has to answer in.
var languageNames = map[string]string{
	"cs": "Czech", "da": "Danish", "de": "German", "el": "Greek", "en": "English", "es": "Spanish",
	"fr": "French", "hi": "Hindi", "it": "Italian", "ja": "Japanese", "nl": "Dutch", "no": "Norwegian",
	"pl": "Polish", "pt": "Portuguese", "sv": "Swedish", "zh": "Chinese",
}

// LanguageName returns the English name of a user interface locale; an unknown code is returned
// unchanged.
func LanguageName(locale string) string {
	if name, ok := languageNames[strings.ToLower(strings.TrimSpace(locale))]; ok {
		return name
	}
	return locale
}
