package robinson

import (
	"fmt"
	"strings"
	"testing"
)

func TestMapOfAGeneratedIslandHasAxesLegendAndSize(t *testing.T) {
	w, err := Generate(5)
	if err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(w.Map(), "\n")
	if len(lines) != Height+3 {
		t.Fatalf("%d lines, want %d", len(lines), Height+3)
	}
	if len(lines[0]) != 5+Width || len(lines[1]) != 5+Width {
		t.Fatalf("axis rows: %q / %q", lines[0], lines[1])
	}
	for x := 0; x < Width; x++ {
		if lines[0][5+x] != byte('0'+x/10) || lines[1][5+x] != byte('0'+x%10) {
			t.Fatalf("axis at column %d: %q / %q", x, lines[0][5+x], lines[1][5+x])
		}
	}
	for y := 0; y < Height; y++ {
		row := lines[y+2]
		var got int
		if _, err := fmt.Sscanf(row[:5], "%3d", &got); err != nil || got != y {
			t.Fatalf("row %d has the label %q", y, row[:5])
		}
		if n := len([]rune(row[5:])); n != Width {
			t.Fatalf("row %d has %d cells", y, n)
		}
	}
	legend := lines[Height+2]
	if !strings.HasPrefix(legend, "legend:") {
		t.Fatalf("legend = %q", legend)
	}
	for _, sym := range []rune{SymDeepWater, SymShallowWater, SymSand, SymGrass, SymJungle, SymRock, SymCliff, SymSpring, SymPalm, SymCampfire, SymWoodPile, SymShelter, SymCairn, SymFire, SymAgent} {
		if !strings.ContainsRune(legend, sym) {
			t.Fatalf("the legend does not explain %q", sym)
		}
	}
	if got := lines[2+w.Agent.Y][5+w.Agent.X]; got != SymAgent {
		t.Fatalf("the agent's tile shows %q", got)
	}
	for _, p := range w.Palms {
		if got := lines[2+p.Y][5+p.X]; got != SymPalm {
			t.Fatalf("the palm at %d,%d shows %q", p.X, p.Y, got)
		}
	}
	if len(w.Palms) == 0 {
		t.Fatal("the island has no palms")
	}
}

func TestMapShowsTerrainAndStructures(t *testing.T) {
	w := testWorld(t)
	w.set(0, 0, DeepWater)
	w.set(1, 0, ShallowWater)
	w.set(2, 0, Grass)
	w.set(3, 0, Jungle)
	w.set(4, 0, Rock)
	w.set(5, 0, Cliff)
	w.set(6, 0, Spring)
	w.addStructure(StructureShelter, 10, 11)
	w.addStructure(StructureWoodPile, 11, 12)
	w.addStructure(StructureCampfire, 9, 12)
	w.addStructure(StructureCairn, 10, 13)
	lines := strings.Split(w.Map(), "\n")
	want := string([]rune{SymDeepWater, SymShallowWater, SymGrass, SymJungle, SymRock, SymCliff, SymSpring})
	if got := lines[2][5 : 5+len(want)]; got != want {
		t.Fatalf("first row = %q, want %q", got, want)
	}
	for _, c := range []struct {
		x, y int
		want byte
	}{
		{10, 11, SymShelter},
		{11, 12, SymWoodPile},
		{9, 12, SymCampfire},
		{10, 13, SymCairn},
		{10, 12, SymAgent},
	} {
		if got := lines[2+c.y][5+c.x]; got != c.want {
			t.Fatalf("tile %d,%d = %q, want %q", c.x, c.y, got, c.want)
		}
	}
}
