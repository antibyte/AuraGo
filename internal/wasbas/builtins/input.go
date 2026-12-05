package builtins

import "aurago/internal/wasbas/host"

func inputBuiltins() []*Builtin {
	key, button, touch := arg("key", tI), arg("button", tI), arg("i", tI)
	pad := optArg("pad", tI, 1)
	out := []*Builtin{
		p3(fn("KeyDown", "input", "Returns True while the key is held down.", nil,
			ov(BindHost, "wb_in.key_down", tB, key))),
		p3(fn("KeyHit", "input", "Returns True once for each press of the key since the last KeyHit for it.", nil,
			ov(BindHost, "wb_in.key_hit", tB, key))),
		p3(fn("MouseX", "input", "Returns the pointer's x position in screen pixels.", nil,
			ov(BindHost, "wb_in.mouse_x", tI))),
		p3(fn("MouseY", "input", "Returns the pointer's y position in screen pixels.", nil,
			ov(BindHost, "wb_in.mouse_y", tI))),
		p3(fn("MouseZ", "input", "Returns the sum of mouse wheel steps (+1 down, -1 up).", nil,
			ov(BindHost, "wb_in.mouse_z", tI))),
		p3(fn("MouseDown", "input", "Returns True while a mouse button (1 left, 2 right, 3 middle) is held down.", nil,
			ov(BindHost, "wb_in.mouse_down", tB, button))),
		p3(fn("MouseHit", "input", "Returns True once for each press of a mouse button since the last MouseHit for it.", nil,
			ov(BindHost, "wb_in.mouse_hit", tB, button))),
		p3(fn("JoyCount", "input", "Returns the number of connected gamepads.", nil,
			ov(BindHost, "wb_in.joy_count", tI))),
		p3(fn("JoyDown", "input", "Returns True while a gamepad button (0-16) of pad 1-4 is held down.", nil,
			ov(BindHost, "wb_in.joy_down", tB, button, pad))),
		p3(fn("JoyAxis", "input", "Returns a gamepad axis (0-3) of pad 1-4 from -1 to 1.", nil,
			ov(BindHost, "wb_in.joy_axis", tD, arg("axis", tI), pad))),
		p3(fn("TouchCount", "input", "Returns the number of touches on the screen.", nil,
			ov(BindHost, "wb_in.touch_count", tI))),
		p3(fn("TouchX", "input", "Returns the x position of touch i (1 to TouchCount) in screen pixels.", nil,
			ov(BindHost, "wb_in.touch_x", tI, touch))),
		p3(fn("TouchY", "input", "Returns the y position of touch i (1 to TouchCount) in screen pixels.", nil,
			ov(BindHost, "wb_in.touch_y", tI, touch))),
	}
	// One Integer constant per row of the single Go key table (P3-14).
	for _, k := range host.Keys {
		out = append(out, p3(intConstant("KEY_"+k.Name, int64(k.Code), "input", "Key code of the "+k.Name+" key for KeyDown and KeyHit.")))
	}
	return out
}
