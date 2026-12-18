package builtins

// p3 marks a P3 media builtin (P3 Part 0 section 4.2).
func p3(b *Builtin) *Builtin {
	b.Phase = 3
	return b
}

// suspending marks a P3 builtin whose import suspends (Flip, LoadImage, LoadSound).
func suspending(b *Builtin) *Builtin {
	b.Suspends = true
	return p3(b)
}

func gfxBuiltins() []*Builtin {
	x, y, color := arg("x", tD), arg("y", tD), arg("color", tI)
	filled := optArg("filled", tB, -1)
	img := arg("img", tI)
	return []*Builtin{
		p3(sub("Screen", "graphics", "Opens the graphics screen at w x h pixels (16-2048 each) and clears it.", nil,
			hostErr("wb_gfx.screen", arg("w", tI), arg("h", tI)))),
		p3(fn("ScreenWidth", "graphics", "Returns the width of the graphics screen in pixels.", nil,
			ov(BindHost, "wb_gfx.screen_width", tI))),
		p3(fn("ScreenHeight", "graphics", "Returns the height of the graphics screen in pixels.", nil,
			ov(BindHost, "wb_gfx.screen_height", tI))),
		p3(sub("PSet", "graphics", "Sets the pixel at x, y to color.", nil,
			ov(BindHost, "wb_gfx.pset", tV, x, y, color))),
		p3(sub("Line", "graphics", "Draws a line from x1, y1 to x2, y2 in the current line width.", nil,
			ov(BindHost, "wb_gfx.line", tV, arg("x1", tD), arg("y1", tD), arg("x2", tD), arg("y2", tD), color))),
		p3(sub("Rect", "graphics", "Draws a w x h box with its top left at x, y; filled False draws the outline.", nil,
			ov(BindHost, "wb_gfx.rect", tV, x, y, arg("w", tD), arg("h", tD), color, filled))),
		p3(sub("Circle", "graphics", "Draws a circle of radius r around x, y; filled False draws the outline.", nil,
			ov(BindHost, "wb_gfx.circle", tV, x, y, arg("r", tD), color, filled))),
		p3(sub("Ellipse", "graphics", "Draws an ellipse with radii rx and ry around x, y; filled False draws the outline.", nil,
			ov(BindHost, "wb_gfx.ellipse", tV, x, y, arg("rx", tD), arg("ry", tD), color, filled))),
		p3(sub("Triangle", "graphics", "Draws the triangle x1, y1 / x2, y2 / x3, y3; filled False draws the outline.", nil,
			ov(BindHost, "wb_gfx.triangle", tV, arg("x1", tD), arg("y1", tD), arg("x2", tD), arg("y2", tD), arg("x3", tD), arg("y3", tD), color, filled))),
		p3(sub("LineWidth", "graphics", "Sets the width of lines and outlines in pixels (0.1-64).", nil,
			ov(BindHost, "wb_gfx.line_width", tV, arg("w", tD)))),
		p3(sub("SetAlpha", "graphics", "Sets the opacity of all later drawing (0-1).", nil,
			ov(BindHost, "wb_gfx.set_alpha", tV, arg("a", tD)))),
		p3(sub("SetBlend", "graphics", "Sets the blend mode of later drawing: 0 normal, 1 add, 2 multiply.", nil,
			hostErr("wb_gfx.set_blend", arg("mode", tI)))),
		p3(sub("TextSize", "graphics", "Sets the DrawText size in pixels (6-128, default 16).", nil,
			hostErr("wb_gfx.text_size", arg("px", tI)))),
		p3(sub("DrawText", "graphics", "Draws text with its top left at x, y.", nil,
			ov(BindHost, "wb_gfx.draw_text", tV, x, y, arg("text", tStr), optArg("color", tI, 0xFFFFFF)))),
		p3(sub("Camera", "graphics", "Shows world point x, y at the screen centre, scaled by zoom and turned by angle degrees.", nil,
			hostErr("wb_gfx.camera", x, y, optArgF("zoom", tD, 1), optArgF("angle", tD, 0)))),
		p3(sub("CameraOff", "graphics", "Turns the camera off, so coordinates are screen pixels again.", nil,
			ov(BindHost, "wb_gfx.camera_off", tV))),
		suspending(fn("LoadImage", "graphics", "Loads an image from the project's assets folder and returns its handle.", nil,
			withStmt(ov(BindHost, "wb_gfx.load_image", tI, arg("path", tStr))))),
		p3(fn("CreateImage", "graphics", "Creates a transparent w x h image (1-2048 each) and returns its handle.", nil,
			withStmt(ov(BindHost, "wb_gfx.create_image", tI, arg("w", tI), arg("h", tI))))),
		p3(sub("FreeImage", "graphics", "Frees an image; its handle becomes invalid.", nil,
			hostErr("wb_gfx.free_image", img))),
		p3(fn("ImageWidth", "graphics", "Returns the width of an image in pixels.", nil,
			withStmt(ov(BindHost, "wb_gfx.image_width", tI, img)))),
		p3(fn("ImageHeight", "graphics", "Returns the height of an image in pixels.", nil,
			withStmt(ov(BindHost, "wb_gfx.image_height", tI, img)))),
		p3(sub("SetFrames", "graphics", "Splits an image into frames of frameW x frameH pixels, row by row.", nil,
			hostErr("wb_gfx.set_frames", img, arg("frameW", tI), arg("frameH", tI)))),
		p3(sub("DrawImage", "graphics", "Draws a whole image with its top left at x, y. With width and height it draws the whole image scaled into the rectangle x, y, width, height.", nil,
			hostErr("wb_gfx.draw_image", img, x, y),
			hostErr("wb_gfx.draw_image_rect", img, x, y, arg("width", tD), arg("height", tD)))),
		p3(sub("DrawSprite", "graphics", "Draws one frame of an image centred on x, y, turned by angle degrees and scaled.", nil,
			hostErr("wb_gfx.draw_sprite", img, x, y, optArgF("angle", tD, 0), optArgF("scale", tD, 1), optArg("frame", tI, 0)))),
		p3(sub("SetPixel", "graphics", "Sets a pixel of an image; a negative color makes it transparent.", nil,
			hostErr("wb_gfx.set_pixel", img, arg("x", tI), arg("y", tI), color))),
		p3(fn("GetPixel", "graphics", "Returns the colour of an image pixel, or -1 when it is transparent or outside.", nil,
			withStmt(ov(BindHost, "wb_gfx.get_pixel", tI, img, arg("x", tI), arg("y", tI))))),
		suspending(sub("Flip", "graphics", "Shows the frame drawn so far and waits for the next one.", nil,
			ov(BindHost, "wb_gfx.flip", tV))),
		p3(sub("SetFPS", "graphics", "Limits Flip to n frames per second (0 = the display rate).", nil,
			hostErr("wb_gfx.set_fps", arg("n", tI)))),
		p3(fn("DeltaTime", "graphics", "Returns the seconds the last frame took (1/60 before the first Flip).", nil,
			ov(BindHost, "wb_gfx.delta_time", tD))),
		p3(fn("FixedStep", "graphics", "Returns True and uses up step seconds while enough frame time is saved up.", nil,
			withStmt(ov(BindHost, "wb_gfx.fixed_step", tB, arg("step", tD))))),
		p3(fn("Millisecs", "graphics", "Returns the milliseconds since the program started.", nil,
			ov(BindHost, "wb_gfx.millisecs", tI))),
		p3(fn("RGB", "graphics", "Returns the colour &HRRGGBB made of red, green and blue (0-255 each).", nil,
			ov(BindIntrinsic, "rgb", tI, arg("r", tI), arg("g", tI), arg("b", tI)))),
	}
}
