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
	FactFound        = "found"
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
	ThrowRange     = 6
	RestMinMinutes = 30
	RestMaxMinutes = 480
	WaitMinMinutes = 10
	WaitMaxMinutes = 120
	LookMinRadius  = 1
	LookMaxRadius  = 12
	MaxLookFacts   = 40
	MaxErrorsInRow = 3
	DigMinutes     = 20
	DigEnergyCost  = 8
	DigWaterThirst = 30
	SpringThirst   = 60
	ShelterFronds  = 3
	ShelterSticks  = 2
	StackSize      = 3
	MaxStackHeight = 6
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
	Agent             Agent       `json:"agent"`
	Clock             Clock       `json:"clock"`
	Weather           Weather     `json:"weather"`
	Objects           []Object    `json:"objects,omitempty"`
	Structures        []Structure `json:"structures,omitempty"`
	Removed           []int       `json:"removed,omitempty"`
	Fires             []Fire      `json:"fires"`
	Palms             []Point     `json:"palms,omitempty"`
	RemovedStructures []int       `json:"removed_structures,omitempty"`
	Dug               []Point     `json:"dug,omitempty"`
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
	d := WorldDelta{Agent: w.Agent, Clock: w.Clock, Weather: w.Weather(), Fires: w.fires()}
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
	return Result{Error: ErrBadArgs, Facts: []Fact{}, FX: []Effect{}, World: WorldDelta{Agent: w.Agent, Clock: w.Clock, Weather: w.Weather(), Fires: w.fires()}}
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
		radius = *call.Args.Radius
		if radius < LookMinRadius || radius > LookMaxRadius {
			return fail(ErrBadArgs)
		}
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

func walkTo(w *World, call Call) Result {
	to, ok := call.Args.point()
	if !ok || !w.InBounds(to.X, to.Y) {
		return fail(ErrBadArgs)
	}
	from := w.agentPoint()
	path, minutes, ok := w.Path(from, to)
	if !ok {
		return fail(ErrUnreachable)
	}
	w.Agent.X, w.Agent.Y = to.X, to.Y
	w.advance(minutes, false)
	w.revealAround(w.sight())
	facts := []Fact{at(Fact{Kind: FactWalked, N: len(path)}, to)}
	fx := []Effect{{Kind: FXWalk, From: &from, To: &to, Path: path}}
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
	var path []Point
	minutes := DropMinutes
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
		first, firstMinutes, ok := w.Path(from, atObject)
		if !ok {
			return fail(ErrUnreachable)
		}
		second, secondMinutes, ok := w.Path(atObject, to)
		if !ok {
			return fail(ErrUnreachable)
		}
		path = append(append([]Point{}, first...), second...)
		minutes = firstMinutes + PickUpMinutes + secondMinutes + DropMinutes
	} else {
		second, secondMinutes, ok := w.Path(from, to)
		if !ok {
			return fail(ErrUnreachable)
		}
		path = second
		minutes = secondMinutes + DropMinutes
	}
	w.Agent.X, w.Agent.Y = to.X, to.Y
	o.Carried = false
	o.Stack = 0
	o.X, o.Y = to.X, to.Y
	w.known[o.ID] = true
	cs.touch(o)
	w.advance(minutes, false)
	w.revealAround(w.sight())
	facts := []Fact{at(Fact{Kind: FactCarried, Object: o.ID, Type: o.Type, N: minutes}, to)}
	fx := []Effect{
		{Kind: FXWalk, Object: o.ID, Type: o.Type, From: &from, To: &to, Path: path},
		{Kind: FXDrop, Object: o.ID, Type: o.Type, To: &to},
	}
	return okResult(minutes, facts, fx)
}

func use(w *World, call Call, cs *changes) Result {
	id, ok := call.Args.object()
	if !ok {
		return fail(ErrBadArgs)
	}
	if id == LighterID {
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
	case o.Type == TypeAxe:
		return fellPalm(w, o, call.Args.TargetID, cs)
	case o.Type == TypeStone:
		tid, ok := call.Args.target()
		if !ok {
			return fail(ErrNoTarget)
		}
		t, ok := w.ObjectByID(tid)
		if !ok {
			return fail(ErrUnknownTarget)
		}
		if t.Type != TypeCoconut {
			return fail(ErrNoRecipe)
		}
		if !t.Carried && !w.inReach(t.X, t.Y) {
			return fail(ErrTooFar)
		}
		return openCoconut(w, t, cs)
	case isWood(o.Type) || o.Type == TypePalmFrond:
		if tid, ok := call.Args.target(); ok {
			t, ok := w.ObjectByID(tid)
			if !ok {
				return fail(ErrUnknownTarget)
			}
			if !t.Carried && !w.inReach(t.X, t.Y) {
				return fail(ErrTooFar)
			}
			if isWood(o.Type) == isWood(t.Type) {
				return fail(ErrNoRecipe)
			}
		}
		return buildShelter(w, cs)
	default:
		return fail(ErrNoRecipe)
	}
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
	w.env.touchPalms()
	facts := make([]Fact, 0, PalmFrondsFromFall+1)
	for i := 0; i < PalmFrondsFromFall; i++ {
		o := w.addObject(TypePalmFrond, p.X, p.Y)
		w.known[o.ID] = true
		cs.touch(o)
		facts = append(facts, at(Fact{Kind: FactFound, Object: o.ID, Type: TypePalmFrond}, p))
	}
	c := w.addObject(TypeCoconut, p.X, p.Y)
	w.known[c.ID] = true
	cs.touch(c)
	facts = append(facts, at(Fact{Kind: FactFound, Object: c.ID, Type: TypeCoconut}, p))
	w.advance(UseMinutes, false)
	fx := []Effect{{Kind: FXUse, Object: axe.ID, Type: TypeAxe, To: &p}}
	return okResult(UseMinutes, facts, fx)
}

