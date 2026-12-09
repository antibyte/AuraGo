package aurasaga

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"regexp"
	"sort"
	"sync"
)

const (
	storyMaxPackBytes  = 512 << 10
	storyMaxTableBytes = 512 << 10
	loaderMaxStories   = 16
	loaderMaxTables    = 8
)

// ErrUnknownStory is returned when a story id has no pack folder or the folder does not hold that story.
var ErrUnknownStory = errors.New("aurasaga: unknown story")

var (
	storyIDRe = regexp.MustCompile(`^[a-z][a-z0-9_]{0,39}$`)
	locales   = []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
)

// ValidLocale reports whether locale is one of the 16 UI locales.
func ValidLocale(locale string) bool {
	for _, l := range locales {
		if l == locale {
			return true
		}
	}
	return false
}

// Chapter is a chapter of a story with its phase ids in order.
type Chapter struct {
	ID     string
	Phases []string
}

// Person is an entry of people.json.
type Person struct {
	ID       string
	AI       string // persona reference, empty when the person cannot speak freely
	Dialogue string
}

// Window is what prompts and validation need of an entry of windows.json.
type Window struct {
	ID        string
	Trigger   string   // enter, phase, ...
	At        []string // place ids
	WhenPhase string   // set when `when` is the plain form {"phase": id}
	Instances int
	Cast      []string
	Images    []string
	Sprites   []string
	Bundles   []string // sorted ids
	MaxWords  int
}

// Fact is a world or persona fact with the gate that unlocks it.
type Fact struct {
	Text       string
	UnlockedBy string
}

// Fragment is a persona line that depends on a carried item.
type Fragment struct{ Has, Lacks string }

// Persona is the AI persona of a person.
type Persona struct {
	Persona     string
	Knows       []Fact
	TalkBundles []string // sorted ids
	Topics      []string
	Fragments   map[string]Fragment
}

// AIWindow is the purpose and brief the author wrote for a window.
type AIWindow struct{ Purpose, Brief string }

// AIPack is the content of ai.json.
type AIPack struct {
	Tone    string
	World   []string
	Persons map[string]Persona
	Windows map[string]AIWindow
	Secrets []Fact
}

// Story holds what prompts and validation need of a story pack. It is read-only after loading.
type Story struct {
	ID           string
	V            int
	SourceLocale string
	Meters       []string // sorted
	Items        []string
	Sets         map[string][]string
	Slots        map[string][]string // slot id -> pool
	Records      map[string][]string // entry -> variants
	Grades       []string            // sorted
	Chapters     []Chapter
	Places       []string // sorted
	Sprites      []string // sheets named by people.json, sorted
	Beats        []string // sorted
	Topics       map[string][]string
	People       map[string]Person
	Windows      map[string]Window
	AI           AIPack
}

// Name returns saga.<story>.<kind>.<id>.name from the table, or the id.
func (s *Story) Name(t *Table, kind, id string) string {
	if t != nil {
		if v, ok := t.Get("saga." + s.ID + "." + kind + "." + id + ".name"); ok && v != "" {
			return v
		}
	}
	return id
}

// Table is the story text of one request: the file of the request's locale and the file of the source locale.
type Table struct {
	primary  map[string]string
	fallback map[string]string
}

// Get looks a key up in the request locale and then in the source locale.
func (t *Table) Get(key string) (string, bool) {
	if t == nil {
		return "", false
	}
	if v, ok := t.primary[key]; ok {
		return v, true
	}
	v, ok := t.fallback[key]
	return v, ok
}

// Loader reads story packs and story text from a ui file system and caches them.
type Loader struct {
	ui      fs.FS
	mu      sync.Mutex
	stories map[string]*Story
	order   []string
	tables  map[string]*Table
	torder  []string
}

// NewLoader returns a loader that reads below the root of the ui folder.
func NewLoader(ui fs.FS) *Loader {
	return &Loader{ui: ui, stories: map[string]*Story{}, tables: map[string]*Table{}}
}

func readCapped(fsys fs.FS, name string, max int64) ([]byte, error) {
	f, err := fsys.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, max+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > max {
		return nil, fmt.Errorf("aurasaga: %s is larger than %d bytes", name, max)
	}
	return data, nil
}

