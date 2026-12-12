package builtins

func spriteBuiltins() []*Builtin {
	img := arg("image", tI)
	list := []*Builtin{
		fn("FrameWidth", "graphics", "Returns the width of one sprite frame in pixels.", nil,
			withStmt(ov(BindHost, "wb_gfx.frame_width", tI, img))),
		fn("FrameHeight", "graphics", "Returns the height of one sprite frame in pixels.", nil,
			withStmt(ov(BindHost, "wb_gfx.frame_height", tI, img))),
		fn("FrameCount", "graphics", "Counts complete frames of a sprite sheet.", nil,
			withStmt(ov(BindHost, "wb_gfx.frame_count", tI, img))),
		sub("DrawSpriteQuad", "graphics", "Maps a frame to four world corners in top-left, top-right, bottom-right, bottom-left order.", nil,
			hostErr("wb_gfx.draw_sprite_quad", img, arg("ax", tD), arg("ay", tD), arg("bx", tD), arg("by", tD),
				arg("cx", tD), arg("cy", tD), arg("dx", tD), arg("dy", tD), optArg("frame", tI, 0))),
	}
	for i, doc := range []string{
		"Liefert die Breite eines Sprite-Frames in Pixeln.",
		"Liefert die Höhe eines Sprite-Frames in Pixeln.",
		"Zählt die vollständigen Bilder eines Sprite-Bogens.",
		"Zeichnet einen Sprite-Frame auf vier Eckpunkte ab links oben im Uhrzeigersinn.",
	} {
		list[i].Phase, list[i].DocDE = 7, doc
	}
	return list
}
