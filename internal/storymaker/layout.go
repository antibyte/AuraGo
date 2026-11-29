package storymaker

import (
	"fmt"
	"math"
)

// LayoutBox is a rectangle in fractions of the output frame: x, y, width, height. The player measures it at the hold frame
// of a scene, under the scene's camera.
type LayoutBox [4]float64

// LayoutActor is the box of one actor on stage.
type LayoutActor struct {
	ID  string    `json:"id"`
	Box LayoutBox `json:"box"`
}

// LayoutProp is the box of one shown prop. Hero is the first cue-bound prop of the scene, Back a prop behind the actors,
// Scale the scale it carries (1 when none).
type LayoutProp struct {
	ID    string    `json:"id"`
	Item  string    `json:"item"`
	Hero  bool      `json:"hero"`
	Back  bool      `json:"back"`
	Scale float64   `json:"scale"`
	Box   LayoutBox `json:"box"`
}

// LayoutText is the box of one shown text card.
type LayoutText struct {
	ID  string    `json:"id"`
	Box LayoutBox `json:"box"`
}

// LayoutBlock is the box of one explainer block (icon, diagram, chart, headline or list). Layout is the diagram layout, the chart
// type or the icon style, "" for a headline and a list. Label is the smallest label of the block as a share of the short side
// of the frame, 0 when it has no label.
type LayoutBlock struct {
	ID     string    `json:"id"`
	Kind   string    `json:"kind"`
	Layout string    `json:"layout"`
	Label  float64   `json:"label"`
	Box    LayoutBox `json:"box"`
}

// LayoutScene is the measured layout of one scene at its hold frame. A code scene (Code) has no actor, prop or text boxes,
// because its raw drawing is never measured; it carries the boxes of its explainer blocks and is listed so that stills, the
// contact sheet and the checks see its hold frame. Caption is the burned caption of that
// moment, nil when none is on screen. Missing counts boxes the player could not measure for lack of art. Static says that
// nothing on the stage changed between the first frame and the hold frame, apart from the idle cycle.
type LayoutScene struct {
	ID      string        `json:"id"`
	Index   int           `json:"index"`
	HoldS   float64       `json:"hold_s"`
	Actors  []LayoutActor `json:"actors"`
	Props   []LayoutProp  `json:"props"`
	Texts   []LayoutText  `json:"texts"`
	Blocks  []LayoutBlock `json:"blocks"`
	Caption *LayoutBox    `json:"caption"`
	Missing int           `json:"missing"`
	Static  bool          `json:"static"`
	Code    bool          `json:"code"`
	// Cut says the scene has camera cuts: its actor and prop boxes were measured under the wide window, not under the cut
	// shot at the hold frame.
	Cut bool `json:"cut,omitempty"`
}

// The thresholds of the layout findings, in fractions of the frame. They come from the geometry measured on 2026-11-09 and
// are checked on a real run (task E6): the two-line caption box covers 79.4 to 92 percent of the height in 16:9 and 1:1.
const (
	layoutFootStrip     = 0.12 // the lower part of an actor or prop box that counts as its foot or base
	layoutCaptionSlack  = 0.004
	layoutHeroMinHeight = 0.12 // a hero prop below this share of the frame height is too small
	layoutHeroTarget    = 0.20 // the share the fix text asks for
	layoutOutsideShare  = 0.25 // actors and props: this share of the box outside the frame is too much
	layoutTextOutside   = 0.01 // texts must lie inside the frame
	layoutZoneShare     = 0.02 // texts and the caption: this share of the box inside the safe zone is too much
	layoutOverlapShare  = 0.35 // of the smaller box
	layoutScaleMax      = 2.0  // the validated range of a beat scale

	layoutBlockMinHeight    = 0.10  // a block box below this share of the frame height is too small
	layoutBlockMinLabel     = 0.025 // a label below this share of the short side is too small
	layoutBlockCaptionShare = 0.02  // this share of a block box under the caption counts as covered
)

// LayoutOptions say which rules apply. CaptionRule is true for a composition v2 film with captions on in 16:9 or 1:1: the
// player does not lift the feet in 9:16, so the finding could never be cleared there. CaptionExempt lists the scenes (id ->
// true) whose camera the player does not make caption-safe: a close framing, a camera target or a camera beat. Their feet and
// bases may stand in the caption band, so the caption rule skips them. A medium framing is adjusted by the player and is not
// exempt.
//
// Aspect is the story's format aspect; it picks the safe zone of the text rules.
type LayoutOptions struct {
	CaptionRule   bool
	CaptionExempt map[string]bool
	Aspect        string
}

// LayoutZone is the safe zone of an aspect: fractions of the frame measured from each edge.
type LayoutZone struct{ Top, Right, Bottom, Left float64 }

