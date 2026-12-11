package robinson

import (
	"maps"
	"sort"
)

// A recipe is one thing the agent can make of what it finds on the island. The ingredients are
// object types with their count; they are used up, whatever the agent carried or what lay within
// reach. Fire is true when a burning campfire must stand within reach. Tool names the object the
// agent has to hold in its hand while it works.
type recipe struct {
	Name      string         `json:"name"`
	Needs     map[string]int `json:"needs"`
	Fire      bool           `json:"fire,omitempty"`
	Minutes   int            `json:"minutes"`
	Structure bool           `json:"structure,omitempty"`
	// Tool is held, never consumed.
	Tool string `json:"tool,omitempty"`
	// The snapshot includes nutrition from the same table used by eat.
	Hunger float64 `json:"hunger,omitempty"`
	Thirst float64 `json:"thirst,omitempty"`
}

// recipes is the table of everything the agent can make. The first recipe whose ingredients the
// given objects match wins, so a set that fits two recipes makes the earlier one.
var recipes = []recipe{
	{Name: TypeFishCooked, Needs: map[string]int{TypeFish: 1}, Fire: true, Minutes: CookMinutes},
	{Name: TypeCrabCooked, Needs: map[string]int{TypeCrab: 1}, Fire: true, Minutes: CookMinutes},
	{Name: TypeTorch, Needs: map[string]int{TypeStick: 1, TypePalmFrond: 1, TypeVine: 1}, Minutes: 10},
	{Name: TypePoultice, Needs: map[string]int{TypePalmFrond: 1, TypeVine: 1}, Minutes: 10},
	{Name: TypeBasket, Needs: map[string]int{TypeVine: 1, TypePalmFrond: 2}, Minutes: 15},
	{Name: StructureRainCatcher, Needs: map[string]int{TypePalmFrond: 3, TypeStick: 2}, Minutes: 20, Structure: true},
	{Name: TypeBandage, Needs: map[string]int{TypeCloth: 1}, Minutes: 10},
	// A plank is sawn from driftwood and a rope is twisted from vines: the hut of the wreck is
	// built from what the island gives as well.
	{Name: TypePlank, Needs: map[string]int{TypeDriftwood: 1}, Minutes: 15},
	{Name: TypeRope, Needs: map[string]int{TypeVine: 3}, Minutes: 15},
	{Name: StructureHut, Needs: map[string]int{TypePlank: 3, TypeNails: 2, TypeRope: 1}, Minutes: 30, Structure: true, Tool: TypeHammer},
	{Name: StructureWoodPile, Needs: map[string]int{TypeStick: 3}, Minutes: 10, Structure: true},
	{Name: StructureCairn, Needs: map[string]int{TypeStone: 3}, Minutes: 10, Structure: true},
	{Name: StructureFishTrap, Needs: map[string]int{TypeStick: 2, TypeVine: 1, TypePalmFrond: 1}, Minutes: 20, Structure: true},
	{Name: StructureGarden, Needs: map[string]int{TypeRoot: 1, TypeStick: 2, TypePalmFrond: 1}, Minutes: 25, Structure: true},
	{Name: StructureStill, Needs: map[string]int{TypeShell: 1, TypeStick: 2, TypeCloth: 1}, Minutes: 25, Structure: true},
	{Name: StructureHammock, Needs: map[string]int{TypeRope: 1, TypePalmFrond: 2, TypeStick: 2}, Minutes: 20, Structure: true},
	{Name: TypeRation, Needs: map[string]int{TypeBerries: 1, TypeCoconutOpen: 1, TypePalmFrond: 1}, Minutes: 15},
	{Name: TypeStew, Needs: map[string]int{TypeFish: 1, TypeRoot: 1, TypeCoconutOpen: 1}, Minutes: 15, Fire: true},
}

// Snapshots own their ingredient maps even when retained across steps.
func recipeList() []recipe {
	out := make([]recipe, len(recipes))
	for i, r := range recipes {
		out[i] = r
		out[i].Needs = maps.Clone(r.Needs)
		food := ObjectTypes[r.Name]
		out[i].Hunger, out[i].Thirst = food.Hunger, food.Thirst
	}
	return out
}

// Workshop describes only usable items the agent has discovered. Ready contains
// the exact object_ids to pass to craft, in stable type and world order.
type Workshop struct {
	Stock   map[string]int    `json:"stock"`
	Ready   map[string][]int  `json:"ready"`
	Blocked map[string]string `json:"blocked"`
}

