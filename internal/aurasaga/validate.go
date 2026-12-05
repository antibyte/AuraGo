package aurasaga

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// ErrInvalidAnswer means a model answer failed validation. The message names the rule, never the text.
var ErrInvalidAnswer = errors.New("aurasaga: invalid answer")

const (
	maxParagraphs = 4
	maxOptions    = 2
	maxLabel      = 60
	maxFact       = 140
	maxReplyWords = 80
	charsPerWord  = 16
	maxSprites    = 4
	foreignShare  = 0.2
)

var talkMoods = []string{"neutral", "warm", "cold", "afraid", "angry", "sad"}

// SpriteCue is a generated sprite entry. Slot is an integer 0 to 9 or an id string.
type SpriteCue struct {
	Sheet string `json:"sheet"`
	Clip  string `json:"clip,omitempty"`
	Slot  any    `json:"slot,omitempty"`
}

// Option is an offered choice of a window; Bundle is a bundle of the window.
type Option struct {
	Label  string `json:"label"`
	Bundle string `json:"bundle,omitempty"`
}

// WindowAnswer is the cleaned answer for ai/window. ID is filled by the handler.
type WindowAnswer struct {
	ID         string      `json:"id,omitempty"`
	Paragraphs []string    `json:"paragraphs"`
	Image      string      `json:"image,omitempty"`
	Sprites    []SpriteCue `json:"sprites,omitempty"`
	Grade      string      `json:"grade,omitempty"`
	Options    []Option    `json:"options,omitempty"`
	Fact       string      `json:"fact,omitempty"`
}

// TalkAnswer is the cleaned answer for ai/talk. ID is filled by the handler.
type TalkAnswer struct {
	ID     string `json:"id,omitempty"`
	Reply  string `json:"reply"`
	Mood   string `json:"mood,omitempty"`
	Topic  string `json:"topic,omitempty"`
	Bundle string `json:"bundle,omitempty"`
	End    bool   `json:"end,omitempty"`
}

var (
	answerIDRe = regexp.MustCompile(`^[a-z][a-z0-9_]{0,39}$`)
	isHan      = []*unicode.RangeTable{unicode.Han}
	isJapanese = []*unicode.RangeTable{unicode.Han, unicode.Hiragana, unicode.Katakana}
	isCJK      = []*unicode.RangeTable{unicode.Han, unicode.Hiragana, unicode.Katakana, unicode.Hangul}
)

type problems []string

func (p *problems) add(format string, args ...any) { *p = append(*p, fmt.Sprintf(format, args...)) }

func (p problems) err() error {
	if len(p) == 0 {
		return nil
	}
	return fmt.Errorf("%w: %s", ErrInvalidAnswer, strings.Join(p, "; "))
}

func decodeObject(raw []byte) (map[string]any, error) {
	var obj map[string]any
	if err := json.Unmarshal(raw, &obj); err != nil || obj == nil {
		return nil, fmt.Errorf("%w: not a JSON object", ErrInvalidAnswer)
	}
	return obj, nil
}

// given: a value that is neither absent nor null.
func given(obj map[string]any, key string) (any, bool) {
	v, ok := obj[key]
	return v, ok && v != nil
}

// optText reads an optional string; null and an empty string count as absent. ok is false for a non-string.
func optText(obj map[string]any, key string) (text string, present, ok bool) {
	v, has := given(obj, key)
	if !has {
		return "", false, true
	}
	str, isStr := v.(string)
	if !isStr {
		return "", true, false
	}
	str = strings.TrimFunc(str, isJSSpace)
	return str, str != "", true
}

func hygiene(text, at string, p *problems) {
	if strings.IndexFunc(text, isLineBreak) >= 0 {
		p.add("%s: line break", at)
	} else if strings.IndexFunc(text, isControl) >= 0 {
		p.add("%s: control character", at)
	}
	if hasMarker(text) {
		p.add("%s: marker character", at)
	}
}

// WordCount counts words as SG.text.wordCount does: a token with a CJK letter counts half its characters, rounded up.
func WordCount(text string) int {
	n := 0
	for _, tok := range strings.FieldsFunc(text, isJSSpace) {
		if strings.IndexFunc(tok, func(r rune) bool { return unicode.In(r, isCJK...) }) >= 0 {
			n += (utf8.RuneCountInString(tok) + 1) / 2
		} else {
			n++
		}
	}
	return n
}

