// Package oracle models Hintertupfingen. Model decisions may influence the
// village only through the finite catalogue of coincidences below.
package oracle

import (
	"fmt"
	"slices"
	"strings"
)

const (
	Turns   = 16
	Wonders = 7
	History = 100
)

// Place indices correspond to the landmarks on the painted map.
var Places = []string{"church", "school", "mill", "farm", "bakery", "inn", "fire brigade", "town hall", "barn", "cottage", "market", "forge", "race track", "pond", "square"}
var Animals = []string{"hen", "goat", "pig", "goose", "cat", "cow", "dachshund", "fox"}
var Names = []string{"Otto", "Sepp", "Willi", "Resi", "Alois", "Hilde", "Franz", "Bruno", "Alma", "Kurt", "Theo", "Emil", "Fritz", "Rosa", "Lotte", "Max"}
var AnimalNames = []string{"Hilda", "Zita", "Rudi", "Frieda", "Minka", "Berta", "Waldi", "Fiete"}
var Trades = []string{"vain mayor", "generous baker", "stubborn farmer", "thrifty innkeeper", "curious priest", "strict teacher", "forgetful postman", "heroic firefighter", "kind doctor", "superstitious ranger", "sleepy miller", "practical carpenter", "dramatic fiddler", "romantic florist", "gossiping grandmother", "ambitious reporter"}
var jobs = [16]int{7, 4, 3, 5, 0, 1, 7, 6, 9, 13, 2, 11, 5, 10, 9, 14}
var homes = [16]int{9, 4, 8, 5, 0, 9, 1, 6, 9, 8, 2, 3, 9, 3, 9, 5}

type Tale struct {
	// Action is for prompts. UI strings are keyed by the index in Tales.
	Action              string
	Person, Place, Prop int
	Trigger             string
}

var Tales = []Tale{
	{"awards a gold medal to", 0, 12, 8, "race"},
	{"signs the inn over to", 3, 5, 9, "deed"},
	{"rescues a piece of cheese guarded by", 7, 13, 11, "alarm"},
	{"makes an honorary citizen of", 0, 7, 12, "deed"},
	{"follows the wedding procession led by", 4, 0, 14, "music"},
	{"throws the whole batch of bread into the pond for", 1, 13, 13, "rain"},
	{"appoints as substitute teacher", 5, 1, 9, "deed"},
	{"publishes a front page interview with", 15, 14, 9, "rumour"},
	{"raises a toast to", 3, 5, 10, "music"},
	{"hands the mail route to", 6, 7, 9, "letter"},
	{"crowns the harvest monarch", 2, 3, 8, "race"},
	{"orders bed rest for", 8, 9, 14, "alarm"},
	{"plays a serenade for", 12, 14, 14, "music"},
	{"sells the mill to", 10, 2, 9, "deed"},
	{"organises a search party for", 9, 8, 15, "fog"},
	{"awards the village flower prize to", 13, 10, 8, "race"},
	{"builds a throne for", 11, 11, 12, "wind"},
	{"starts a fan club for", 14, 5, 10, "rumour"},
	{"delivers an invitation addressed to", 6, 0, 9, "letter"},
	{"opens a monument to", 0, 14, 12, "wind"},
	{"mistakes the fire chief for", 7, 6, 14, "fog"},
	{"donates a bell to", 4, 0, 14, "alarm"},
	{"organises a midnight picnic for", 2, 8, 11, "rain"},
	{"opens an exhibition of portraits of", 15, 1, 12, "rumour"},
}
var Miracles = []string{"sign", "unlock", "jam", "hide", "swap", "drop", "lure", "scare", "rain", "wind", "fog", "letter", "knock", "dream", "bell", "music", "light", "rumour", "wait"}

// Village contains only serialisable, language-independent facts. Arrays and
// the copy in Dawn prevent changes to a day leaking into the last save.
type Village struct {
	Version    int     `json:"version"`
	Revision   int64   `json:"revision"`
	Seed       uint32  `json:"seed"`
	Day        int     `json:"day"`
	Reputation int     `json:"reputation"`
	Owners     [12]int `json:"owners"` // 0 public, animal index + 1 otherwise
	Damage     [12]int `json:"damage"`
	Friends    [16]int `json:"friends"`
	Chronicle  []Entry `json:"chronicle,omitempty"`
}
type Entry struct {
	Day     int  `json:"day"`
	Story   int  `json:"story"`
	Animal  int  `json:"animal"`
	Won     bool `json:"won"`
	Used    int  `json:"used"`
	Damage  int  `json:"damage"`
	Repairs int  `json:"repairs"`
}