// Story returns the story with the given id. A failure is never cached.
func (l *Loader) Story(id string) (*Story, error) {
	if !storyIDRe.MatchString(id) {
		return nil, ErrUnknownStory
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if s, ok := l.stories[id]; ok {
		return s, nil
	}
	s, err := l.loadStory(id)
	if err != nil {
		return nil, err
	}
	l.stories[id] = s
	l.order = append(l.order, id)
	if len(l.order) > loaderMaxStories {
		delete(l.stories, l.order[0])
		l.order = l.order[1:]
	}
	return s, nil
}

// Text returns the story text table for a locale.
func (l *Loader) Text(id, locale string) (*Table, error) {
	if !ValidLocale(locale) {
		return nil, fmt.Errorf("aurasaga: unknown locale")
	}
	s, err := l.Story(id)
	if err != nil {
		return nil, err
	}
	key := id + "/" + locale
	l.mu.Lock()
	defer l.mu.Unlock()
	if t, ok := l.tables[key]; ok {
		return t, nil
	}
	read := func(loc string) (map[string]string, error) {
		data, err := readCapped(l.ui, "3d/aura-saga/v1/"+id+"/text/"+loc+".json", storyMaxTableBytes)
		if err != nil {
			return nil, err
		}
		var raw map[string]any
		if err := json.Unmarshal(data, &raw); err != nil {
			return nil, fmt.Errorf("aurasaga: text table %s: %w", loc, err)
		}
		out := make(map[string]string, len(raw))
		for k, v := range raw {
			if str, ok := v.(string); ok {
				out[k] = str
			}
		}
		return out, nil
	}
	src, srcErr := read(s.SourceLocale)
	if srcErr != nil && !errors.Is(srcErr, fs.ErrNotExist) {
		return nil, srcErr
	}
	t := &Table{fallback: src}
	if locale == s.SourceLocale {
		t = &Table{primary: src}
		if srcErr != nil {
			return nil, srcErr
		}
	} else {
		own, err := read(locale)
		switch {
		case err == nil:
			t.primary = own
		case errors.Is(err, fs.ErrNotExist):
			if srcErr != nil {
				return nil, err
			}
		default:
			return nil, err
		}
	}
	l.tables[key] = t
	l.torder = append(l.torder, key)
	if len(l.torder) > loaderMaxTables {
		delete(l.tables, l.torder[0])
		l.torder = l.torder[1:]
	}
	return t, nil
}

func (l *Loader) loadStory(id string) (*Story, error) {
	base := "3d/aura-saga/v1/" + id + "/"
	// load decodes an optional pack file; a missing file leaves dst empty.
	load := func(name string, dst any, required bool) error {
		data, err := readCapped(l.ui, base+name+".json", storyMaxPackBytes)
		if err != nil {
			if errors.Is(err, fs.ErrNotExist) {
				if required {
					return ErrUnknownStory
				}
				return nil
			}
			return fmt.Errorf("aurasaga: %s.json: %w", name, err)
		}
		if err := json.Unmarshal(data, dst); err != nil {
			return fmt.Errorf("aurasaga: %s.json: %w", name, err)
		}
		return nil
	}
	var sf struct {
		V            int                        `json:"v"`
		ID           string                     `json:"id"`
		SourceLocale string                     `json:"sourceLocale"`
		Meters       map[string]json.RawMessage `json:"meters"`
		Sets         map[string][]string        `json:"sets"`
		Slots        map[string]struct {
			Pool []string `json:"pool"`
		} `json:"slots"`
		Items    []string            `json:"items"`
		Records  map[string][]string `json:"records"`
		Chapters []struct {
			ID     string   `json:"id"`
			Phases []string `json:"phases"`
		} `json:"chapters"`
		Grades map[string]json.RawMessage `json:"grades"`
	}
	if err := load("story", &sf, true); err != nil {
		return nil, err
	}
	if sf.ID != id {
		return nil, ErrUnknownStory
	}
	var places map[string]json.RawMessage
	var people map[string]struct {
		Dialogue string `json:"dialogue"`
		AI       string `json:"ai"`
		Sheet    string `json:"sheet"`
	}
	var windows map[string]struct {
		Trigger   string                     `json:"trigger"`
		At        []string                   `json:"at"`
		When      json.RawMessage            `json:"when"`
		Instances *int                       `json:"instances"`
		Cast      []string                   `json:"cast"`
		Images    []string                   `json:"images"`
		Sprites   []string                   `json:"sprites"`
		Bundles   map[string]json.RawMessage `json:"bundles"`
		MaxWords  *int                       `json:"maxWords"`
	}
	var dialogue map[string]struct {
		Topics []struct {
			ID string `json:"id"`
		} `json:"topics"`
	}
	var beats map[string]json.RawMessage
	var ai struct {
		Tone    string   `json:"tone"`
		World   []string `json:"world"`
		Persons map[string]struct {
			Persona     string                     `json:"persona"`
			Knows       []aiFact                   `json:"knows"`
			TalkBundles map[string]json.RawMessage `json:"talkBundles"`
			Topics      []string                   `json:"topics"`
			Fragments   map[string]Fragment        `json:"fragments"`
		} `json:"persons"`
		Windows map[string]AIWindow `json:"windows"`
		Secrets []aiFact            `json:"secrets"`
	}
	for _, step := range []struct {
		name string
		dst  any
	}{{"places", &places}, {"people", &people}, {"windows", &windows}, {"dialogue", &dialogue}, {"beats", &beats}, {"ai", &ai}} {
		if err := load(step.name, step.dst, false); err != nil {
			return nil, err
		}
	}
	s := &Story{
		ID: id, V: sf.V, SourceLocale: sf.SourceLocale, Items: sf.Items,
		Sets: sf.Sets, Records: sf.Records, Slots: map[string][]string{},
		Meters: sortedKeys(sf.Meters), Grades: sortedKeys(sf.Grades), Places: sortedKeys(places), Beats: sortedKeys(beats),
		Topics: map[string][]string{}, People: map[string]Person{}, Windows: map[string]Window{},
	}
	if !ValidLocale(s.SourceLocale) {
		return nil, fmt.Errorf("aurasaga: story %s has no valid source locale", id)
	}
	for k, v := range sf.Slots {
		s.Slots[k] = v.Pool
	}
	for _, c := range sf.Chapters {
		s.Chapters = append(s.Chapters, Chapter{ID: c.ID, Phases: c.Phases})
	}
	sheets := map[string]bool{}
	for pid, p := range people {
		s.People[pid] = Person{ID: pid, AI: p.AI, Dialogue: p.Dialogue}
		if p.Sheet != "" {
			sheets[p.Sheet] = true
		}
	}
	s.Sprites = sortedKeys(sheets)
	for tree, d := range dialogue {
		for _, tp := range d.Topics {
			s.Topics[tree] = append(s.Topics[tree], tp.ID)
		}
	}
	for wid, w := range windows {
		out := Window{
			ID: wid, Trigger: w.Trigger, At: w.At, Instances: 1, Cast: w.Cast, Images: w.Images, Sprites: w.Sprites,
			Bundles: sortedKeys(w.Bundles), MaxWords: 140,
		}
		if out.Trigger == "" {
			out.Trigger = "enter"
		}
		if w.Instances != nil {
			out.Instances = *w.Instances
		}
		if w.MaxWords != nil {
			out.MaxWords = *w.MaxWords
		}
		var when map[string]json.RawMessage
		if len(w.When) > 0 && json.Unmarshal(w.When, &when) == nil && len(when) == 1 {
			var ph string
			if raw, ok := when["phase"]; ok && json.Unmarshal(raw, &ph) == nil {
				out.WhenPhase = ph
			}
		}
		s.Windows[wid] = out
	}
	s.AI = AIPack{Tone: ai.Tone, World: ai.World, Windows: ai.Windows, Persons: map[string]Persona{}}
	for _, f := range ai.Secrets {
		s.AI.Secrets = append(s.AI.Secrets, Fact{Text: f.Fact, UnlockedBy: f.UnlockedBy})
	}
	for pid, p := range ai.Persons {
		per := Persona{Persona: p.Persona, TalkBundles: sortedKeys(p.TalkBundles), Topics: p.Topics, Fragments: p.Fragments}
		for _, f := range p.Knows {
			per.Knows = append(per.Knows, Fact{Text: f.Fact, UnlockedBy: f.UnlockedBy})
		}
		s.AI.Persons[pid] = per
	}
	return s, nil
}

type aiFact struct {
	Fact       string `json:"fact"`
	UnlockedBy string `json:"unlockedBy"`
}

func sortedKeys[V any](m map[string]V) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}