// SafeZone returns the zone of an aspect; any value other than "9:16" gets the 5 % margin. The 9:16 numbers are the union of
// the TikTok, Reels and Shorts overlays. The player's caption layout (render.js captionLayout) repeats them.
func SafeZone(aspect string) LayoutZone {
	if aspect == "9:16" {
		return LayoutZone{Top: 0.115, Right: 0.130, Bottom: 0.219, Left: 0.056}
	}
	return LayoutZone{Top: 0.05, Right: 0.05, Bottom: 0.05, Left: 0.05}
}

// IssueLayout says whether a code is a finding of the layout run. Like the craft codes they are model-fixable and never
// block an outcome.
func IssueLayout(code string) bool {
	switch code {
	case CodeCaptionOverlap, CodePropTooSmall, CodeOffscreen, CodeActorPropOverlap, CodeSceneStatic, CodeScenesLookAlike, CodeBlockTooSmall:
		return true
	}
	return false
}

// LayoutIssues turns the measured boxes into findings: an actor foot or a prop base inside the caption band, a hero prop that
// is too small, a box outside the frame, an actor that hides a prop or a text, and a scene in which nothing changes. They are
// warnings with a fix that names the field and the range.
func LayoutIssues(scenes []LayoutScene, opts LayoutOptions) []Issue {
	var out []Issue
	for i := range scenes {
		sc := &scenes[i]
		path := jp("scenes", sc.Index)
		add := func(code, message, fix string) {
			out = append(out, Issue{Severity: SeverityWarning, SceneID: sc.ID, Path: path, Code: code, Message: message, Fix: fix})
		}
		if opts.CaptionRule && sc.Caption != nil && !sc.Code && !opts.CaptionExempt[sc.ID] {
			for _, a := range sc.Actors {
				if footInCaption(a.Box, *sc.Caption) {
					add(CodeCaptionOverlap, fmt.Sprintf("The caption covers the feet of %s in scene %s.", a.ID, sc.ID),
						`Move the actor to a base spot ("left", "center" or "right") with patch_scene and the whole actors list, or shorten the narration so the caption has one line. Or give the scene the camera framing "wide".`)
				}
			}
			for _, p := range sc.Props {
				if !p.Back && footInCaption(p.Box, *sc.Caption) {
					add(CodeCaptionOverlap, fmt.Sprintf("The caption covers the base of %s in scene %s.", p.ID, sc.ID),
						`Show the prop at a higher spot such as "board" or "center" with patch_scene and the whole beats list. Or give the scene the camera framing "wide".`)
				}
			}
		}
		for _, p := range sc.Props {
			if p.Hero && p.Box[3] < layoutHeroMinHeight {
				need := round1(max(p.Scale, 0.5) * layoutHeroTarget / max(p.Box[3], 0.01))
				message := fmt.Sprintf("The prop %s in scene %s is only %.0f percent of the frame height.", p.ID, sc.ID, p.Box[3]*100)
				if need > layoutScaleMax {
					// The scale range cannot reach the target: asking for scale 2 would never clear the finding.
					add(CodePropTooSmall, message,
						fmt.Sprintf(`Even scale 2 is not enough for %s. Show the prop at a nearer spot, lower on the stage (for example "center" or "right" instead of "board") with patch_scene and the whole beats list, or pick a bigger item with storymaker_catalog.`, p.Item))
					continue
				}
				add(CodePropTooSmall, message,
					fmt.Sprintf(`Make it bigger: send patch_scene with the whole beats list and "scale":%.1f on the show beat of %s (scale takes 0.5 to 2).`, need, p.Item))
			}
		}
		for _, a := range sc.Actors {
			if outsideShare(a.Box) > layoutOutsideShare {
				add(CodeOffscreen, fmt.Sprintf("%s is partly outside the frame in scene %s.", a.ID, sc.ID), `Move the actor to a spot inside the frame such as "left", "center" or "right".`)
			}
		}
		for _, p := range sc.Props {
			if outsideShare(p.Box) > layoutOutsideShare {
				add(CodeOffscreen, fmt.Sprintf("The prop %s is partly outside the frame in scene %s.", p.ID, sc.ID), `Show it at a spot inside the frame such as "center" or "right".`)
			}
		}
		zone := SafeZone(opts.Aspect)
		for _, tx := range sc.Texts {
			if outsideShare(tx.Box) <= layoutTextOutside && zoneShare(tx.Box, zone) > layoutZoneShare {
				add(CodeTextUnsafe, fmt.Sprintf("The text %s lies in the margin that platform overlays cover in scene %s.", tx.ID, sc.ID),
					`Show the text at "center" or "board", or shorten it, so it keeps clear of the frame edges.`)
			}
			if outsideShare(tx.Box) > layoutTextOutside {
				add(CodeTextOffframe, fmt.Sprintf("The text %s sticks out of the frame in scene %s.", tx.ID, sc.ID), `Shorten the text to five words or fewer, or show it at "center".`)
			}
		}
		if sc.Caption != nil && !sc.Code && zoneShare(*sc.Caption, zone) > layoutZoneShare {
			add(CodeTextUnsafe, fmt.Sprintf("The caption lies in the margin that platform overlays cover in scene %s.", sc.ID),
				`Shorten the narration of the scene so the caption has fewer lines.`)
		}
		blockFix := func(storyboard string) string {
			if sc.Code {
				return "Keep it inside api.safe(): change at in the source with put_code."
			}
			return storyboard
		}
		const blockAreas = `Show it at "full", "left", "right", "top" or "board" with patch_scene and the whole beats list.`
		for _, b := range sc.Blocks {
			if sc.Caption != nil && area(b.Box) > 0 && intersection(b.Box, *sc.Caption)/area(b.Box) > layoutBlockCaptionShare {
				add(CodeCaptionOverlap, fmt.Sprintf("The caption covers the block %s in scene %s.", b.ID, sc.ID), blockFix(blockAreas))
			}
			if outsideShare(b.Box) > layoutTextOutside {
				fix := blockFix(blockAreas)
				if sc.Cut && !sc.Code {
					fix += " Or cut to a wide shot while the block is shown."
				}
				add(CodeOffscreen, fmt.Sprintf("The block %s is partly outside the frame in scene %s.", b.ID, sc.ID), fix)
			}
			// A diagram or chart needs height to be read; a headline, list or icon is as short as its text, so only its label size counts.
			tallKind := b.Kind == "diagram" || b.Kind == "chart"
			if (tallKind && b.Box[3] < layoutBlockMinHeight) || (b.Label > 0 && b.Label < layoutBlockMinLabel) {
				add(CodeBlockTooSmall, fmt.Sprintf("The block %s is too small to read in scene %s.", b.ID, sc.ID),
					blockFix(`Show it at "full" or on a bigger area, or give it fewer nodes or shorter labels.`))
			}
			for _, a := range sc.Actors {
				if overlapShare(a.Box, b.Box) > layoutOverlapShare {
					add(CodeActorPropOverlap, fmt.Sprintf("%s hides the block %s in scene %s.", a.ID, b.ID, sc.ID), blockFix(blockAreas))
				}
			}
		}
		for _, a := range sc.Actors {
			for _, p := range sc.Props {
				if !p.Back && overlapShare(a.Box, p.Box) > layoutOverlapShare {
					add(CodeActorPropOverlap, fmt.Sprintf("%s hides the prop %s in scene %s.", a.ID, p.ID, sc.ID), `Show the prop on a spot next to the actor, for example "center" when the actor stands at "left".`)
				}
			}
			for _, tx := range sc.Texts {
				if overlapShare(a.Box, tx.Box) > layoutOverlapShare {
					add(CodeActorPropOverlap, fmt.Sprintf("%s hides the text %s in scene %s.", a.ID, tx.ID, sc.ID), `Show the text at "center" or "board", away from the actor.`)
				}
			}
		}
		if sc.Static && !sc.Code {
			add(CodeSceneStatic, fmt.Sprintf("Nothing shows, moves or changes in scene %s.", sc.ID),
				`Add a show beat with a prop and a gesture beat with "with":"prev" using patch_scene and the whole beats list.`)
		}
	}
	return out
}