// stoneInReach reports whether a stone can be used as a tool right now: the given object, a stone
// in the hand, a stone within reach, or a rock tile next to the agent.
func (w *World) stoneInReach(target *int) bool {
	if target != nil {
		t, ok := w.ObjectByID(*target)
		return ok && t.Type == TypeStone && (t.Carried || w.inReach(t.X, t.Y))
	}
	if len(w.materials(func(typ string) bool { return typ == TypeStone })) > 0 {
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
	if dx*dx+dy*dy > ThrowRange*ThrowRange {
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
	for _, c := range w.objectsAt(to.X, to.Y) {
		if c.Type == TypeCrab && !c.Stunned {
			c.Stunned = true
			cs.touch(c)
			facts = append(facts, at(Fact{Kind: FactCrabStunned, Object: c.ID, Type: c.Type}, to))
			break
		}
	}
	if w.hasPalm(to.X, to.Y) {
		if spot, ok := w.freeTileNear(to, TypeCoconut); ok {
			c := w.addObject(TypeCoconut, spot.X, spot.Y)
			w.known[c.ID] = true
			cs.touch(c)
			facts = append(facts, at(Fact{Kind: FactCoconutFell, Object: c.ID, Type: TypeCoconut}, spot))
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
	s.Burning = true
	cs.touchStructure(s)
	w.burnHutsNear(s.X, s.Y)
	w.advance(LightFireMinutes, false)
	p := Point{X: s.X, Y: s.Y}
	facts := []Fact{at(Fact{Kind: FactFireLit, Object: s.ID, Type: StructureCampfire, N: s.Fuel}, p)}
	fx := []Effect{{Kind: FXFire, Object: s.ID, Type: StructureCampfire, To: &p}}
	return okResult(LightFireMinutes, facts, fx)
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
	v := &w.Agent.Vitals
	v.Hunger = clampVital(v.Hunger + spec.Hunger)
	v.Thirst = clampVital(v.Thirst + spec.Thirst)
	w.removeObject(o)
	cs.remove(o)
	w.digest(o)
	w.advance(EatMinutes, false)
	facts := []Fact{{Kind: FactAte, Object: o.ID, Type: o.Type, N: int(spec.Hunger)}}
	fx := []Effect{{Kind: FXEat, Object: o.ID, Type: o.Type}}
	return okResult(EatMinutes, facts, fx)
}

func drink(w *World, call Call, cs *changes) Result {
	v := &w.Agent.Vitals
	// A bottle of rum from the wreck: the buzz and the long sleep that come with it.
	if id, ok := call.Args.object(); ok {
		o, found := w.ObjectByID(id)
		if !found {
			return fail(ErrUnknownObject)
		}
		if o.Type != TypeRum {
			return fail(ErrNotDrinkable)
		}
		if !o.Carried && !w.inReach(o.X, o.Y) {
			return fail(ErrTooFar)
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
	// A rain catcher within reach holds the rain it collected; drinking empties it.
	if s := w.rainCatcherInReach(); s != nil {
		s.Water = 0
		cs.touchStructure(s)
		v.Thirst = clampVital(v.Thirst + RainCatcherThirst)
		w.advance(DrinkMinutes, false)
		facts := []Fact{{Kind: FactDrank, Object: s.ID, Type: StructureRainCatcher, N: RainCatcherThirst}}
		return okResult(DrinkMinutes, facts, []Effect{{Kind: FXDrink, Object: s.ID, Type: StructureRainCatcher}})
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

// rainCatcherInReach returns a rain catcher with water that stands on the agent's tile or next to it.
func (w *World) rainCatcherInReach() *Structure {
	for _, s := range w.Structures {
		if s.Removed || s.Kind != StructureRainCatcher || s.Water < RainCatcherMinutes {
			continue
		}
		if w.inReach(s.X, s.Y) {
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
