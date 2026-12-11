package robinson

import "sort"

// Tool names of the agent.
const (
	ToolLook       = "look"
	ToolWalkTo     = "walk_to"
	ToolPickUp     = "pick_up"
	ToolDrop       = "drop"
	ToolCarryTo    = "carry_to"
	ToolUse        = "use"
	ToolThrow      = "throw"
	ToolStack      = "stack"
	ToolDig        = "dig"
	ToolForage     = "forage"
	ToolLightFire  = "light_fire"
	ToolExtinguish = "extinguish"
	ToolCraft      = "craft"
	ToolEat        = "eat"
	ToolDrink      = "drink"
	ToolRest       = "rest"
	ToolWait       = "wait"
)

// Error codes of the dispatcher. They are language-neutral; the user interface translates them.
const (
	ErrUnknownTool    = "unknown_tool"
	ErrBadArgs        = "bad_args"
	ErrUnknownObject  = "unknown_object"
	ErrUnknownTarget  = "unknown_target"
	ErrUnreachable    = "unreachable"
	ErrTooFar         = "too_far"
	ErrHandFull       = "hand_full"
	ErrNotCarried     = "not_carried"
	ErrAlreadyCarried = "already_carried"
	ErrStacked        = "stacked"
	ErrStackFull      = "stack_full"
	ErrBadTarget      = "bad_target"
	ErrSameObject     = "same_object"
	ErrNoTarget       = "no_target"
	ErrNoRecipe       = "no_recipe"
	ErrNoMaterials    = "no_materials"
	ErrNoWater        = "no_water"
	ErrNotEdible      = "not_edible"
	ErrCrabAlive      = "crab_alive"
	ErrBadTerrain     = "bad_terrain"
	ErrAlreadyDug     = "already_dug"
	ErrAlreadyForaged = "already_foraged"
	ErrNotWoodPile    = "not_wood_pile"
	ErrNotBurning     = "not_burning"
	ErrNoFire         = "no_fire"
	ErrNotDrinkable   = "not_drinkable"
	ErrNoTool         = "no_tool"
)

// Kinds of facts: what happened, in numbers and identifiers.
const (
	FactSeen         = "seen"
	FactPlace        = "place"
	FactTerrain      = "terrain"
	FactWalked       = "walked"
	FactPickedUp     = "picked_up"
	FactDropped      = "dropped"
	FactCarried      = "carried"
	FactOpened       = "coconut_opened"
	FactStacked      = "stacked"
	FactBuilt        = "built"
	FactFireLit      = "fire_lit"
	FactExtinguished = "extinguished"
	FactCrafted      = "crafted"
	FactHealed       = "healed"
	FactThrown       = "thrown"
	FactCoconutFell  = "coconut_fell"
	FactCrabStunned  = "crab_stunned"
	FactLost         = "lost"
	FactDug          = "dug"
	FactForaged      = "foraged"
	FactReady        = "ready"
	FactFound        = "found"
	FactFueled       = "fueled"
	FactRepaired     = "repaired"
	FactReinforced   = "reinforced"
	FactWaterFilled  = "water_filled"
	FactRoasted      = "roasted"
	FactWater        = "water"
	FactNothing      = "nothing"
	FactAte          = "ate"
	FactDrank        = "drank"
	FactRested       = "rested"
	FactSheltered    = "sheltered"
	FactWaited       = "waited"
	FactDied         = "death"
)

// Kinds of animation hints.
const (
	FXLook       = "look"
	FXWalk       = "walk"
	FXPickUp     = "pick_up"
	FXDrop       = "drop"
	FXThrow      = "throw"
	FXStack      = "stack"
	FXUse        = "use"
	FXDig        = "dig"
	FXForage     = "forage"
	FXFire       = "fire"
	FXExtinguish = "extinguish"
	FXCraft      = "craft"
	FXEat        = "eat"
	FXDrink      = "drink"
	FXRest       = "rest"
	FXWait       = "wait"
	FXDeath      = "death"
)

// Minutes a tool takes when nothing else is said.
const (
	LookMinutes      = 2
	PickUpMinutes    = 1
	DropMinutes      = 1
	UseMinutes       = 5
	ThrowMinutes     = 2
	StackMinutes     = 3
	LightFireMinutes = 5
	CookMinutes      = 5
	EatMinutes       = 5
	DrinkMinutes     = 5
)

// Limits and fixed values of the tools.
const (
	ThrowRange            = 6
	RestMinMinutes        = 30
	RestMaxMinutes        = 480
	WaitMinMinutes        = 10
	WaitMaxMinutes        = 120
	LookMinRadius         = 1
	LookMaxRadius         = 12
	MaxLookFacts          = 40
	MaxErrorsInRow        = 3
	DigMinutes            = 20
	DigEnergyCost         = 8
	DigWaterThirst        = 30
	ForageMinutes         = 15
	ForageEnergyCost      = 5
	ForageCooldownMinutes = 12 * 60
	forageSeed            = 0x464F52414745
	SpringThirst          = 60
	ShelterFronds         = 3
	ShelterSticks         = 2
	StackSize             = 3
	MaxStackHeight        = 6
	// MaxCraftObjects is the most objects one "craft" call may name; the longest recipe needs six.
	MaxCraftObjects = 6
	// BasketBonus is how many more objects the agent carries with a basket in the hand.
	BasketBonus = 1
	// PoulticeHealth is the health a poultice restores; it also ends poison and sickness.
	PoulticeHealth = 25
	// TorchWarmth is what a torch adds to the felt temperature, like a small fire.
	TorchWarmth = 6
	// TorchSight is how much further the agent sees at night with a torch in the hand or within reach.
	TorchSight = 2
	// LighterID is the object id that stands for the lighter in a "use" call; the lighter and the
	// shovel are always with the agent and are not objects of the world.
	LighterID = 0
)

// Results of digging.
const (
	digRoot    = "root"
	digWater   = "water"
	digNothing = "nothing"
)

// Call is one tool call of the agent.
type Call struct {
	Tool string `json:"tool"`
	Args Args   `json:"args"`
}

// Args are the parameters of a tool call. Every field is optional in the JSON; the tool that needs
// a field checks it.
type Args struct {
	X         *int  `json:"x,omitempty"`
	Y         *int  `json:"y,omitempty"`
	ObjectID  *int  `json:"object_id,omitempty"`
	TargetID  *int  `json:"target_id,omitempty"`
	ObjectIDs []int `json:"object_ids,omitempty"`
	Radius    *int  `json:"radius,omitempty"`
	Minutes   *int  `json:"minutes,omitempty"`
}

func (a Args) point() (Point, bool) {
	if a.X == nil || a.Y == nil {
		return Point{}, false
	}
	return Point{X: *a.X, Y: *a.Y}, true
}

// objectIDs returns the objects a "craft" call names, in the order of the call.
func (a Args) objectIDs() []int { return a.ObjectIDs }

func (a Args) object() (int, bool) {
	if a.ObjectID == nil {
		return 0, false
	}
	return *a.ObjectID, true
}

func (a Args) target() (int, bool) {
	if a.TargetID == nil {
		return 0, false
	}
	return *a.TargetID, true
}

// ActionTypes returns the types of the things a call acts on: the object it takes, uses or throws and
// the thing it puts it on. They are read before the world changes them, so that a client can name the
// action of the agent in plain text. The target is a structure as often as an object: the fire is lit
// on a wood pile.
func (w *World) ActionTypes(args Args) (subject string, target string) {
	if args.ObjectID != nil {
		if o, ok := w.ObjectByID(*args.ObjectID); ok {
			subject = o.Type
		}
	}
	if args.TargetID != nil {
		if o, ok := w.ObjectByID(*args.TargetID); ok {
			target = o.Type
		} else if s, ok := w.StructureByID(*args.TargetID); ok {
			target = s.Kind
		}
	}
	return subject, target
}

func (a Args) minutes() (int, bool) {
	if a.Minutes == nil {
		return 0, false
	}
	return *a.Minutes, true
}

// Fact is one language-neutral piece of what a tool did: a kind plus identifiers and numbers.
type Fact struct {
	Kind   string `json:"kind"`
	Object int    `json:"object,omitempty"`
	Type   string `json:"type,omitempty"`
	Target int    `json:"target,omitempty"`
	X      *int   `json:"x,omitempty"`
	Y      *int   `json:"y,omitempty"`
	N      int    `json:"n,omitempty"`
}

func at(f Fact, p Point) Fact {
	x, y := p.X, p.Y
	f.X, f.Y = &x, &y
	return f
}