func round1(v float64) float64 { return math.Round(v*10) / 10 }

// footInCaption is true when the lower strip of a box meets the caption box. The top of the caption gets a small slack.
func footInCaption(box, caption LayoutBox) bool {
	strip := LayoutBox{box[0], box[1] + box[3]*(1-layoutFootStrip), box[2], box[3] * layoutFootStrip}
	top := LayoutBox{caption[0], caption[1] + layoutCaptionSlack, caption[2], caption[3] - layoutCaptionSlack}
	return intersection(strip, top) > 0
}

func area(b LayoutBox) float64 { return max(0, b[2]) * max(0, b[3]) }

// intersection is the area of two boxes' overlap.
func intersection(a, b LayoutBox) float64 {
	w := min(a[0]+a[2], b[0]+b[2]) - max(a[0], b[0])
	h := min(a[1]+a[3], b[1]+b[3]) - max(a[1], b[1])
	if w <= 0 || h <= 0 {
		return 0
	}
	return w * h
}

// outsideShare is the share of a box's area outside the frame [0,1] x [0,1].
func outsideShare(b LayoutBox) float64 {
	if area(b) == 0 {
		return 0
	}
	return 1 - intersection(b, LayoutBox{0, 0, 1, 1})/area(b)
}

// zoneShare is the share of a box's area that lies inside the frame but within the safe zone's margins. The part outside the
// frame is not counted: it is text_offframe's business.
func zoneShare(b LayoutBox, z LayoutZone) float64 {
	if area(b) == 0 {
		return 0
	}
	safe := LayoutBox{z.Left, z.Top, 1 - z.Left - z.Right, 1 - z.Top - z.Bottom}
	return (intersection(b, LayoutBox{0, 0, 1, 1}) - intersection(b, safe)) / area(b)
}

// overlapShare is the overlap as a share of the smaller box.
func overlapShare(a, b LayoutBox) float64 {
	smaller := min(area(a), area(b))
	if smaller == 0 {
		return 0
	}
	return intersection(a, b) / smaller
}