func (w *World) workshop() Workshop {
	shop := Workshop{Stock: map[string]int{}, Ready: map[string][]int{}, Blocked: map[string]string{}}
	items := map[string][]int{}
	for _, o := range w.Objects {
		if o.Removed || o.Spoiled || (!o.Carried && (!w.known[o.ID] || !w.inReach(o.X, o.Y))) {
			continue
		}
		if w.hasOnTop(o.ID) || liveCrab(o) {
			continue
		}
		shop.Stock[o.Type]++
		items[o.Type] = append(items[o.Type], o.ID)
	}
	for _, r := range recipes {
		if reason := w.craftRequirement(r); reason != "" {
			shop.Blocked[r.Name] = reason
			continue
		}
		var ids []int
		for _, typ := range sortedTypes(r.Needs) {
			if shop.Stock[typ] < r.Needs[typ] {
				ids = nil
				break
			}
			ids = append(ids, items[typ][:r.Needs[typ]]...)
		}
		if ids != nil {
			shop.Ready[r.Name] = ids
		}
	}
	return shop
}

func liveCrab(o *Object) bool {
	return o.Type == TypeCrab && !o.Stunned && !o.Carried
}

func (w *World) craftRequirement(r recipe) string {
	if r.Fire && !w.burningCampfireInReach() {
		return ErrNoFire
	}
	if r.Tool != "" && !w.holdsTool(r.Tool) {
		return ErrNoTool
	}
	p := w.agentPoint()
	t := w.At(p.X, p.Y)
	switch r.Name {
	case StructureFishTrap:
		coast := t == ShallowWater
		for _, n := range neighbours(p) {
			coast = coast || (t == Sand && w.At(n.X, n.Y) == ShallowWater)
		}
		if !coast {
			return ErrBadTerrain
		}
	case StructureGarden:
		if t != Grass && t != Jungle {
			return ErrBadTerrain
		}
	case StructureStill, StructureHammock, StructureWoodPile, StructureCairn:
		if t == ShallowWater || t == Spring {
			return ErrBadTerrain
		}
	default:
		return ""
	}
	for _, s := range w.Structures {
		if !s.Removed && s.X == p.X && s.Y == p.Y {
			return ErrBadTarget
		}
	}
	return ""
}

// recipeText renders one recipe for the prompt: "torch = stick + palm_frond + vine".
func recipeText(r recipe) string {
	parts := make([]string, 0, len(r.Needs))
	for _, typ := range sortedTypes(r.Needs) {
		for i := 0; i < r.Needs[typ]; i++ {
			parts = append(parts, typ)
		}
	}
	text := r.Name + " = " + joinPlus(parts)
	if r.Fire {
		text += " (at a burning campfire)"
	}
	if r.Tool != "" {
		text += " (with a " + r.Tool + " in your hand)"
	}
	return text
}

func joinPlus(parts []string) string {
	out := ""
	for i, p := range parts {
		if i > 0 {
			out += " + "
		}
		out += p
	}
	return out
}

func sortedTypes(needs map[string]int) []string {
	out := make([]string, 0, len(needs))
	for typ := range needs {
		out = append(out, typ)
	}
	sort.Strings(out)
	return out
}

// craft combines the given objects into one new thing. The agent names the objects; the server
// looks for the recipe they fit. A failed call changes nothing and costs no time.
func craft(w *World, call Call, cs *changes) Result {
	ids := call.Args.objectIDs()
	if len(ids) == 0 {
		return fail(ErrBadArgs)
	}
	if len(ids) > MaxCraftObjects {
		return fail(ErrBadArgs)
	}
	seen := map[int]bool{}
	chosen := make([]*Object, 0, len(ids))
	counts := map[string]int{}
	for _, id := range ids {
		if seen[id] {
			return fail(ErrSameObject)
		}
		seen[id] = true
		o, ok := w.ObjectByID(id)
		if !ok {
			return fail(ErrUnknownObject)
		}
		if !o.Carried && !w.inReach(o.X, o.Y) {
			return fail(ErrTooFar)
		}
		if w.hasOnTop(o.ID) {
			return fail(ErrStacked)
		}
		chosen = append(chosen, o)
		counts[o.Type]++
	}
	// A living crab cannot be cooked; the agent must stun it first.
	for _, o := range chosen {
		if o.Spoiled {
			return fail(ErrNoRecipe)
		}
		if liveCrab(o) {
			return fail(ErrCrabAlive)
		}
	}
	var found *recipe
	for i := range recipes {
		r := &recipes[i]
		if sameNeeds(r.Needs, counts) {
			found = r
			break
		}
	}
	if found == nil {
		return fail(ErrNoRecipe)
	}
	if reason := w.craftRequirement(*found); reason != "" {
		return fail(reason)
	}
	for _, o := range chosen {
		w.removeObject(o)
		cs.remove(o)
	}
	p := w.agentPoint()
	if found.Structure {
		s := w.addStructure(found.Name, p.X, p.Y)
		cs.touchStructure(s)
		w.advance(found.Minutes, false)
		// The first harvest cycle starts when construction finishes.
		s.Progress = 0
		facts := []Fact{at(Fact{Kind: FactCrafted, Object: s.ID, Type: found.Name}, p)}
		fx := []Effect{{Kind: FXCraft, Object: s.ID, Type: found.Name, To: &p}}
		return okResult(found.Minutes, facts, fx)
	}
	o := w.addObject(found.Name, p.X, p.Y)
	if found.Name == TypeRation {
		// Wrapping raw berries preserves their hidden poison. Roasting removes it.
		for _, ingredient := range chosen {
			if ingredient.Type == TypeBerries {
				o.Poison = ingredient.Poison
			}
		}
	}
	w.known[o.ID] = true
	// What the agent just made is in its hand, so far as the hand has room for it.
	if len(w.hand()) < w.carryLimit() {
		o.Carried = true
	}
	cs.touch(o)
	w.advance(found.Minutes, false)
	facts := []Fact{{Kind: FactCrafted, Object: o.ID, Type: found.Name}}
	fx := []Effect{{Kind: FXCraft, Object: o.ID, Type: found.Name, To: &p}}
	return okResult(found.Minutes, facts, fx)
}

