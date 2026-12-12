package builtins

func guiBuiltins() []*Builtin {
	name, prop := arg("name", tStr), arg("property", tStr)
	list := []*Builtin{
		sub("GuiAdd", "gui", "Creates a named form or control in client pixels.", nil,
			hostErr("wb_gui.add", arg("kind", tStr), name, arg("caption", tStr), arg("left", tI), arg("top", tI), arg("width", tI), arg("height", tI))),
		sub("GuiSet", "gui", "Sets a control property. Use strings for values, including numbers.", nil,
			hostErr("wb_gui.set", name, prop, arg("value", tStr))),
		fn("GuiGet", "gui", "Reads a control property as a string. Unknown properties return an empty string.", nil,
			ov(BindHost, "wb_gui.get", tStr, name, prop)),
		fn("GuiEvent", "gui", "Takes one pending event such as Command1_Click, or an empty string. Yield with Sleep or Flip.", nil,
			ov(BindHost, "wb_gui.event", tStr)),
	}
	for i, doc := range []string{
		"Erzeugt ein Formular oder Steuerelement mit Position und Größe in Pixeln.",
		"Setzt eine Eigenschaft. Übergib auch Zahlen als Zeichenfolge.",
		"Liest eine Eigenschaft als Zeichenfolge. Unbekannte Eigenschaften liefern eine leere Zeichenfolge.",
		"Liefert das nächste Ereignis wie Command1_Click oder eine leere Zeichenfolge. Gib mit Sleep oder Flip Zeit frei.",
	} {
		list[i].Phase, list[i].DocDE = 7, doc
	}
	return list
}