func New(seed uint32) Village { return Village{Version: 1, Seed: seed, Reputation: 50} }
func (v Village) Valid() bool {
	if v.Version != 1 || v.Revision < 0 || v.Day < 0 || v.Day > 1e8 || v.Reputation < 0 || v.Reputation > 100 || len(v.Chronicle) != min(v.Day, History) {
		return false
	}
	for i, owner := range v.Owners {
		if owner < 0 || owner > len(Animals) || v.Damage[i] < 0 || v.Damage[i] > 3 {
			return false
		}
	}
	for _, f := range v.Friends {
		if f < -5 || f > 5 {
			return false
		}
	}
	for i, e := range v.Chronicle {
		if e.Story < 0 || e.Story >= len(Tales) || e.Animal < 0 || e.Animal >= len(Animals) || e.Day != v.Day-len(v.Chronicle)+i+1 || e.Used < 0 || e.Used > Wonders {
			return false
		}
	}
	return true
}

type Day struct {
	Actor                                       int     `json:"actor"`
	Destination                                 int     `json:"destination"`
	Prop                                        int     `json:"prop"`
	Village                                     Village `json:"village"`
	Goal                                        Entry   `json:"goal"`
	Turn                                        int     `json:"turn"`
	Left                                        int     `json:"left"`
	People                                      [16]int `json:"people"`
	Pets                                        [8]int  `json:"pets"`
	Hunger                                      [16]int `json:"hunger"`
	Effect                                      string  `json:"effect"`
	Place                                       int     `json:"place"`
	Weather                                     string  `json:"weather"`
	Occasion                                    string  `json:"occasion"`
	Pending                                     bool    `json:"pending"`
	Verdict                                     string  `json:"verdict"`
	actorUntil, petUntil, weatherUntil, expires int
	detour, closed                              int
}

func (v Village) Dawn() *Day {
	d := &Day{Village: v, Left: Wonders, Place: 14, detour: -1, closed: -1}
	d.Village.Chronicle = nil
	// 53 is coprime to 192, so a fresh world cycles through all pairings.
	for n := 0; n < len(Tales)*len(Animals); n++ {
		k := (int(v.Seed%192) + v.Day*53 + n) % 192
		if d.Select(k%len(Tales), k/len(Tales)) {
			break
		}
	}
	d.walk()
	return d
}

func (d *Day) Select(story, animal int) bool {
	if story < 0 || story >= len(Tales) || animal < 0 || animal >= len(Animals) {
		return false
	}
	t := Tales[story]
	// An owner cannot be granted their own business a second time.
	if (story == 1 || story == 13) && d.Village.Owners[t.Place] == animal+1 {
		return false
	}
	d.Goal = Entry{Day: d.Village.Day + 1, Story: story, Animal: animal}
	d.Actor, d.Destination, d.Prop = t.Person, t.Place, t.Prop
	return true
}

func (d *Day) walk() {
	tick := d.Turn
	v := &d.Village
	for i := range d.People {
		meal := (i + tick + int(v.Seed%5)) % 6
		place := jobs[i]
		switch {
		case tick == 0 || tick >= 15:
			place = homes[i]
		case meal == 0:
			place = 4
		case tick == 10 || tick == 11 && v.Friends[i] > 0:
			place = 5
		case (tick+i)%5 == 0:
			place = 10
		case (tick+i)%4 == 0:
			place = 14
		}
		if place == d.closed {
			place = 14
		}
		if place == 14 && d.detour >= 0 {
			place = d.detour
		}
		d.People[i] = place
		d.Hunger[i] = meal
	}
	for i := range d.Pets {
		d.Pets[i] = (tick/2 + 3*i + int(v.Seed%15)) % len(Places)
		for p, owner := range v.Owners {
			if owner == i+1 && tick%3 != 0 {
				d.Pets[i] = p
			}
		}
	}
}

func (d *Day) Options() []string {
	if d.Left == 0 || d.Goal.Won {
		return []string{"wait"}
	}
	return Miracles
}

func (d *Day) View() string {
	t := Tales[d.Goal.Story]
	layout := make([]string, len(Places))
	for i, name := range Places {
		layout[i] = fmt.Sprintf("%d %s", i, name)
	}
	return fmt.Sprintf("Today %s (%s) %s %s the %s at %s. Hour %d. Steps left %d. Wonders left %d. Reputation %d. Town layout (0-based): %v. Person at %d, animal at %d. Occasion: %s. Needed: %s. Invite them to the destination by manipulating the surroundings, prepare the occasion, and allow time for their choice. A knock attracts our person for four turns. Food (lure) attracts this animal for five. Choose place as its numeric index. Create race via a sign, deed via a drop, alarm via a bell. Other occasions use their own name. An objection may need another coincidence.",
		Names[t.Person], Trades[t.Person], t.Action, AnimalNames[d.Goal.Animal], Animals[d.Goal.Animal], Places[t.Place], 7+d.Turn, Turns-d.Turn, d.Left, d.Village.Reputation, strings.Join(layout, ", "), d.People[t.Person], d.Pets[d.Goal.Animal], d.Occasion, t.Trigger)
}