// sameNeeds reports whether the given types and counts are exactly what a recipe asks for.
func sameNeeds(needs, counts map[string]int) bool {
	if len(needs) != len(counts) {
		return false
	}
	for typ, n := range needs {
		if counts[typ] != n {
			return false
		}
	}
	return true
}

// burningCampfireInReach reports whether a campfire that burns stands on the agent's tile or next to it.
func (w *World) burningCampfireInReach() bool {
	for _, s := range w.Structures {
		if s.Removed || !s.Burning || s.Kind != StructureCampfire {
			continue
		}
		if w.inReach(s.X, s.Y) {
			return true
		}
	}
	return false
}

// holdsTool reports whether the agent carries the given tool in its hand.
func (w *World) holdsTool(typ string) bool {
	for _, o := range w.hand() {
		if o.Type == typ {
			return true
		}
	}
	return false
}

// carryLimit is how many objects the agent can carry: two, or three with a basket in the hand.
func (w *World) carryLimit() int {
	for _, o := range w.hand() {
		if o.Type == TypeBasket {
			return MaxCarried + BasketBonus
		}
	}
	return MaxCarried
}

// torchInReach reports whether a lit torch is in the agent's hand or lies within reach; it
// lights the night and warms like a small fire.
func (w *World) torchInReach() bool {
	for _, o := range w.Objects {
		if o.Removed || o.Type != TypeTorch || !o.Lit {
			continue
		}
		if o.Carried || w.inReach(o.X, o.Y) {
			return true
		}
	}
	return false
}

// sight is how far the agent notices objects without looking around, accounting for daylight phase,
// weather, light sources (torch or campfire) and elevation vantage points.
func (w *World) sight() int {
	s := sightRadius
	phase := w.Clock.DayPhase()
	wx := w.Weather().Kind
	hasLight := w.torchInReach() || w.burningCampfireInReach()
	switch phase {
	case PhaseNight:
		if !hasLight {
			s -= 2
		}
	case PhaseDawn, PhaseDusk:
		if !hasLight {
			s -= 1
		}
	}
	switch wx {
	case WeatherFog, WeatherStorm:
		s -= 2
	case WeatherRain:
		s -= 1
	}
	if hasLight {
		s += TorchSight
	}
	t := w.At(w.Agent.X, w.Agent.Y)
	if (t == Mountain || t == Rock) && phase != PhaseNight && wx != WeatherFog && wx != WeatherStorm {
		s += 2
	}
	if s < 2 {
		s = 2
	}
	return s
}

// maxLookRadius returns the furthest the agent can intentionally peer with look under current
// visibility conditions.
func (w *World) maxLookRadius() int {
	wx := w.Weather().Kind
	phase := w.Clock.DayPhase()
	hasLight := w.torchInReach() || w.burningCampfireInReach()
	if wx == WeatherFog || (phase == PhaseNight && !hasLight) {
		return sightRadius
	}
	if wx == WeatherStorm {
		return sightRadius + 2
	}
	t := w.At(w.Agent.X, w.Agent.Y)
	if t == Mountain && (wx == WeatherClear || wx == WeatherHeatwave) && phase != PhaseNight {
		return LookMaxRadius + 2
	}
	return LookMaxRadius
}

// applyPoultice puts a poultice on the agent's wounds: it ends poison and sickness and restores
// some health. The poultice is used up.
func applyPoultice(w *World, o *Object, cs *changes) Result {
	w.removeObject(o)
	cs.remove(o)
	v := &w.Agent.Vitals
	v.Health = clampVital(v.Health + PoulticeHealth)
	w.endStatus(StatusPoisoned)
	w.endStatus(StatusSick)
	w.advance(UseMinutes, false)
	facts := []Fact{{Kind: FactHealed, Object: o.ID, Type: TypePoultice, N: PoulticeHealth}}
	fx := []Effect{{Kind: FXUse, Object: o.ID, Type: TypePoultice}}
	return okResult(UseMinutes, facts, fx)
}
