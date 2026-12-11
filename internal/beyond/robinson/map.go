package robinson

import (
	"fmt"
	"strings"
)

// Symbols of the ASCII map.
const (
	SymDeepWater    = '~'
	SymShallowWater = ','
	SymSand         = 's'
	SymGrass        = 'g'
	SymJungle       = 'j'
	SymRock         = 'r'
	SymCliff        = '#'
	SymSpring       = '*'
	SymMountain     = '^'
	SymPalm         = 'P'
	SymCampfire     = 'F'
	SymWoodPile     = 'W'
	SymShelter      = 'H'
	SymHut          = 'h'
	SymCairn        = 'C'
	SymFishTrap     = 'T'
	SymGarden       = 'G'
	SymStill        = 'S'
	SymHammock      = 'M'
	SymCatcher      = 'R'
	SymWreck        = 'w'
	SymFire         = '!'
	SymAgent        = 'A'
)

// terrainSymbols holds the symbol of every terrain.
var terrainSymbols = [...]rune{
	DeepWater:    SymDeepWater,
	ShallowWater: SymShallowWater,
	Sand:         SymSand,
	Grass:        SymGrass,
	Jungle:       SymJungle,
	Rock:         SymRock,
	Cliff:        SymCliff,
	Spring:       SymSpring,
	Mountain:     SymMountain,
}

func terrainSymbol(t Terrain) rune {
	if int(t) < len(terrainSymbols) {
		return terrainSymbols[t]
	}
	return '?'
}

func structureSymbol(kind string) rune {
	switch kind {
	case StructureCampfire:
		return SymCampfire
	case StructureWoodPile:
		return SymWoodPile
	case StructureShelter:
		return SymShelter
	case StructureHut:
		return SymHut
	case StructureCairn:
		return SymCairn
	case StructureFishTrap:
		return SymFishTrap
	case StructureGarden:
		return SymGarden
	case StructureStill:
		return SymStill
	case StructureHammock:
		return SymHammock
	case StructureRainCatcher:
		return SymCatcher
	case StructureWreck:
		return SymWreck
	default:
		return '?'
	}
}

// Legend explains the symbols of the map.
func Legend() string {
	return "legend: ~ deep water (impassable) | , shallow water (slow) | s sand | g grass | j jungle (slow) | " +
		"r rock (slow) | # cliff (impassable) | * spring (fresh water) | ^ mountain (slow) | P palm | F campfire | " +
		"W wood pile | H shelter | h hut | C cairn | T fish trap | G garden | S solar still | M hammock | R rain catcher | w shipwreck | ! burning tile | A you"
}

// Map renders the island as an ASCII map with axes and a legend. Objects are not drawn; the prompt
// lists them separately.
func (w *World) Map() string {
	rows := make([][]rune, Height)
	for y := 0; y < Height; y++ {
		row := make([]rune, Width)
		for x := 0; x < Width; x++ {
			row[x] = terrainSymbol(w.At(x, y))
		}
		rows[y] = row
	}
	for _, p := range w.Palms {
		if w.InBounds(p.X, p.Y) {
			rows[p.Y][p.X] = SymPalm
		}
	}
	for _, s := range w.Structures {
		if !s.Removed && w.InBounds(s.X, s.Y) {
			rows[s.Y][s.X] = structureSymbol(s.Kind)
		}
	}
	for _, f := range w.Fires {
		if w.InBounds(f.X, f.Y) {
			rows[f.Y][f.X] = SymFire
		}
	}
	if w.InBounds(w.Agent.X, w.Agent.Y) {
		rows[w.Agent.Y][w.Agent.X] = SymAgent
	}

	var b strings.Builder
	b.WriteString("     ")
	for x := 0; x < Width; x++ {
		b.WriteRune(rune('0' + x/10))
	}
	b.WriteString("\n     ")
	for x := 0; x < Width; x++ {
		b.WriteRune(rune('0' + x%10))
	}
	b.WriteString("\n")
	for y := 0; y < Height; y++ {
		fmt.Fprintf(&b, "%3d  ", y)
		b.WriteString(string(rows[y]))
		b.WriteString("\n")
	}
	b.WriteString(Legend())
	return b.String()
}