func (d *Day) Witness() string {
	t := Tales[d.Goal.Story]
	return fmt.Sprintf("You are %s, %s. At %s there is a %s and %s the %s. Neighbors suggest that you perform this eccentric civic duty: %s %s. Your relationship score is %d, public confidence is %d. Decide whether to do it, bargain or object and say one funny line.", Names[t.Person], Trades[t.Person], Places[t.Place], t.Trigger, AnimalNames[d.Goal.Animal], Animals[d.Goal.Animal], t.Action, AnimalNames[d.Goal.Animal], d.Village.Friends[t.Person], d.Village.Reputation)
}

// Step advances an hour. Only indirect causes change where the two protagonists
// walk. The oracle cannot select the outcome or speak on behalf of a resident.
func (d *Day) Step(effect string, place int) bool {
	if d.Pending || d.Turn >= Turns || !slices.Contains(d.Options(), effect) || place < 0 || place >= len(Places) {
		return false
	}
	d.Turn++
	d.Effect = effect
	d.Place = place
	if effect != "wait" {
		d.Left--
		d.Goal.Used++
	}
	t := Tales[d.Goal.Story]
	person, pet := t.Person, d.Goal.Animal
	lastPerson, lastPet := d.People[person], d.Pets[pet]
	if d.Turn > d.weatherUntil {
		d.Weather = ""
	}
	if d.Turn > d.expires {
		d.Occasion = ""
	}
	if d.Turn%4 == 0 {
		d.detour = -1
		d.closed = -1
	}
	d.walk()
	if d.Turn <= d.actorUntil {
		d.People[person] = lastPerson
	}
	if d.Turn <= d.petUntil {
		d.Pets[pet] = lastPet
	}
	summon := func() { d.People[person] = place; d.actorUntil = d.Turn + 4 }
	attract := func() { d.Pets[pet] = place; d.petUntil = d.Turn + 5 }
	occasion := func(name string) {
		if place == t.Place {
			d.Occasion = name
			d.expires = d.Turn + 4
		}
	}
	switch effect {
	case "sign":
		d.detour = place
		occasion("race")
	case "unlock":
		d.closed = -1
		attract()
	case "jam":
		d.closed = place
		d.damage(place)
	case "hide":
		d.Occasion = ""
		d.Pets[pet] = (place + 1) % 15
		d.petUntil = 0
	case "swap":
		d.People[person], d.Pets[pet] = lastPet, lastPerson
		d.actorUntil = d.Turn + 3
		d.petUntil = d.Turn + 3
	case "drop":
		occasion("deed")
	case "lure":
		attract()
	case "scare":
		d.Pets[pet] = (lastPet + 1) % 15
		d.petUntil = 0
	case "rain", "wind", "fog":
		d.Weather = effect
		d.weatherUntil = d.Turn + 3
		occasion(effect)
		if effect == "wind" {
			d.damage(place)
		}
	case "letter", "rumour":
		summon()
		occasion(effect)
	case "knock", "dream":
		summon()
	case "bell":
		summon()
		occasion("alarm")
	case "music":
		attract()
		occasion("music")
	case "light":
		d.Weather = ""
		summon()
	}
	if d.Turn == 14 {
		for i, n := range d.Village.Damage {
			if n > 0 {
				d.Village.Damage[i]--
				d.Goal.Repairs++
				break
			}
		}
	}
	d.Pending = !d.Goal.Won && d.Occasion == t.Trigger && d.People[person] == t.Place && d.Pets[pet] == t.Place && d.closed != t.Place
	return true
}

func (d *Day) damage(place int) {
	i := place % 12
	if d.Village.Damage[i] < 3 {
		d.Village.Damage[i]++
		d.Goal.Damage++
	}
}

func (d *Day) Decide(choice string) bool {
	if !d.Pending || !slices.Contains([]string{"approve", "object", "bargain"}, choice) {
		return false
	}
	d.Pending = false
	d.Verdict = choice
	t := Tales[d.Goal.Story]
	f := &d.Village.Friends[t.Person]
	d.Goal.Won = choice == "approve" || choice == "bargain" && (*f >= 0 || d.Village.Reputation >= 50)
	if d.Goal.Won {
		*f = min(5, *f+1)
		if d.Goal.Story == 1 || d.Goal.Story == 13 {
			d.Village.Owners[t.Place] = d.Goal.Animal + 1
		}
	} else {
		*f = max(-5, *f-1)
		d.Occasion = ""
	}
	return true
}

func (d *Day) Dusk(previous Village) (Village, bool) {
	if d.Pending || d.Turn != Turns || previous.Revision != d.Village.Revision || previous.Day+1 != d.Goal.Day {
		return previous, false
	}
	v := d.Village
	v.Day++
	change := -3 - d.Goal.Damage
	if d.Goal.Won {
		change += 10
	}
	v.Reputation = min(100, max(0, v.Reputation+change))
	v.Chronicle = append(slices.Clone(previous.Chronicle), d.Goal)
	if len(v.Chronicle) > History {
		v.Chronicle = v.Chronicle[1:]
	}
	return v, v.Valid()
}
