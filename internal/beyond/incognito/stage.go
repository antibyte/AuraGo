// Package incognito resolves simultaneous actions in the three-raccoon disguise.
package incognito

import (
	"fmt"
	"slices"
	"strings"
)

const Rounds = 15

// A beat needs cooperation from at least two seats. Only the corresponding cue
// reaches each seat. The human can see the public gestures but not the cues.
type Beat struct {
	Name string
	Need [3]string
}
type Mission struct {
	ID, Host string
	Beats    []Beat
	Surprise string
}

func beat(name, head, paws, feet string) Beat {
	return Beat{name, [3]string{head, paws, feet}}
}

var Missions = []Mission{
	{"restaurant", "maître d’", []Beat{
		beat("reservation", "greet", "wave", "walk"), beat("order", "answer", "point", "sit"),
		beat("taste", "smile", "lift", "brace"), beat("bill", "thank", "give", "stand"), beat("exit", "nod", "wave", "walk"),
	}, "A silver platter of smoked trout rolls by. The floor is slippery."},
	{"kindergarten", "head teacher", []Beat{
		beat("interview", "greet", "wave", "stand"), beat("introduce", "answer", "give", "sit"),
		beat("demonstrate", "explain", "lift", "stand"), beat("tidy", "smile", "give", "brace"), beat("contract", "thank", "sign", "stand"),
	}, "A wind-up teddy starts drumming against the bottom of the coat."},
	{"apartment", "estate agent", []Beat{
		beat("tour", "greet", "wave", "walk"), beat("inspect", "nod", "point", "stand"),
		beat("references", "answer", "give", "brace"), beat("lease", "smile", "sign", "stand"), beat("keys", "thank", "lift", "walk"),
	}, "A very interested cat goes fishing under the hem."},
	{"driving", "examiner", []Beat{
		beat("seatbelt", "greet", "fasten", "sit"), beat("start", "nod", "steer", "drive"),
		beat("crossing", "answer", "steer", "brake"), beat("park", "explain", "steer", "drive"), beat("stop", "thank", "point", "brake"),
	}, "A family of ducks crosses at the worst possible time."},
	{"wedding", "groom", []Beat{
		beat("entrance", "greet", "wave", "walk"), beat("speech", "explain", "lift", "stand"),
		beat("toast", "smile", "lift", "brace"), beat("rings", "nod", "give", "stand"), beat("bow", "thank", "wave", "bow"),
	}, "The wedding bouquet lands inside your collar."},
}

func Find(id string) *Mission {
	for i := range Missions {
		if Missions[i].ID == id {
			return &Missions[i]
		}
	}
	return nil
}

var Moves = [3][]string{
	{"greet", "answer", "explain", "smile", "thank", "nod"},
	{"wave", "point", "give", "lift", "sign", "steer", "fasten", "hold"},
	{"walk", "sit", "brace", "stand", "drive", "brake", "bow"},
}
var Signals = []string{"none", "tap", "nudge", "whisper"}
var Roles = [3]string{"head", "paws", "feet"}

type Decision struct {
	Move   string `json:"move"`
	Signal string `json:"signal"`
	Text   string `json:"text"`
}

func (d Decision) Valid(seat int) bool {
	return seat >= 0 && seat < 3 && slices.Contains(Moves[seat], d.Move) && slices.Contains(Signals, d.Signal) &&
		(seat == 0 || d.Signal == "whisper" || d.Text == "") && (seat != 0 && d.Signal != "whisper" || strings.TrimSpace(d.Text) != "")
}

type Stage struct {
	Mission        string    `json:"mission"`
	Round          int       `json:"round"`
	Progress       int       `json:"progress"`
	Suspicion      int       `json:"suspicion"`
	Balance        int       `json:"balance"`
	Trust          int       `json:"trust"`
	Moves          [3]string `json:"moves"`
	Signals        [3]string `json:"signals"`
	Score          [3]int    `json:"score"`
	Mishap         int       `json:"mishap"`
	Narrow         int       `json:"narrow"`
	Best           int       `json:"best"`
	Surprise       bool      `json:"surprise"`
	Pose           string    `json:"pose"`
	Outcome        string    `json:"outcome"`
	seed           uint64
	worst, closest int
	memory         [3][]string
	heard          [3]string
	host           string
	lastBeat       string
}

func New(mission string, seed uint64) *Stage {
	return &Stage{Mission: mission, Balance: 90, Trust: 62, Pose: "idle", seed: seed, closest: 101}
}

// Hints describe observations, leaving the choice between progressing,
// balancing the stack and communicating to each individual performer.
var cues = map[string]string{
	"greet":   "You just met. They expect a polite introduction.",
	"answer":  "They are waiting for a direct reply to a question.",
	"explain": "The whole room expects a short demonstration or speech.",
	"smile":   "It is a photo opportunity. Look delighted.",
	"thank":   "You owe them an expression of gratitude.",
	"nod":     "They are looking for a silent confirmation.",
	"wave":    "A raised hand sways back and forth at you.",
	"point":   "Several options are on display. A finger hovers over one of them.",
	"give":    "An open palm is waiting for the object in your pocket.",
	"lift":    "You have to bring something up to face level.",
	"sign":    "A pen and a dotted line appear under your paw.",
	"steer":   "The wheel is slipping from your paws.",
	"fasten":  "A metal tongue dangles beside a red buckle.",
	"walk":    "The shoes ahead move away. The path is clear.",
	"sit":     "The edge of a chair touches your knees.",
	"brace":   "The weight overhead lurches forward. Keep both heels planted!",
	"stand":   "All the other legs are straight and perfectly still.",
	"drive":   "The road is clear. The pedals are within reach.",
	"brake":   "A shadow crosses the road. The car is still rolling.",
	"bow":     "The other performers bend forward to applause.",
}

