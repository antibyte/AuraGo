package storymaker

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// Drawing is a project-owned illustration on a 24-unit stage. The player
// accepts only bounded geometry and indexed pixels, never SVG markup or URLs.
type Drawing struct {
	ID     string      `json:"id"`
	Paths  []string    `json:"paths,omitempty"`
	Color  string      `json:"color,omitempty"`
	Fill   bool        `json:"fill,omitempty"`
	Motion [][]float64 `json:"motion,omitempty"`
	Pixels []string    `json:"pixels,omitempty"`
	Colors []string    `json:"colors,omitempty"`
}

var drawingID = regexp.MustCompile(`^icon\.project-[a-z0-9-]{1,40}$`)
var drawingColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
var drawingCoord = regexp.MustCompile(`^[0-9]{1,2}(\.[0-9]{1,3})?$`)

func validDrawingPath(path string) bool {
	if len(path) > 512 {
		return false
	}
	parts := strings.Fields(path)
	if len(parts) < 6 || parts[0] != "M" {
		return false
	}
	for len(parts) > 0 {
		n, ok := map[string]int{"M": 2, "L": 2, "Q": 4, "C": 6, "Z": 0}[parts[0]]
		if !ok || len(parts) <= n {
			return false
		}
		for _, token := range parts[1 : n+1] {
			if !drawingCoord.MatchString(token) {
				return false
			}
			value, _ := strconv.ParseFloat(token, 64)
			if value > 24 {
				return false
			}
		}
		parts = parts[n+1:]
	}
	return true
}

func (d Drawing) valid() bool {
	if !drawingID.MatchString(d.ID) || len(d.Paths) > 12 || len(d.Motion) > 8 || len(d.Colors) > 16 || len(d.Pixels) > 48 || len(d.Paths)+len(d.Pixels) == 0 {
		return false
	}
	if d.Color != "" && !drawingColor.MatchString(d.Color) {
		return false
	}
	for _, path := range d.Paths {
		if !validDrawingPath(path) {
			return false
		}
	}
	for _, pt := range d.Motion {
		if len(pt) != 2 || pt[0] < -6 || pt[0] > 6 || pt[1] < -6 || pt[1] > 6 {
			return false
		}
	}
	for _, col := range d.Colors {
		if !drawingColor.MatchString(col) {
			return false
		}
	}
	for _, row := range d.Pixels {
		if len(row) != len(d.Pixels) {
			return false
		}
		for _, ch := range row {
			if ch != '.' && !strings.ContainsRune("0123456789abcdef"[:len(d.Colors)], ch) {
				return false
			}
		}
	}
	return true
}

func (v *validator) drawings() {
	if len(v.s.Drawings) > 24 {
		v.errorf(CodeLimitExceeded, "/drawings", "At most 24 project drawings.", "Reuse existing drawings.")
		return
	}
	seen := map[string]bool{}
	for i, d := range v.s.Drawings {
		if seen[d.ID] || !d.valid() {
			v.errorf(CodeInvalidValue, jp("drawings", i), "Invalid or duplicate project drawing.", "Use unique icon.project- IDs and absolute M L Q C Z paths on a 24-unit grid.")
		}
		seen[d.ID] = true
	}
}

func usesDrawing(sc *Scene, id string) bool {
	for _, b := range sc.Beats {
		if b.Icon == id {
			return true
		}
		if b.Diagram != nil {
			for _, node := range b.Diagram.Nodes {
				if node.Icon == id {
					return true
				}
			}
		}
	}
	return false
}

func init() { registerStudioOp(ToolStory, "put_drawing", studioPutDrawing) }

func studioPutDrawing(ctx context.Context, s *Studio, args map[string]any) StudioResult {
	data, _ := args["data"].(map[string]any)
	source, _ := data["source"].(string)
	var d Drawing
	if len(source) > StudioCodeBytes || json.Unmarshal([]byte(source), &d) != nil || !d.valid() {
		return studioRefused("invalid_data", "A drawing needs a valid project ID and bounded paths or pixels.", "Send data.source as JSON text, for example "+`{"id":"icon.project-key","paths":["M 4 8 L 20 8 L 20 12"],"color":"#b87333"}`)
	}
	story, tag, err := s.loadStory(ctx)
	if err != nil {
		return studioFailed()
	}
	if res, bad := studioRevMismatch(args, story, tag); bad {
		return res
	}
	index := -1
	for i, old := range story.Drawings {
		if old.ID == d.ID {
			index = i
			break
		}
	}
	if index >= 0 {
		if s.phase != PhaseRevise || studioArgString(args, "expected_rev") == "" {
			return studioRefused("rev_mismatch", "This drawing is already used by the project.", "Only revise may update it. Read get_plan and supply its story rev.")
		}
		story.Drawings[index] = d
	} else {
		if len(story.Drawings) >= 24 {
			return studioRefused("invalid_data", "The drawing library is full.", "Reuse a project drawing.")
		}
		story.Drawings = append(story.Drawings, d)
	}
	rev, err := s.saveStory(ctx, story, tag)
	if err != nil {
		return studioSaveFailed(err)
	}
	s.checkClean = false
	s.edits = append(s.edits, "put_drawing "+d.ID)
	return studioOK(map[string]any{"rev": studioRev(rev), "id": d.ID, "next_action": fmt.Sprintf("Use %s as the icon in a show beat or diagram node. Use entry draw for motion.", d.ID)})
}