// Effect tells the user interface which animation belongs to an action.
type Effect struct {
	Kind   string  `json:"kind"`
	Object int     `json:"object,omitempty"`
	Type   string  `json:"type,omitempty"`
	Target int     `json:"target,omitempty"`
	From   *Point  `json:"from,omitempty"`
	To     *Point  `json:"to,omitempty"`
	Path   []Point `json:"path,omitempty"`
	N      int     `json:"n,omitempty"`
}

// WorldDelta is what an action changed: the agent with the vitals, the clock, the weather, the
// changed objects and structures and the identifiers of the objects that are gone. Fires always
// carries every burning tile, so that a client can replace its copy; Palms and RemovedStructures
// are only there when a palm burned or a structure burned down. Dug lists the tiles the agent dug
// in this step, so that a client can draw the holes.
type WorldDelta struct {
	Workshop          Workshop    `json:"workshop"`
	Agent             Agent       `json:"agent"`
	Clock             Clock       `json:"clock"`
	Weather           Weather     `json:"weather"`
	Phase             string      `json:"phase,omitempty"`
	Tide              string      `json:"tide,omitempty"`
	Objects           []Object    `json:"objects,omitempty"`
	Structures        []Structure `json:"structures,omitempty"`
	Removed           []int       `json:"removed,omitempty"`
	Fires             []Fire      `json:"fires"`
	Palms             []Point     `json:"palms,omitempty"`
	RemovedStructures []int       `json:"removed_structures,omitempty"`
	Dug               []Point     `json:"dug,omitempty"`
	WaterHoles        []Point     `json:"water_holes,omitempty"`
}

// Result is the outcome of one tool call.
type Result struct {
	OK      bool       `json:"ok"`
	Error   string     `json:"error,omitempty"`
	Minutes int        `json:"minutes"`
	Facts   []Fact     `json:"facts"`
	FX      []Effect   `json:"fx"`
	World   WorldDelta `json:"world"`
}

// Entry is one line of the agent's log.
type Entry struct {
	Step    int    `json:"step"`
	Tool    string `json:"tool"`
	Args    Args   `json:"args"`
	OK      bool   `json:"ok"`
	Error   string `json:"error,omitempty"`
	Minutes int    `json:"minutes"`
	Facts   []Fact `json:"facts,omitempty"`
}

// NewEntry turns a finished call into a log entry.
func NewEntry(w *World, call Call, res Result) Entry {
	return Entry{Step: w.Steps, Tool: call.Tool, Args: call.Args, OK: res.OK, Error: res.Error, Minutes: res.Minutes, Facts: res.Facts}
}

func okResult(minutes int, facts []Fact, fx []Effect) Result {
	if facts == nil {
		facts = []Fact{}
	}
	if fx == nil {
		fx = []Effect{}
	}
	return Result{OK: true, Minutes: minutes, Facts: facts, FX: fx}
}

func fail(code string) Result {
	return Result{Error: code, Facts: []Fact{}, FX: []Effect{}}
}

// changes collects what a tool touched so that the delta stays small. Its methods accept a nil
// receiver, so that the world itself can record what it changes while no step is running.
type changes struct {
	objects           map[int]*Object
	structures        map[int]*Structure
	removed           map[int]bool
	removedStructures map[int]bool
	palms             bool
	dug               []Point
}

func newChanges() *changes {
	return &changes{
		objects:           make(map[int]*Object),
		structures:        make(map[int]*Structure),
		removed:           make(map[int]bool),
		removedStructures: make(map[int]bool),
	}
}

func (c *changes) touch(o *Object) {
	if c == nil {
		return
	}
	c.objects[o.ID] = o
}

func (c *changes) touchStructure(s *Structure) {
	if c == nil {
		return
	}
	c.structures[s.ID] = s
}

func (c *changes) remove(o *Object) {
	if c == nil {
		return
	}
	delete(c.objects, o.ID)
	c.removed[o.ID] = true
}

// removeStructure records that a structure is gone; the delta then lists the palms and the
// identifiers of the structures that burned down.
func (c *changes) removeStructure(s *Structure) {
	if c == nil {
		return
	}
	delete(c.structures, s.ID)
	c.removedStructures[s.ID] = true
}

// touchPalms records that the palms of the island changed.
func (c *changes) touchPalms() {
	if c == nil {
		return
	}
	c.palms = true
}

// touchDug records a tile the agent dug; the delta then lists the holes.
func (c *changes) touchDug(p Point) {
	if c == nil {
		return
	}
	for _, q := range c.dug {
		if q == p {
			return
		}
	}
	c.dug = append(c.dug, p)
}

func (c *changes) delta(w *World) WorldDelta {
	d := WorldDelta{
		Workshop:   w.workshop(),
		Agent:      w.Agent,
		Clock:      w.Clock,
		Weather:    w.Weather(),
		Phase:      w.Clock.DayPhase(),
		Tide:       w.Tide(),
		Fires:      w.fires(),
		WaterHoles: w.waterHolePoints(),
	}
	for _, id := range w.sortedObjectIDs() {
		if o, ok := c.objects[id]; ok {
			d.Objects = append(d.Objects, *o)
		}
	}
	d.Structures = sortedStructures(c.structures)
	d.Removed = sortedIDs(c.removed)
	d.RemovedStructures = sortedIDs(c.removedStructures)
	if c.palms {
		d.Palms = append([]Point(nil), w.Palms...)
	}
	d.Dug = append([]Point(nil), c.dug...)
	return d
}