func scriptOK(text, locale string) bool {
	lang := strings.ToLower(locale)
	if i := strings.IndexAny(lang, "-_"); i >= 0 {
		lang = lang[:i]
	}
	var letters []rune
	for _, r := range text {
		if unicode.IsLetter(r) {
			letters = append(letters, r)
		}
	}
	if len(letters) == 0 {
		return false
	}
	scripts := map[string][]*unicode.RangeTable{
		"ja": isJapanese, "zh": isHan, "el": {unicode.Greek}, "hi": {unicode.Devanagari},
	}
	if tables, ok := scripts[lang]; ok {
		inside := 0
		for _, r := range letters {
			if unicode.In(r, tables...) {
				inside++
			}
		}
		return float64(inside) >= float64(len(letters))/2
	}
	latin := 0
	for _, r := range letters {
		if unicode.Is(unicode.Latin, r) {
			latin++
		}
	}
	if latin == 0 {
		return false
	}
	return float64(len(letters)-latin) <= float64(len(letters))*foreignShare
}

func checkParagraphs(w Window, v any, p *problems, out *WindowAnswer, texts *[][2]string) {
	list, ok := v.([]any)
	if !ok || len(list) == 0 {
		p.add("paragraphs: missing or empty")
		return
	}
	if len(list) > maxParagraphs {
		p.add("paragraphs: more than %d", maxParagraphs)
	}
	words, chars := 0, 0
	for i, item := range list {
		at := fmt.Sprintf("paragraphs[%d]", i)
		str, isStr := item.(string)
		if !isStr {
			p.add("%s: not a string", at)
			continue
		}
		str = strings.TrimFunc(str, isJSSpace)
		if str == "" {
			p.add("%s: empty", at)
			continue
		}
		hygiene(str, at, p)
		words += WordCount(str)
		chars += utf8.RuneCountInString(str)
		out.Paragraphs = append(out.Paragraphs, str)
		*texts = append(*texts, [2]string{at, str})
	}
	if words > w.MaxWords {
		p.add("paragraphs: %d words, limit %d", words, w.MaxWords)
	}
	if chars > w.MaxWords*charsPerWord {
		p.add("paragraphs: %d characters, limit %d", chars, w.MaxWords*charsPerWord)
	}
}

func checkSprites(w Window, v any, p *problems, out *WindowAnswer) {
	list, ok := v.([]any)
	if !ok {
		p.add("sprites: not a list")
		return
	}
	if len(list) > maxSprites {
		p.add("sprites: more than %d", maxSprites)
		list = list[:maxSprites]
	}
	for i, item := range list {
		obj, isObj := item.(map[string]any)
		sheet, _, okSheet := optText(obj, "sheet")
		if !isObj || !okSheet || !contains(w.Sprites, sheet) {
			p.add("sprites[%d]: sheet not allowed", i)
			continue
		}
		cue := SpriteCue{Sheet: sheet}
		clip, hasClip, okClip := optText(obj, "clip")
		if !okClip || (hasClip && !answerIDRe.MatchString(clip)) {
			p.add("sprites[%d]: clip is not an id", i)
			continue
		}
		cue.Clip = clip
		if slot, has := given(obj, "slot"); has {
			switch x := slot.(type) {
			case float64:
				if x != math.Trunc(x) || x < 0 || x > 9 {
					p.add("sprites[%d]: slot not allowed", i)
					continue
				}
				cue.Slot = int(x)
			case string:
				x = strings.TrimFunc(x, isJSSpace)
				if !answerIDRe.MatchString(x) {
					p.add("sprites[%d]: slot not allowed", i)
					continue
				}
				cue.Slot = x
			default:
				p.add("sprites[%d]: slot not allowed", i)
				continue
			}
		}
		out.Sprites = append(out.Sprites, cue)
	}
}

func checkOptions(w Window, v any, p *problems, out *WindowAnswer, texts *[][2]string) {
	list, ok := v.([]any)
	if !ok {
		p.add("options: not a list")
		return
	}
	if len(list) > maxOptions {
		p.add("options: more than %d", maxOptions)
	}
	for i, item := range list {
		at := fmt.Sprintf("options[%d]", i)
		obj, isObj := item.(map[string]any)
		label, hasLabel, okLabel := optText(obj, "label")
		if !isObj || !okLabel || !hasLabel {
			p.add("%s: empty label", at)
			continue
		}
		if utf8.RuneCountInString(label) > maxLabel {
			p.add("%s: label longer than %d", at, maxLabel)
			continue
		}
		o := Option{Label: label}
		bundle, hasBundle, okBundle := optText(obj, "bundle")
		if !okBundle || (hasBundle && !contains(w.Bundles, bundle)) {
			p.add("%s: bundle not allowed", at)
			continue
		}
		o.Bundle = bundle
		hygiene(label, at, p)
		out.Options = append(out.Options, o)
		*texts = append(*texts, [2]string{at, label})
	}
}