// View is a private projection, never a serialised Stage. A signal arrives one
// round later. Neither the host nor a different seat sees the private history.
func (s *Stage) View(seat int) string {
	m := Find(s.Mission)
	b := m.Beats[s.Progress]
	view := [3]string{
		fmt.Sprintf("You see the room and %s. Scene: %s. Suspicion %d/100. They said: %s", m.Host, b.Name, s.Suspicion, s.host),
		"You see objects and hands through a buttonhole.",
		"You only see the floor and shoes. Keep the stack upright.",
	}[seat]
	if s.hazard() {
		view += " " + [3]string{m.Surprise, "The fabric suddenly pulls sideways!", "Your footing suddenly slips!"}[seat]
	}
	return fmt.Sprintf("Mission %s. You control %s only. %s %s Balance %d. Trust %d. Last signals: %s. Your memory: %s.",
		m.ID, Roles[seat], view, cues[b.Need[seat]], s.Balance, s.Trust, s.heard[seat], strings.Join(s.memory[seat], " / "))
}
func (s *Stage) hazard() bool { return s.Round == 1+int(s.seed%3) || s.Round == 6+int((s.seed>>8)%4) }

func (s *Stage) Public(line string) string {
	return fmt.Sprintf("You are the %s. Your customer looks human. Their face, hand and foot actions: %s. They said: %s. Suspicion %d/100. Current task: %s. A visible mishap: %t.",
		Find(s.Mission).Host, strings.Join(s.Moves[:], ", "), line, s.Suspicion, s.lastBeat, s.Surprise)
}

func (s *Stage) React(mood, text string) {
	s.host = text
	if mood == "probe" {
		s.Suspicion = min(100, s.Suspicion+9)
	} else if mood == "trust" {
		s.Suspicion = max(0, s.Suspicion-5)
	}
	s.finish()
}

func (s *Stage) finish() {
	switch {
	case s.Suspicion >= 100 || s.Balance <= 0:
		s.Outcome = "exposed"
		s.Pose = "fall"
	case s.Progress == len(Find(s.Mission).Beats):
		s.Outcome = "won"
		s.Pose = "bow"
	case s.Round >= Rounds:
		s.Outcome = "late"
	}
}

// Resolve applies a whole round in one transition. A bad decision cannot
// partially update the other seats.
func (s *Stage) Resolve(d [3]Decision) bool {
	if s.Outcome != "" {
		return false
	}
	for i, a := range d {
		if !a.Valid(i) {
			return false
		}
	}
	m := Find(s.Mission)
	b := m.Beats[s.Progress]
	s.lastBeat = b.Name
	s.Surprise = s.hazard()
	s.Round++
	hits, noise, support := 0, 0, 0
	s.heard = [3]string{}
	for i, a := range d {
		s.Moves[i], s.Signals[i] = a.Move, a.Signal
		if a.Move == b.Need[i] {
			hits++
			s.Score[i]++
		}
		if a.Signal == "none" {
			continue
		}
		msg := Roles[i] + " " + a.Signal
		if a.Signal == "whisper" {
			msg += " " + a.Text
			noise += 11
		} else {
			support++
		}
		for j := range d {
			if j != i && (i == 1 || j == 1 || a.Signal == "whisper") {
				s.heard[j] += msg + "; "
			}
		}
	}
	loss := (3-hits)*12 - 5*support
	if s.Surprise {
		loss += 24
		noise += 14
	}
	if d[2].Move == "brace" || d[1].Move == "hold" {
		loss -= 15
	}
	if s.Trust < 35 {
		loss += 9
	}
	s.Balance = min(100, max(0, s.Balance+7-loss))
	s.Trust = min(100, max(0, s.Trust+(hits-2)*8+support*2))
	penalty := noise + (3-hits)*10
	if hits >= 2 {
		s.Progress++
		penalty -= 4
	}
	s.Suspicion = min(100, max(0, s.Suspicion+penalty))
	s.Pose = "idle"
	switch {
	case s.Surprise || s.Balance < 35 || hits < 2:
		s.Pose = "trip"
	case s.Suspicion >= 55:
		s.Pose = "panic"
	case d[2].Move == "walk" || d[2].Move == "drive":
		s.Pose = "step"
	}
	for i, a := range d {
		s.memory[i] = append(s.memory[i], a.Move+" "+a.Text+" ("+s.Pose+")")
		if len(s.memory[i]) > 3 {
			s.memory[i] = s.memory[i][1:]
		}
		if s.Score[i] > s.Score[s.Best] {
			s.Best = i
		}
	}
	if loss+penalty > s.worst || s.Mishap == 0 {
		s.worst = loss + penalty
		s.Mishap = s.Round
	}
	margin := min(s.Balance, 100-s.Suspicion)
	if margin > 0 && margin < s.closest {
		s.closest = margin
		s.Narrow = s.Round
	}
	s.finish()
	return true
}