// sortedStructures returns the touched structures, ascending by identifier.
func sortedStructures(touched map[int]*Structure) []Structure {
	out := make([]Structure, 0, len(touched))
	for _, s := range touched {
		out = append(out, *s)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

// sortedIDs returns the identifiers of a set, ascending. Every caller gets its own slice.
func sortedIDs(set map[int]bool) []int {
	out := make([]int, 0, len(set))
	for id := range set {
		out = append(out, id)
	}
	sort.Ints(out)
	return out
}

// Dispatch runs one tool call against the world: it validates the call, applies it, advances the
// clock and returns what happened. A failed call changes nothing and costs no time; every failure
// counts towards the error limit of the run.
func Dispatch(w *World, call Call) Result {
	w.Steps++
	cs := newChanges()
	w.env = cs
	// Every kind of reaction is reported once per step, however often it happens.
	w.reacted = nil
	res := dispatchTool(w, call, cs)
	w.env = nil
	// The state the agent ends the step in is the one it is told about.
	w.reactToEnvironment(0)
	if res.OK {
		w.ErrorsInRow = 0
	} else {
		w.ErrorsInRow++
	}
	// What the world noticed while the time passed belongs to the agent's step; the reactions of
	// the world come first, so that the agent reads them before the rest of the step.
	pending := w.takePendingFacts()
	var reactions, others []Fact
	for _, f := range pending {
		if f.Kind == FactReaction {
			reactions = append(reactions, f)
		} else {
			others = append(others, f)
		}
	}
	facts := make([]Fact, 0, len(res.Facts)+len(pending))
	facts = append(facts, reactions...)
	facts = append(facts, res.Facts...)
	facts = append(facts, others...)
	res.Facts = facts
	res.FX = append(res.FX, w.takePendingFX()...)
	w.syncHand()
	w.refreshTemperature()
	res.World = cs.delta(w)
	return res
}

// Failed reports whether the agent made too many mistakes in a row.
func (w *World) Failed() bool { return w.ErrorsInRow >= MaxErrorsInRow }

// RejectCall counts a tool call whose arguments could not be decoded: it costs no time, counts as a
// step and as an error, and answers with bad_args.
func RejectCall(w *World) Result {
	w.Steps++
	w.ErrorsInRow++
	w.syncHand()
	w.refreshTemperature()
	return Result{Error: ErrBadArgs, Facts: []Fact{}, FX: []Effect{}, World: WorldDelta{Workshop: w.workshop(), Agent: w.Agent, Clock: w.Clock, Weather: w.Weather(), Phase: w.Clock.DayPhase(), Tide: w.Tide(), Fires: w.fires(), WaterHoles: w.waterHolePoints()}}
}

func dispatchTool(w *World, call Call, cs *changes) Result {
	switch call.Tool {
	case ToolLook:
		return look(w, call)
	case ToolWalkTo:
		return walkTo(w, call)
	case ToolPickUp:
		return pickUp(w, call, cs)
	case ToolDrop:
		return drop(w, call, cs)
	case ToolCarryTo:
		return carryTo(w, call, cs)
	case ToolUse:
		return use(w, call, cs)
	case ToolThrow:
		return throwObject(w, call, cs)
	case ToolStack:
		return stack(w, call, cs)
	case ToolDig:
		return dig(w, call, cs)
	case ToolForage:
		return forage(w, call, cs)
	case ToolLightFire:
		return lightFire(w, call.Args.TargetID, cs)
	case ToolExtinguish:
		return extinguish(w, call, cs)
	case ToolCraft:
		return craft(w, call, cs)
	case ToolEat:
		return eat(w, call, cs)
	case ToolDrink:
		return drink(w, call, cs)
	case ToolRest:
		return rest(w, call)
	case ToolWait:
		return wait(w, call)
	default:
		return fail(ErrUnknownTool)
	}
}

// inReach reports whether the tile is the agent's own tile or one of the eight neighbours.
func (w *World) inReach(x, y int) bool {
	return abs(x-w.Agent.X) <= 1 && abs(y-w.Agent.Y) <= 1
}

func (w *World) agentPoint() Point { return Point{X: w.Agent.X, Y: w.Agent.Y} }

// hasOnTop reports whether another object lies on top of the given one.
func (w *World) hasOnTop(id int) bool {
	for _, o := range w.Objects {
		if !o.Removed && o.Stack == id {
			return true
		}
	}
	return false
}

// stackMembers returns the base of a stack with everything that lies on it.
func (w *World) stackMembers(base *Object) []*Object {
	members := []*Object{base}
	for _, o := range w.Objects {
		if !o.Removed && o.Stack == base.ID {
			members = append(members, o)
		}
	}
	return members
}

// materials returns the live objects of a kind the agent can use right now: what it carries and
// what lies within reach, ascending by identifier.
func (w *World) materials(match func(string) bool) []*Object {
	var out []*Object
	for _, o := range w.Objects {
		if o.Removed || !match(o.Type) {
			continue
		}
		if o.Carried || w.inReach(o.X, o.Y) {
			out = append(out, o)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

func isWood(typ string) bool { return typ == TypeStick || typ == TypeDriftwood }

// structureForStack returns the structure a full pile of the given things becomes: three pieces of
// wood become a wood pile, three stones a cairn. A pile of mixed things stays a pile.
func structureForStack(members []*Object) string {
	if len(members) == 0 {
		return ""
	}
	wood, stone := true, true
	for _, m := range members {
		if !isWood(m.Type) {
			wood = false
		}
		if m.Type != TypeStone {
			stone = false
		}
	}
	switch {
	case wood:
		return StructureWoodPile
	case stone:
		return StructureCairn
	default:
		return ""
	}
}

// landingOffsets are the neighbours of a tile by growing distance; they make "where does it land"
// deterministic.
var landingOffsets = func() []Point {
	var out []Point
	for dy := -2; dy <= 2; dy++ {
		for dx := -2; dx <= 2; dx++ {
			if dx == 0 && dy == 0 {
				continue
			}
			out = append(out, Point{dx, dy})
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		di := out[i].X*out[i].X + out[i].Y*out[i].Y
		dj := out[j].X*out[j].X + out[j].Y*out[j].Y
		if di != dj {
			return di < dj
		}
		if out[i].Y != out[j].Y {
			return out[i].Y < out[j].Y
		}
		return out[i].X < out[j].X
	})
	return out
}()

// landingNear returns the tile itself when it can be entered, otherwise the closest tile that can.
func (w *World) landingNear(p Point) (Point, bool) {
	if w.InBounds(p.X, p.Y) && w.At(p.X, p.Y).Passable() {
		return p, true
	}
	for _, d := range landingOffsets {
		q := Point{X: p.X + d.X, Y: p.Y + d.Y}
		if w.InBounds(q.X, q.Y) && w.At(q.X, q.Y).Passable() {
			return q, true
		}
	}
	return Point{}, false
}

// freeTileNear returns a passable tile next to p that holds no object of the given type; the tile
// itself is the last resort.
func (w *World) freeTileNear(p Point, typ string) (Point, bool) {
	for _, d := range landingOffsets {
		if d.X*d.X+d.Y*d.Y > 2 {
			break
		}
		q := Point{X: p.X + d.X, Y: p.Y + d.Y}
		if w.InBounds(q.X, q.Y) && w.At(q.X, q.Y).Passable() && !w.typeAt(q.X, q.Y, typ) {
			return q, true
		}
	}
	if w.InBounds(p.X, p.Y) && w.At(p.X, p.Y).Passable() {
		return p, true
	}
	return Point{}, false
}

func look(w *World, call Call) Result {
	radius := w.sight()
	if call.Args.Radius != nil {
		req := *call.Args.Radius
		if req < LookMinRadius || req > LookMaxRadius {
			return fail(ErrBadArgs)
		}
		radius = min(req, w.maxLookRadius())
	}
	w.revealAround(radius)
	facts := w.sightFacts(radius)
	w.advance(LookMinutes, false)
	return okResult(LookMinutes, facts, []Effect{{Kind: FXLook, N: radius}})
}

// sightFacts describes what the agent sees around itself: objects, places and the terrain.
func (w *World) sightFacts(radius int) []Fact {
	facts := []Fact{}
	ax, ay := w.Agent.X, w.Agent.Y
	var seen []*Object
	for _, o := range w.Objects {
		if o.Removed || o.Carried {
			continue
		}
		if abs(o.X-ax) <= radius && abs(o.Y-ay) <= radius {
			seen = append(seen, o)
		}
	}
	sortByDistance(seen, ax, ay)
	if len(seen) > MaxLookFacts {
		seen = seen[:MaxLookFacts]
	}
	for _, o := range seen {
		facts = append(facts, at(Fact{Kind: FactSeen, Object: o.ID, Type: o.Type}, Point{X: o.X, Y: o.Y}))
	}
	for _, p := range w.Places {
		if abs(p.X-ax) <= radius && abs(p.Y-ay) <= radius {
			facts = append(facts, at(Fact{Kind: FactPlace, Type: p.ID}, Point{X: p.X, Y: p.Y}))
		}
	}
	counts := make([]int, len(terrainNames))
	for dy := -radius; dy <= radius; dy++ {
		for dx := -radius; dx <= radius; dx++ {
			x, y := ax+dx, ay+dy
			if w.InBounds(x, y) {
				counts[w.At(x, y)]++
			}
		}
	}
	for t, n := range counts {
		if n > 0 {
			facts = append(facts, Fact{Kind: FactTerrain, Type: Terrain(t).String(), N: n})
		}
	}
	return facts
}

// walkAlong steps the agent tile-by-tile along path so transit hazards (sharks, burning tiles,
// shallow water wetness, object discovery, crab scatter) take effect at each tile.
func (w *World) walkAlong(path []Point, to Point, skipCrabTile *Point) ([]Point, int, bool) {
	walked := make([]Point, 0, len(path))
	elapsed := 0
	for _, p := range path {
		dt := w.stepMoveMinutes(p.X, p.Y)
		if dt <= 0 {
			w.react(ReactionInterrupted)
			return walked, elapsed, true
		}
		w.Agent.X, w.Agent.Y = p.X, p.Y
		walked = append(walked, p)
		elapsed += dt
		w.advance(dt, false)
		w.revealAround(w.sight())
		if skipCrabTile == nil || *skipCrabTile != p {
			w.scatterCrabsAt(p)
		}
		if w.Agent.Dead {
			return walked, elapsed, true
		}
		if p != to && w.burning(p.X, p.Y) {
			w.react(ReactionInterrupted)
			return walked, elapsed, true
		}
	}
	return walked, elapsed, false
}

func walkTo(w *World, call Call) Result {
	to, ok := call.Args.point()
	if !ok || !w.InBounds(to.X, to.Y) {
		return fail(ErrBadArgs)
	}
	from := w.agentPoint()
	path, _, ok := w.Path(from, to)
	if !ok {
		return fail(ErrUnreachable)
	}
	walked, minutes, _ := w.walkAlong(path, to, nil)
	endP := w.agentPoint()
	facts := []Fact{at(Fact{Kind: FactWalked, N: len(walked)}, endP)}
	fx := []Effect{{Kind: FXWalk, From: &from, To: &endP, Path: walked}}
	return okResult(minutes, facts, fx)
}

func pickUp(w *World, call Call, cs *changes) Result {
	id, ok := call.Args.object()
	if !ok {
		return fail(ErrBadArgs)
	}
	o, ok := w.ObjectByID(id)
	if !ok {
		return fail(ErrUnknownObject)
	}
	if o.Carried {
		return fail(ErrAlreadyCarried)
	}
	if !w.inReach(o.X, o.Y) {
		return fail(ErrTooFar)
	}
	if len(w.hand()) >= w.carryLimit() {
		return fail(ErrHandFull)
	}
	if w.hasOnTop(o.ID) {
		return fail(ErrStacked)
	}
	if o.Type == TypeCrab && !o.Stunned {
		return fail(ErrCrabAlive)
	}
	from := Point{X: o.X, Y: o.Y}
	o.Carried = true
	o.Stack = 0
	w.known[o.ID] = true
	cs.touch(o)
	w.advance(PickUpMinutes, false)
	facts := []Fact{{Kind: FactPickedUp, Object: o.ID, Type: o.Type}}
	fx := []Effect{{Kind: FXPickUp, Object: o.ID, Type: o.Type, From: &from}}
	return okResult(PickUpMinutes, facts, fx)
}

func drop(w *World, call Call, cs *changes) Result {
	id, ok := call.Args.object()
	if !ok {
		return fail(ErrBadArgs)
	}
	o, ok := w.ObjectByID(id)
	if !ok {
		return fail(ErrUnknownObject)
	}
	if !o.Carried {
		return fail(ErrNotCarried)
	}
	p := w.agentPoint()
	o.Carried = false
	o.Stack = 0
	o.X, o.Y = p.X, p.Y
	cs.touch(o)
	w.advance(DropMinutes, false)
	facts := []Fact{at(Fact{Kind: FactDropped, Object: o.ID, Type: o.Type}, p)}
	fx := []Effect{{Kind: FXDrop, Object: o.ID, Type: o.Type, To: &p}}
	return okResult(DropMinutes, facts, fx)
}

func carryTo(w *World, call Call, cs *changes) Result {
	id, ok := call.Args.object()
	if !ok {
		return fail(ErrBadArgs)
	}
	to, ok := call.Args.point()
	if !ok || !w.InBounds(to.X, to.Y) {
		return fail(ErrBadArgs)
	}
	o, ok := w.ObjectByID(id)
	if !ok {
		return fail(ErrUnknownObject)
	}
	from := w.agentPoint()
	var walked []Point
	minutes := 0
	if !o.Carried {
		if w.hasOnTop(o.ID) {
			return fail(ErrStacked)
		}
		if o.Type == TypeCrab && !o.Stunned {
			return fail(ErrCrabAlive)
		}
		if len(w.hand()) >= w.carryLimit() {
			return fail(ErrHandFull)
		}
		atObject := Point{X: o.X, Y: o.Y}
		first, _, ok := w.Path(from, atObject)
		if !ok {
			return fail(ErrUnreachable)
		}
		second, _, ok := w.Path(atObject, to)
		if !ok {
			return fail(ErrUnreachable)
		}
		part1, mins1, stopped := w.walkAlong(first, atObject, &atObject)
		walked = append(walked, part1...)
		minutes += mins1
		if stopped || w.Agent.Dead {
			endP := w.agentPoint()
			return okResult(minutes, []Fact{at(Fact{Kind: FactWalked, N: len(walked)}, endP)}, []Effect{{Kind: FXWalk, From: &from, To: &endP, Path: walked}})
		}
		o.Carried = true
		o.Stack = 0
		w.known[o.ID] = true
		cs.touch(o)
		w.advance(PickUpMinutes, false)
		minutes += PickUpMinutes
		if w.Agent.Dead {
			endP := w.agentPoint()
			return okResult(minutes, []Fact{at(Fact{Kind: FactWalked, N: len(walked)}, endP)}, []Effect{{Kind: FXWalk, Object: o.ID, Type: o.Type, From: &from, To: &endP, Path: walked}})
		}
		part2, mins2, _ := w.walkAlong(second, to, nil)
		walked = append(walked, part2...)
		minutes += mins2
	} else {
		second, _, ok := w.Path(from, to)
		if !ok {
			return fail(ErrUnreachable)
		}
		part2, mins2, _ := w.walkAlong(second, to, nil)
		walked = append(walked, part2...)
		minutes += mins2
	}
	endP := w.agentPoint()
	o.Carried = false
	o.Stack = 0
	o.X, o.Y = endP.X, endP.Y
	w.known[o.ID] = true
	cs.touch(o)
	if !w.Agent.Dead {
		w.advance(DropMinutes, false)
		minutes += DropMinutes
	}
	w.revealAround(w.sight())
	facts := []Fact{at(Fact{Kind: FactCarried, Object: o.ID, Type: o.Type, N: minutes}, endP)}
	fx := []Effect{
		{Kind: FXWalk, Object: o.ID, Type: o.Type, From: &from, To: &endP, Path: walked},
		{Kind: FXDrop, Object: o.ID, Type: o.Type, To: &endP},
	}
	return okResult(minutes, facts, fx)
}

func use(w *World, call Call, cs *changes) Result {
	id, ok := call.Args.object()
	if !ok {
		return fail(ErrBadArgs)
	}
	if id == LighterID {
		if tid, ok := call.Args.target(); ok {
			if t, found := w.ObjectByID(tid); found && t.Type == TypeTorch {
				if !t.Carried && !w.inReach(t.X, t.Y) {
					return fail(ErrTooFar)
				}
				return relightTorch(w, t, cs)
			}
		}
		return lightFire(w, call.Args.TargetID, cs)
	}
	o, ok := w.ObjectByID(id)
	if !ok {
		return fail(ErrUnknownObject)
	}
	if !o.Carried && !w.inReach(o.X, o.Y) {
		return fail(ErrTooFar)
	}
	switch {
	case o.Type == TypeCoconut:
		if !w.stoneInReach(call.Args.TargetID) {
			return fail(ErrNoTarget)
		}
		return openCoconut(w, o, cs)
	case o.Type == TypePoultice:
		return applyPoultice(w, o, cs)
	case o.Type == TypeBandage:
		return applyBandage(w, o, cs)
	case o.Type == TypeTorch:
		return useTorch(w, o, call.Args.TargetID, cs)
	case o.Type == TypeShell:
		if tid, ok := call.Args.target(); ok {
			t, found := w.ObjectByID(tid)
			if !found {
				return fail(ErrUnknownTarget)
			}
			if !t.Carried && !w.inReach(t.X, t.Y) {
				return fail(ErrTooFar)
			}
			if t.Type == TypeCoconut {
				return openCoconut(w, t, cs)
			}
			return fail(ErrNoRecipe)
		}
		return fillShellWater(w, o, cs)
	case o.Type == TypeCloth:
		if call.Args.TargetID != nil {
			return fail(ErrNoRecipe)
		}
		if !w.hasStatus(StatusWet) {
			return fail(ErrNoTarget)
		}
		return dryWithCloth(w, o)
	case o.Type == TypeRope:
		tid, ok := call.Args.target()
		if !ok {
			return fail(ErrNoTarget)
		}
		s, found := w.StructureByID(tid)
		if !found {
			return fail(ErrUnknownTarget)
		}
		if !w.inReach(s.X, s.Y) {
			return fail(ErrTooFar)
		}
		if s.Kind != StructureShelter || s.Reinforced {
			return fail(ErrNoRecipe)
		}
		return reinforceShelter(w, o, s, cs)
	case o.Type == TypeHammer:
		if tid, ok := call.Args.target(); ok {
			if s, found := w.StructureByID(tid); found {
				if !w.inReach(s.X, s.Y) {
					return fail(ErrTooFar)
				}
				if (s.Kind == StructureShelter || s.Kind == StructureHut) && s.Durability < 100 {
					return repairStructure(w, nil, s, cs)
				}
				return fail(ErrNoRecipe)
			}
			t, found := w.ObjectByID(tid)
			if !found {
				return fail(ErrUnknownTarget)
			}
			if !t.Carried && !w.inReach(t.X, t.Y) {
				return fail(ErrTooFar)
			}
			if t.Type == TypeCoconut {
				return openCoconut(w, t, cs)
			}
			return fail(ErrNoRecipe)
		}
		return breakRockWithHammer(w, o, cs)
	case o.Type == TypeAxe:
		if tid, ok := call.Args.target(); ok {
			if t, found := w.ObjectByID(tid); found {
				if !t.Carried && !w.inReach(t.X, t.Y) {
					return fail(ErrTooFar)
				}
				if t.Type == TypeDriftwood || t.Type == TypePlank {
					return chopWoodIntoSticks(w, o, t, cs)
				}
				if t.Type == TypeCrab && !t.Stunned {
					return stunCrabWithTool(w, o, t, cs)
				}
				if t.Type == TypeCoconut {
					return openCoconut(w, t, cs)
				}
			}
		}
		return fellPalm(w, o, call.Args.TargetID, cs)
	case o.Type == TypeMushroom || o.Type == TypeRoot || o.Type == TypeBerries:
		if tid, ok := call.Args.target(); ok {
			s, found := w.StructureByID(tid)
			if !found {
				return fail(ErrUnknownTarget)
			}
			if !w.inReach(s.X, s.Y) {
				return fail(ErrTooFar)
			}
			if s.Kind != StructureCampfire || !s.Burning {
				return fail(ErrNoFire)
			}
			return roastFood(w, o, s, cs)
		}
		if !w.burningCampfireInReach() {
			return fail(ErrNoFire)
		}
		return roastFood(w, o, nil, cs)
	case o.Type == TypeStone:
		tid, ok := call.Args.target()
		if !ok {
			return fail(ErrNoTarget)
		}
		t, ok := w.ObjectByID(tid)
		if !ok {
			return fail(ErrUnknownTarget)
		}
		if !t.Carried && !w.inReach(t.X, t.Y) {
			return fail(ErrTooFar)
		}
		if t.Type == TypeCoconut {
			return openCoconut(w, t, cs)
		}
		if t.Type == TypeCrab && !t.Stunned {
			return stunCrabWithTool(w, o, t, cs)
		}
		return fail(ErrNoRecipe)
	case isWood(o.Type) || o.Type == TypePalmFrond || o.Type == TypePlank:
		if tid, ok := call.Args.target(); ok {
			if s, found := w.StructureByID(tid); found {
				if !w.inReach(s.X, s.Y) {
					return fail(ErrTooFar)
				}
				if s.Kind == StructureCampfire {
					return refuelCampfire(w, o, s, cs)
				}
				if (s.Kind == StructureShelter || s.Kind == StructureHut) && s.Durability < 100 {
					return repairStructure(w, o, s, cs)
				}
				return fail(ErrNoRecipe)
			}
			t, ok := w.ObjectByID(tid)
			if !ok {
				return fail(ErrUnknownTarget)
			}
			if !t.Carried && !w.inReach(t.X, t.Y) {
				return fail(ErrTooFar)
			}
			if o.Type == TypeStick && t.Type == TypeCrab && !t.Stunned {
				return stunCrabWithTool(w, o, t, cs)
			}
			if o.Type == TypePlank || isWood(o.Type) == isWood(t.Type) {
				return fail(ErrNoRecipe)
			}
		}
		if o.Type == TypePlank {
			return fail(ErrNoTarget)
		}
		return buildShelter(w, cs)
	default:
		return fail(ErrNoRecipe)
	}
}

func relightTorch(w *World, torch *Object, cs *changes) Result {
	torch.Lit = true
	torch.Fuel = TorchBurnMinutes
	cs.touch(torch)
	w.advance(LightFireMinutes, false)
	p := Point{X: torch.X, Y: torch.Y}
	if torch.Carried {
		p = w.agentPoint()
	}
	facts := []Fact{at(Fact{Kind: FactFireLit, Object: torch.ID, Type: TypeTorch, N: torch.Fuel}, p)}
	return okResult(LightFireMinutes, facts, []Effect{{Kind: FXFire, Object: torch.ID, Type: TypeTorch, To: &p}})
}

func useTorch(w *World, torch *Object, target *int, cs *changes) Result {
	if target != nil {
		s, found := w.StructureByID(*target)
		if !found {
			return fail(ErrUnknownTarget)
		}
		if !w.inReach(s.X, s.Y) {
			return fail(ErrTooFar)
		}
		if s.Kind == StructureCampfire && s.Burning && !torch.Lit {
			return relightTorch(w, torch, cs)
		}
		if torch.Lit && (s.Kind == StructureWoodPile || (s.Kind == StructureCampfire && s.Fuel > 0)) {
			return lightFire(w, target, cs)
		}
		return fail(ErrNoRecipe)
	}
	if !torch.Lit && w.burningCampfireInReach() {
		return relightTorch(w, torch, cs)
	}
	return fail(ErrNoTarget)
}

func fillShellWater(w *World, shell *Object, cs *changes) Result {
	switch {
	case w.springInReach():
	case w.collectStoredWater(cs) != nil:
	case w.waterHoleInReach() != nil:
		p := w.waterHoleInReach()
		w.holeWater[w.idx(p.X, p.Y)] = 0
	default:
		return fail(ErrNoWater)
	}
	shell.Water = ShellWaterThirst
	cs.touch(shell)
	w.advance(UseMinutes, false)
	facts := []Fact{{Kind: FactWaterFilled, Object: shell.ID, Type: TypeShell, N: ShellWaterThirst}}
	return okResult(UseMinutes, facts, []Effect{{Kind: FXUse, Object: shell.ID, Type: TypeShell}})
}

func dryWithCloth(w *World, cloth *Object) Result {
	w.endStatus(StatusWet)
	w.react(ReactionDried)
	w.advance(UseMinutes, false)
	facts := []Fact{{Kind: FactHealed, Object: cloth.ID, Type: TypeCloth}}
	return okResult(UseMinutes, facts, []Effect{{Kind: FXUse, Object: cloth.ID, Type: TypeCloth}})
}

func reinforceShelter(w *World, rope *Object, s *Structure, cs *changes) Result {
	w.removeObject(rope)
	cs.remove(rope)
	s.Reinforced = true
	s.Durability = 100
	cs.touchStructure(s)
	w.advance(UseMinutes, false)
	p := Point{X: s.X, Y: s.Y}
	facts := []Fact{at(Fact{Kind: FactReinforced, Object: s.ID, Type: s.Kind}, p)}
	return okResult(UseMinutes, facts, []Effect{{Kind: FXUse, Object: s.ID, Type: s.Kind, To: &p}})
}

func repairStructure(w *World, material *Object, s *Structure, cs *changes) Result {
	if material != nil {
		w.removeObject(material)
		cs.remove(material)
	}
	s.Durability = 100
	cs.touchStructure(s)
	w.advance(UseMinutes, false)
	p := Point{X: s.X, Y: s.Y}
	facts := []Fact{at(Fact{Kind: FactRepaired, Object: s.ID, Type: s.Kind}, p)}
	return okResult(UseMinutes, facts, []Effect{{Kind: FXUse, Object: s.ID, Type: s.Kind, To: &p}})
}

func breakRockWithHammer(w *World, hammer *Object, cs *changes) Result {
	rockNear := false
	ax, ay := w.Agent.X, w.Agent.Y
	for dy := -1; dy <= 1 && !rockNear; dy++ {
		for dx := -1; dx <= 1; dx++ {
			t := w.At(ax+dx, ay+dy)
			if t == Rock || t == Mountain {
				rockNear = true
				break
			}
		}
	}
	if !rockNear {
		return fail(ErrNoTarget)
	}
	p := w.agentPoint()
	stone := w.addObject(TypeStone, p.X, p.Y)
	w.known[stone.ID] = true
	cs.touch(stone)
	w.advance(10, false)
	w.Agent.Vitals.Energy = clampVital(w.Agent.Vitals.Energy - 5)
	facts := []Fact{at(Fact{Kind: FactFound, Object: stone.ID, Type: TypeStone}, p)}
	return okResult(10, facts, []Effect{{Kind: FXUse, Object: hammer.ID, Type: TypeHammer, To: &p}})
}

func chopWoodIntoSticks(w *World, axe, target *Object, cs *changes) Result {
	p := w.agentPoint()
	if !target.Carried {
		p = Point{X: target.X, Y: target.Y}
	}
	w.removeObject(target)
	cs.remove(target)
	facts := make([]Fact, 0, 2)
	for i := 0; i < 2; i++ {
		s := w.addObject(TypeStick, p.X, p.Y)
		w.known[s.ID] = true
		cs.touch(s)
		facts = append(facts, at(Fact{Kind: FactFound, Object: s.ID, Type: TypeStick}, p))
	}
	w.advance(UseMinutes, false)
	return okResult(UseMinutes, facts, []Effect{{Kind: FXUse, Object: axe.ID, Type: TypeAxe, To: &p}})
}

func stunCrabWithTool(w *World, tool, crab *Object, cs *changes) Result {
	crab.Stunned = true
	crab.StunLeft = CrabStunMinutes
	cs.touch(crab)
	w.advance(UseMinutes, false)
	p := Point{X: crab.X, Y: crab.Y}
	facts := []Fact{at(Fact{Kind: FactCrabStunned, Object: crab.ID, Type: crab.Type}, p)}
	return okResult(UseMinutes, facts, []Effect{{Kind: FXUse, Object: tool.ID, Type: tool.Type, To: &p}})
}

func roastFood(w *World, food *Object, fire *Structure, cs *changes) Result {
	food.Cooked = true
	food.Poison = false
	food.Spoiled = false
	food.Freshness = 100
	food.spoilAcc = 0
	cs.touch(food)
	w.advance(CookMinutes, false)
	p := w.agentPoint()
	if fire != nil {
		p = Point{X: fire.X, Y: fire.Y}
	}
	facts := []Fact{at(Fact{Kind: FactRoasted, Object: food.ID, Type: food.Type}, p)}
	return okResult(CookMinutes, facts, []Effect{{Kind: FXUse, Object: food.ID, Type: food.Type, To: &p}})
}

func refuelCampfire(w *World, fuel *Object, fire *Structure, cs *changes) Result {
	add := 0
	switch fuel.Type {
	case TypeStick:
		add = 120
	case TypeDriftwood:
		add = 180
	case TypePlank:
		add = 240
	case TypePalmFrond:
		add = 45
	default:
		return fail(ErrNoRecipe)
	}
	w.removeObject(fuel)
	cs.remove(fuel)
	fire.Fuel += add
	if fire.Fuel > CampfireMaxFuel {
		fire.Fuel = CampfireMaxFuel
	}
	cs.touchStructure(fire)
	w.advance(UseMinutes, false)
	p := Point{X: fire.X, Y: fire.Y}
	facts := []Fact{at(Fact{Kind: FactFueled, Object: fire.ID, Type: fire.Kind, N: fire.Fuel}, p)}
	return okResult(UseMinutes, facts, []Effect{{Kind: FXUse, Object: fire.ID, Type: fire.Kind, To: &p}})
}

// applyBandage wraps a wound with a bandage: it restores some health. The bandage is used up.
func applyBandage(w *World, o *Object, cs *changes) Result {
	w.removeObject(o)
	cs.remove(o)
	v := &w.Agent.Vitals
	v.Health = clampVital(v.Health + BandageHealth)
	w.advance(UseMinutes, false)
	facts := []Fact{{Kind: FactHealed, Object: o.ID, Type: TypeBandage, N: BandageHealth}}
	fx := []Effect{{Kind: FXUse, Object: o.ID, Type: TypeBandage}}
	return okResult(UseMinutes, facts, fx)
}

// fellPalm cuts down the palm on a tile with an axe: the palm gives its fronds and its coconut,
// which lie on the tile afterwards. The axe is not used up.
func fellPalm(w *World, axe *Object, target *int, cs *changes) Result {
	p := w.agentPoint()
	if target != nil {
		t, ok := w.ObjectByID(*target)
		if !ok {
			return fail(ErrUnknownTarget)
		}
		if !t.Carried && !w.inReach(t.X, t.Y) {
			return fail(ErrTooFar)
		}
		p = Point{X: t.X, Y: t.Y}
	}
	felled := -1
	for i, palm := range w.Palms {
		if palm.X == p.X && palm.Y == p.Y {
			felled = i
			break
		}
	}
	if felled < 0 {
		return fail(ErrNoTarget)
	}
	w.Palms = append(w.Palms[:felled], w.Palms[felled+1:]...)
	if w.palmStock != nil {
		delete(w.palmStock, w.idx(p.X, p.Y))
	}
	w.env.touchPalms()
	facts := make([]Fact, 0, PalmFrondsFromFall+3)
	for i := 0; i < PalmFrondsFromFall; i++ {
		o := w.addObject(TypePalmFrond, p.X, p.Y)
		w.known[o.ID] = true
		cs.touch(o)
		facts = append(facts, at(Fact{Kind: FactFound, Object: o.ID, Type: TypePalmFrond}, p))
	}
	for i := 0; i < 2; i++ {
		s := w.addObject(TypeStick, p.X, p.Y)
		w.known[s.ID] = true
		cs.touch(s)
		facts = append(facts, at(Fact{Kind: FactFound, Object: s.ID, Type: TypeStick}, p))
	}
	c := w.addObject(TypeCoconut, p.X, p.Y)
	w.known[c.ID] = true
	cs.touch(c)
	facts = append(facts, at(Fact{Kind: FactFound, Object: c.ID, Type: TypeCoconut}, p))
	w.advance(UseMinutes, false)
	fx := []Effect{{Kind: FXUse, Object: axe.ID, Type: TypeAxe, To: &p}}
	return okResult(UseMinutes, facts, fx)
}

// stoneInReach reports whether a stone, hammer, axe, shell or rock tile can be used to crack a coconut.
func (w *World) stoneInReach(target *int) bool {
	isCracker := func(typ string) bool {
		return typ == TypeStone || typ == TypeHammer || typ == TypeAxe || typ == TypeShell
	}
	if target != nil {
		t, ok := w.ObjectByID(*target)
		return ok && isCracker(t.Type) && (t.Carried || w.inReach(t.X, t.Y))
	}
	if len(w.materials(isCracker)) > 0 {
		return true
	}
	ax, ay := w.Agent.X, w.Agent.Y
	for dy := -1; dy <= 1; dy++ {
		for dx := -1; dx <= 1; dx++ {
			if w.At(ax+dx, ay+dy) == Rock {
				return true
			}
		}
	}
	return false
}

func openCoconut(w *World, o *Object, cs *changes) Result {
	o.Type = TypeCoconutOpen
	cs.touch(o)
	w.advance(UseMinutes, false)
	p := Point{X: o.X, Y: o.Y}
	facts := []Fact{{Kind: FactOpened, Object: o.ID, Type: TypeCoconutOpen}}
	fx := []Effect{{Kind: FXUse, Object: o.ID, Type: TypeCoconutOpen, To: &p}}
	return okResult(UseMinutes, facts, fx)
}

func buildShelter(w *World, cs *changes) Result {
	fronds := w.materials(func(typ string) bool { return typ == TypePalmFrond })
	wood := w.materials(isWood)
	if len(fronds) < ShelterFronds || len(wood) < ShelterSticks {
		return fail(ErrNoMaterials)
	}
	for _, o := range fronds[:ShelterFronds] {
		w.removeObject(o)
		cs.remove(o)
	}
	for _, o := range wood[:ShelterSticks] {
		w.removeObject(o)
		cs.remove(o)
	}
	p := w.agentPoint()
	s := w.addStructure(StructureShelter, p.X, p.Y)
	cs.touchStructure(s)
	w.advance(UseMinutes, false)
	facts := []Fact{at(Fact{Kind: FactBuilt, Object: s.ID, Type: StructureShelter}, p)}
	fx := []Effect{{Kind: FXUse, Object: s.ID, Type: StructureShelter, To: &p}}
	return okResult(UseMinutes, facts, fx)
}

func throwObject(w *World, call Call, cs *changes) Result {
	id, ok := call.Args.object()
	if !ok {
		return fail(ErrBadArgs)
	}
	to, ok := call.Args.point()
	if !ok || !w.InBounds(to.X, to.Y) {
		return fail(ErrBadArgs)
	}
	o, ok := w.ObjectByID(id)
	if !ok {
		return fail(ErrUnknownObject)
	}
	if !o.Carried {
		return fail(ErrNotCarried)
	}
	from := w.agentPoint()
	dx, dy := to.X-from.X, to.Y-from.Y
	maxRange := ThrowRange
	if w.Weather().Wind >= 3 {
		maxRange -= 2
	}
	if w.hasStatus(StatusExhausted) {
		maxRange -= 2
	}
	if maxRange < 2 {
		maxRange = 2
	}
	if dx*dx+dy*dy > maxRange*maxRange {
		return fail(ErrTooFar)
	}
	facts := []Fact{}
	landing, landed := w.landingNear(to)
	if !landed || w.At(to.X, to.Y) == DeepWater {
		w.removeObject(o)
		cs.remove(o)
		facts = append(facts, at(Fact{Kind: FactLost, Object: o.ID, Type: o.Type}, to))
		fx := []Effect{{Kind: FXThrow, Object: o.ID, Type: o.Type, From: &from, To: &to}}
		w.advance(ThrowMinutes, false)
		return okResult(ThrowMinutes, facts, fx)
	}
	hitCrab := false
	for _, c := range w.objectsAt(to.X, to.Y) {
		if c.Type == TypeCrab && !c.Stunned {
			c.Stunned = true
			c.StunLeft = CrabStunMinutes
			cs.touch(c)
			facts = append(facts, at(Fact{Kind: FactCrabStunned, Object: c.ID, Type: c.Type}, to))
			hitCrab = true
			break
		}
	}
	if !hitCrab {
		for _, n := range neighbours(to) {
			w.scatterCrabsAt(n)
		}
	}
	if w.hasPalm(to.X, to.Y) {
		if w.takePalmCoconut(to) {
			if spot, ok := w.freeTileNear(to, TypeCoconut); ok {
				c := w.addObject(TypeCoconut, spot.X, spot.Y)
				w.known[c.ID] = true
				cs.touch(c)
				facts = append(facts, at(Fact{Kind: FactCoconutFell, Object: c.ID, Type: TypeCoconut}, spot))
			}
		} else {
			w.react(ReactionPalmEmpty)
		}
	}
	o.Carried = false
	o.Stack = 0
	o.X, o.Y = landing.X, landing.Y
	cs.touch(o)
	facts = append([]Fact{at(Fact{Kind: FactThrown, Object: o.ID, Type: o.Type}, landing)}, facts...)
	fx := []Effect{{Kind: FXThrow, Object: o.ID, Type: o.Type, From: &from, To: &landing}}
	w.advance(ThrowMinutes, false)
	return okResult(ThrowMinutes, facts, fx)
}

func stack(w *World, call Call, cs *changes) Result {
	id, ok := call.Args.object()
	if !ok {
		return fail(ErrBadArgs)
	}
	tid, ok := call.Args.target()
	if !ok {
		return fail(ErrBadArgs)
	}
	if id == tid {
		return fail(ErrSameObject)
	}
	o, ok := w.ObjectByID(id)
	if !ok {
		return fail(ErrUnknownObject)
	}
	t, ok := w.ObjectByID(tid)
	if !ok {
		return fail(ErrUnknownTarget)
	}
	// Everything the agent can carry can be piled on another thing: a stone on a frond, a frond on
	// a stone, a tool on a plank. Only the pile itself is limited.
	if t.Carried || t.Stack != 0 {
		return fail(ErrBadTarget)
	}
	if w.hasOnTop(o.ID) {
		return fail(ErrStacked)
	}
	if !o.Carried && !w.inReach(o.X, o.Y) {
		return fail(ErrTooFar)
	}
	if !w.inReach(t.X, t.Y) {
		return fail(ErrTooFar)
	}
	members := w.stackMembers(t)
	if len(members) >= MaxStackHeight {
		return fail(ErrStackFull)
	}
	from := Point{X: o.X, Y: o.Y}
	to := Point{X: t.X, Y: t.Y}
	o.Carried = false
	o.Stack = t.ID
	o.X, o.Y = t.X, t.Y
	w.known[o.ID] = true
	cs.touch(o)
	members = append(members, o)
	facts := []Fact{{Kind: FactStacked, Object: o.ID, Type: o.Type, Target: t.ID, N: len(members)}}
	if kind := structureForStack(members); kind != "" && len(members) >= StackSize {
		for _, m := range members {
			w.removeObject(m)
			cs.remove(m)
		}
		s := w.addStructure(kind, t.X, t.Y)
		cs.touchStructure(s)
		facts = append(facts, at(Fact{Kind: FactBuilt, Object: s.ID, Type: kind}, to))
	}
	w.advance(StackMinutes, false)
	fx := []Effect{{Kind: FXStack, Object: o.ID, Type: o.Type, Target: t.ID, From: &from, To: &to}}
	return okResult(StackMinutes, facts, fx)
}

func dig(w *World, call Call, cs *changes) Result {
	p, ok := call.Args.point()
	if !ok || !w.InBounds(p.X, p.Y) {
		return fail(ErrBadArgs)
	}
	if !w.inReach(p.X, p.Y) {
		return fail(ErrTooFar)
	}
	switch w.At(p.X, p.Y) {
	case Sand, Grass, Jungle, Rock:
	default:
		return fail(ErrBadTerrain)
	}
	if w.dug[w.idx(p.X, p.Y)] {
		return fail(ErrAlreadyDug)
	}
	w.dug[w.idx(p.X, p.Y)] = true
	cs.touchDug(p)
	facts := []Fact{at(Fact{Kind: FactDug}, p)}
	switch digOutcome(w.DerivedSeed, p.X, p.Y) {
	case digRoot:
		o := w.addObject(TypeRoot, p.X, p.Y)
		w.known[o.ID] = true
		cs.touch(o)
		facts = append(facts, at(Fact{Kind: FactFound, Object: o.ID, Type: TypeRoot}, p))
	case digWater:
		w.Agent.Vitals.Thirst = clampVital(w.Agent.Vitals.Thirst + DigWaterThirst)
		facts = append(facts, Fact{Kind: FactWater, N: DigWaterThirst})
	default:
		facts = append(facts, Fact{Kind: FactNothing})
	}
	w.advance(DigMinutes, false)
	w.Agent.Vitals.Energy = clampVital(w.Agent.Vitals.Energy - DigEnergyCost)
	fx := []Effect{{Kind: FXDig, To: &p}}
	return okResult(DigMinutes, facts, fx)
}

// digOutcome decides what a dig finds; the same island always yields the same result for a tile.
func digOutcome(seed uint64, x, y int) string {
	switch v := lattice(seed^0xD1B54A32D192ED03, x, y); {
	case v < 0.45:
		return digRoot
	case v < 0.70:
		return digWater
	default:
		return digNothing
	}
}

func forage(w *World, call Call, cs *changes) Result {
	p := w.agentPoint()
	if call.Args.X != nil || call.Args.Y != nil {
		pt, ok := call.Args.point()
		if !ok || !w.InBounds(pt.X, pt.Y) {
			return fail(ErrBadArgs)
		}
		if !w.inReach(pt.X, pt.Y) {
			return fail(ErrTooFar)
		}
		p = pt
	}
	t := w.At(p.X, p.Y)
	switch t {
	case Sand, Grass, Jungle, Rock, Mountain, ShallowWater:
	default:
		return fail(ErrBadTerrain)
	}
	if yield := w.harvest(p, cs); yield != "" {
		return finishForage(w, cs, p, yield)
	}
	if w.foraged == nil {
		w.foraged = make(map[int]int)
	}
	idx := w.idx(p.X, p.Y)
	now := w.Clock.absolute()
	if last, ok := w.foraged[idx]; ok && now-last < ForageCooldownMinutes {
		return fail(ErrAlreadyForaged)
	}
	w.foraged[idx] = now
	roll := lattice(w.DerivedSeed^forageSeed, idx, w.Clock.Day*2+w.Clock.Hour()/12)
	var foundType string
	tide := w.Tide()
	phase := w.Clock.DayPhase()
	switch t {
	case ShallowWater:
		bonus := 0.0
		if tide == TideLow || phase == PhaseDawn || phase == PhaseDusk {
			bonus += 0.15
		}
		if w.holdsTool(TypeStick) || w.holdsTool(TypeRope) || w.holdsTool(TypeAxe) {
			bonus += 0.15
		}
		switch {
		case roll < 0.25+bonus*0.5:
			foundType = TypeFish
		case roll < 0.48+bonus:
			foundType = TypeCrab
		case roll < 0.70+bonus:
			foundType = TypeShell
		}
	case Jungle:
		switch {
		case roll < 0.22:
			foundType = TypeVine
		case roll < 0.44:
			foundType = TypeBerries
		case roll < 0.64:
			foundType = TypeMushroom
		case roll < 0.82:
			foundType = TypeStick
		case roll < 0.94:
			foundType = TypePalmFrond
		}
	case Grass:
		switch {
		case roll < 0.28:
			foundType = TypeBerries
		case roll < 0.56:
			foundType = TypeStick
		case roll < 0.76:
			foundType = TypeRoot
		}
	case Sand:
		stormOrLow := tide == TideLow || w.Weather().Kind == WeatherStorm
		switch {
		case roll < 0.30:
			foundType = TypeShell
		case roll < 0.52 || (stormOrLow && roll < 0.68):
			foundType = TypeDriftwood
		case roll < 0.72:
			foundType = TypeStone
		}
	case Rock, Mountain:
		if roll < 0.75 {
			foundType = TypeStone
		}
	}
	return finishForage(w, cs, p, foundType)
}

func finishForage(w *World, cs *changes, p Point, foundType string) Result {
	t := w.At(p.X, p.Y)
	facts := []Fact{at(Fact{Kind: FactForaged, Type: t.String()}, p)}
	if foundType != "" {
		o := w.addObject(foundType, p.X, p.Y)
		w.known[o.ID] = true
		cs.touch(o)
		facts = append(facts, at(Fact{Kind: FactFound, Object: o.ID, Type: foundType}, p))
	} else {
		facts = append(facts, Fact{Kind: FactNothing})
	}
	if t == Mountain {
		w.revealAround(w.sight() + 4)
	}
	w.advance(ForageMinutes, false)
	w.Agent.Vitals.Energy = clampVital(w.Agent.Vitals.Energy - ForageEnergyCost)
	return okResult(ForageMinutes, facts, []Effect{{Kind: FXForage, To: &p}})
}

func lightFire(w *World, target *int, cs *changes) Result {
	if target == nil {
		return fail(ErrBadArgs)
	}
	s, ok := w.StructureByID(*target)
	if !ok {
		return fail(ErrUnknownTarget)
	}
	if !w.inReach(s.X, s.Y) {
		return fail(ErrTooFar)
	}
	switch {
	case s.Kind == StructureWoodPile:
		s.Kind = StructureCampfire
		s.Fuel = FireBurnMinutes
	case s.Kind == StructureCampfire && s.Fuel > 0:
	default:
		return fail(ErrNotWoodPile)
	}
	minutes := LightFireMinutes
	energyCost := 0.0
	if !w.sheltered() {
		switch w.Weather().Kind {
		case WeatherRain:
			minutes = 2 * LightFireMinutes
			energyCost = 3
		case WeatherStorm:
			minutes = 3 * LightFireMinutes
			energyCost = 3
		}
	}
	s.Burning = true
	cs.touchStructure(s)
	w.burnHutsNear(s.X, s.Y)
	w.advance(minutes, false)
	if energyCost > 0 {
		w.Agent.Vitals.Energy = clampVital(w.Agent.Vitals.Energy - energyCost)
	}
	p := Point{X: s.X, Y: s.Y}
	facts := []Fact{at(Fact{Kind: FactFireLit, Object: s.ID, Type: StructureCampfire, N: s.Fuel}, p)}
	fx := []Effect{{Kind: FXFire, Object: s.ID, Type: StructureCampfire, To: &p}}
	return okResult(minutes, facts, fx)
}

func eat(w *World, call Call, cs *changes) Result {
	id, ok := call.Args.object()
	if !ok {
		return fail(ErrBadArgs)
	}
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
	spec, known := ObjectTypes[o.Type]
	if !known || (spec.Hunger <= 0 && spec.Thirst <= 0) {
		return fail(ErrNotEdible)
	}
	if o.Type == TypeRum {
		// The rum is drunk, not eaten.
		return fail(ErrNotEdible)
	}
	if o.Type == TypeCrab && !o.Stunned && !o.Carried {
		return fail(ErrCrabAlive)
	}
	hunger := spec.Hunger
	if o.Cooked {
		hunger += 8
	}
	if o.Spoiled {
		hunger /= 2
	}
	v := &w.Agent.Vitals
	v.Hunger = clampVital(v.Hunger + hunger)
	v.Thirst = clampVital(v.Thirst + spec.Thirst)
	w.removeObject(o)
	cs.remove(o)
	w.digest(o)
	w.advance(EatMinutes, false)
	facts := []Fact{{Kind: FactAte, Object: o.ID, Type: o.Type, N: int(hunger)}}
	fx := []Effect{{Kind: FXEat, Object: o.ID, Type: o.Type}}
	return okResult(EatMinutes, facts, fx)
}

func drink(w *World, call Call, cs *changes) Result {
	v := &w.Agent.Vitals
	// A bottle of rum from the wreck or a shell filled with fresh water.
	if id, ok := call.Args.object(); ok {
		o, found := w.ObjectByID(id)
		if !found {
			return fail(ErrUnknownObject)
		}
		if !o.Carried && !w.inReach(o.X, o.Y) {
			return fail(ErrTooFar)
		}
		if o.Type == TypeShell && o.Water > 0 {
			thirst := o.Water
			o.Water = 0
			cs.touch(o)
			v.Thirst = clampVital(v.Thirst + float64(thirst))
			w.advance(DrinkMinutes, false)
			facts := []Fact{{Kind: FactDrank, Object: o.ID, Type: TypeShell, N: thirst}}
			fx := []Effect{{Kind: FXDrink, Object: o.ID, Type: TypeShell}}
			return okResult(DrinkMinutes, facts, fx)
		}
		if o.Type != TypeRum {
			return fail(ErrNotDrinkable)
		}
		w.removeObject(o)
		cs.remove(o)
		thirst := ObjectTypes[TypeRum].Thirst
		v.Thirst = clampVital(v.Thirst + thirst)
		w.setStatus(StatusDrunk, DrunkMinutes)
		w.react(ReactionDrunk)
		w.advance(DrinkMinutes, false)
		facts := []Fact{{Kind: FactDrank, Object: o.ID, Type: TypeRum, N: int(thirst)}}
		fx := []Effect{{Kind: FXDrink, Object: o.ID, Type: TypeRum}}
		return okResult(DrinkMinutes, facts, fx)
	}
	if w.springInReach() {
		v.Thirst = clampVital(v.Thirst + SpringThirst)
		w.advance(DrinkMinutes, false)
		facts := []Fact{{Kind: FactDrank, Type: "spring", N: SpringThirst}}
		return okResult(DrinkMinutes, facts, []Effect{{Kind: FXDrink, Type: "spring"}})
	}
	if s := w.collectStoredWater(cs); s != nil {
		v.Thirst = clampVital(v.Thirst + RainCatcherThirst)
		w.advance(DrinkMinutes, false)
		facts := []Fact{{Kind: FactDrank, Object: s.ID, Type: s.Kind, N: RainCatcherThirst}}
		return okResult(DrinkMinutes, facts, []Effect{{Kind: FXDrink, Object: s.ID, Type: s.Kind}})
	}
	// A dug hole with collected rainwater.
	if p := w.waterHoleInReach(); p != nil {
		w.holeWater[w.idx(p.X, p.Y)] = 0
		v.Thirst = clampVital(v.Thirst + DugWaterThirst)
		w.advance(DrinkMinutes, false)
		facts := []Fact{at(Fact{Kind: FactDrank, Type: "water_hole", N: DugWaterThirst}, *p)}
		return okResult(DrinkMinutes, facts, []Effect{{Kind: FXDrink, Type: "water_hole", To: p}})
	}
	// A filled shell carried or within reach.
	for _, o := range w.Objects {
		if o.Removed || o.Type != TypeShell || o.Water <= 0 {
			continue
		}
		if o.Carried || w.inReach(o.X, o.Y) {
			thirst := o.Water
			o.Water = 0
			cs.touch(o)
			v.Thirst = clampVital(v.Thirst + float64(thirst))
			w.advance(DrinkMinutes, false)
			facts := []Fact{{Kind: FactDrank, Object: o.ID, Type: TypeShell, N: thirst}}
			return okResult(DrinkMinutes, facts, []Effect{{Kind: FXDrink, Object: o.ID, Type: TypeShell}})
		}
	}
	var pick *Object
	for _, o := range w.Objects {
		if o.Removed || o.Type != TypeCoconutOpen {
			continue
		}
		if o.Carried || w.inReach(o.X, o.Y) {
			pick = o
			break
		}
	}
	if pick == nil {
		return fail(ErrNoWater)
	}
	thirst := int(ObjectTypes[TypeCoconutOpen].Thirst)
	w.removeObject(pick)
	cs.remove(pick)
	v.Thirst = clampVital(v.Thirst + float64(thirst))
	w.advance(DrinkMinutes, false)
	facts := []Fact{{Kind: FactDrank, Object: pick.ID, Type: TypeCoconutOpen, N: thirst}}
	fx := []Effect{{Kind: FXDrink, Object: pick.ID, Type: TypeCoconutOpen}}
	return okResult(DrinkMinutes, facts, fx)
}

func (w *World) waterHoleInReach() *Point {
	if len(w.holeWater) == 0 {
		return nil
	}
	for _, p := range w.waterHolePoints() {
		if w.inReach(p.X, p.Y) {
			pt := p
			return &pt
		}
	}
	return nil
}

// Drinking and filling a shell draw from the same single-serving store.
func (w *World) collectStoredWater(cs *changes) *Structure {
	for _, s := range w.Structures {
		if s.Removed || !w.inReach(s.X, s.Y) {
			continue
		}
		if (s.Kind == StructureRainCatcher && s.Water >= RainCatcherMinutes) ||
			(s.Kind == StructureStill && s.Goal > 0 && s.Progress >= s.Goal) {
			s.Water, s.Progress = 0, 0
			cs.touchStructure(s)
			return s
		}
	}
	return nil
}

func (w *World) springInReach() bool {
	ax, ay := w.Agent.X, w.Agent.Y
	for dy := -1; dy <= 1; dy++ {
		for dx := -1; dx <= 1; dx++ {
			if w.At(ax+dx, ay+dy) == Spring {
				return true
			}
		}
	}
	return false
}

func rest(w *World, call Call) Result {
	minutes, ok := call.Args.minutes()
	if !ok || minutes < RestMinMinutes || minutes > RestMaxMinutes {
		return fail(ErrBadArgs)
	}
	sheltered := w.sheltered()
	w.advance(minutes, true)
	facts := []Fact{{Kind: FactRested, N: minutes}}
	if sheltered {
		facts = append(facts, Fact{Kind: FactSheltered})
	}
	return okResult(minutes, facts, []Effect{{Kind: FXRest, N: minutes}})
}

func wait(w *World, call Call) Result {
	minutes, ok := call.Args.minutes()
	if !ok || minutes < WaitMinMinutes || minutes > WaitMaxMinutes {
		return fail(ErrBadArgs)
	}
	w.advance(minutes, false)
	facts := []Fact{{Kind: FactWaited, N: minutes}}
	return okResult(minutes, facts, []Effect{{Kind: FXWait, N: minutes}})
}