// CheckWindow validates a model answer for a window against the story and returns the cleaned value.
func CheckWindow(s *Story, t *Table, window, locale string, raw []byte) (*WindowAnswer, error) {
	w, ok := s.Windows[window]
	if !ok {
		return nil, ErrUnknownRef
	}
	obj, err := decodeObject(raw)
	if err != nil {
		return nil, err
	}
	var p problems
	var texts [][2]string
	out := &WindowAnswer{}
	paragraphs := obj["paragraphs"]
	checkParagraphs(w, paragraphs, &p, out, &texts)
	if image, has, ok := optText(obj, "image"); !ok || (has && !contains(w.Images, image)) {
		p.add("image: not allowed")
	} else {
		out.Image = image
	}
	if v, has := given(obj, "sprites"); has {
		checkSprites(w, v, &p, out)
	}
	if grade, has, ok := optText(obj, "grade"); !ok || (has && !contains(s.Grades, grade)) {
		p.add("grade: unknown")
	} else {
		out.Grade = grade
	}
	if v, has := given(obj, "options"); has {
		checkOptions(w, v, &p, out, &texts)
	}
	if v, has := given(obj, "fact"); has {
		fact, isStr := v.(string)
		fact = strings.TrimFunc(fact, isJSSpace)
		switch {
		case !isStr:
			p.add("fact: not a string")
		case utf8.RuneCountInString(fact) > maxFact:
			p.add("fact: longer than %d", maxFact)
		case fact != "":
			hygiene(fact, "fact", &p)
			out.Fact = fact
			texts = append(texts, [2]string{"fact", fact})
		}
	}
	for _, tx := range texts {
		if !scriptOK(tx[1], locale) {
			p.add("script: %s does not fit the locale", tx[0])
		}
	}
	if err := p.err(); err != nil {
		return nil, err
	}
	return out, nil
}

// CheckTalk validates a model answer for a talk reply.
func CheckTalk(s *Story, person, locale string, raw []byte) (*TalkAnswer, error) {
	persona, ok := s.personaFor(person)
	if !ok {
		return nil, ErrUnknownRef
	}
	obj, err := decodeObject(raw)
	if err != nil {
		return nil, err
	}
	var p problems
	out := &TalkAnswer{}
	reply, has, okReply := optText(obj, "reply")
	if !okReply || !has {
		p.add("reply: missing or empty")
	} else {
		hygiene(reply, "reply", &p)
		if n := WordCount(reply); n > maxReplyWords {
			p.add("reply: %d words, limit %d", n, maxReplyWords)
		}
		if n := utf8.RuneCountInString(reply); n > maxReplyWords*charsPerWord {
			p.add("reply: %d characters, limit %d", n, maxReplyWords*charsPerWord)
		}
		if !scriptOK(reply, locale) {
			p.add("script: reply does not fit the locale")
		}
		out.Reply = reply
	}
	if mood, has, ok := optText(obj, "mood"); !ok || (has && !contains(talkMoods, mood)) {
		p.add("mood: unknown")
	} else {
		out.Mood = mood
	}
	if topic, has, ok := optText(obj, "topic"); !ok || (has && !contains(persona.Topics, topic)) {
		p.add("topic: not allowed")
	} else {
		out.Topic = topic
	}
	if bundle, has, ok := optText(obj, "bundle"); !ok || (has && !contains(persona.TalkBundles, bundle)) {
		p.add("bundle: not allowed")
	} else {
		out.Bundle = bundle
	}
	if v, has := given(obj, "end"); has {
		out.End = v == true
	}
	if err := p.err(); err != nil {
		return nil, err
	}
	return out, nil
}

// CheckIntent accepts {"choice": k} with 0 <= k <= n and nothing else.
func CheckIntent(raw []byte, n int) (int, error) {
	var in struct {
		Choice *float64 `json:"choice"`
	}
	if err := json.Unmarshal(raw, &in); err != nil || in.Choice == nil {
		return 0, fmt.Errorf("%w: no choice", ErrInvalidAnswer)
	}
	k := *in.Choice
	if k != math.Trunc(k) || k < 0 || k > float64(n) {
		return 0, fmt.Errorf("%w: choice out of range", ErrInvalidAnswer)
	}
	return int(k), nil
}
