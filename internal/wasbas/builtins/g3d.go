package builtins

import "aurago/internal/wasbas/types"

// p6 marks a P6 builtin (P6 Part 0 section 5) and sets its German doc.
func p6(b *Builtin, docDE string) *Builtin {
	b.Phase = 6
	b.DocDE = docDE
	return b
}

// p6s is p6 for a builtin whose import suspends (LoadMesh, LoadTexture).
func p6s(b *Builtin, docDE string) *Builtin {
	b.Suspends = true
	return p6(b, docDE)
}

// optArgS is optArg for a String default.
func optArgS(name, def string) Param {
	return Param{Name: name, Type: tStr, Optional: true, Default: &types.ConstValue{Type: tStr, S: def}}
}

// g3dOv is the overload of a wb_g3d row with a statement id; g3dRaw is the
// overload of a row without one.
func g3dOv(name string, result types.Type, params ...Param) Overload {
	return withStmt(ov(BindHost, "wb_g3d."+name, result, params...))
}

func g3dRaw(name string, result types.Type, params ...Param) Overload {
	return ov(BindHost, "wb_g3d."+name, result, params...)
}

func animationBuiltins() []*Builtin {
	e := arg("entity", tI)
	list := []*Builtin{
		fn("AnimationName", "3d", "Returns the name of a zero-based model clip or an empty string.", nil,
			g3dOv("animation_name", tStr, e, arg("clip", tI))),
		sub("PlayAnimation", "3d", "Starts a named model clip once or in a loop. A negative speed plays backwards.", nil,
			g3dOv("play_animation", tV, e, arg("name", tStr), optArgF("speed", tD, 1), optArg("looping", tB, -1))),
		fn("AnimationPlaying", "3d", "Reports whether the model's animation is advancing.", nil,
			g3dOv("animation_playing", tB, e)),
	}
	for i, doc := range []string{
		"Liefert den Namen eines Modellclips ab Index 0 oder eine leere Zeichenkette.",
		"Startet einen Modellclip per Name einmal oder in Schleife. Eine negative Geschwindigkeit spielt rückwärts.",
		"Gibt an, ob die Animation des Modells gerade läuft.",
	} {
		list[i].Phase, list[i].DocDE = 7, doc
	}
	return list
}

// g3dBuiltins are the 3D builtins of P6 Part 0 section 5.1 (rows 93-175), in
// row order.
func g3dBuiltins() []*Builtin {
	e, cam, mesh := arg("entity", tI), arg("camera", tI), arg("mesh", tI)
	x, y, z := arg("x", tD), arg("y", tD), arg("z", tD)
	color, on := arg("color", tI), arg("on", tB)
	global, segments := optArg("global", tB, 0), optArg("segments", tI, 24)
	tex, light, em := arg("texture", tI), arg("light", tI), arg("emitter", tI)
	pitch, yaw, roll := arg("pitch", tD), arg("yaw", tD), arg("roll", tD)
	return []*Builtin{
		// World (rows 93-103).
		p6(sub("RenderWorld", "3d", "Draws the 3D world through a camera; camera 0 uses the newest camera.", nil,
			g3dOv("render_world", tV, optArg("camera", tI, 0))), "Zeichnet die 3D-Welt durch eine Kamera; Kamera 0 nimmt die neueste Kamera."),
		p6(sub("WorldClearColor", "3d", "Sets the background colour of the 3D world.", nil,
			g3dRaw("clear_color", tV, color)), "Setzt die Hintergrundfarbe der 3D-Welt."),
		p6(sub("WorldFog", "3d", "Fades the world into color between near and far metres; far 0 turns the fog off.", nil,
			g3dOv("fog", tV, color, arg("near", tD), arg("far", tD))), "Lässt die Welt zwischen near und far Metern in color verblassen; far 0 schaltet den Nebel aus."),
		p6(sub("WorldFogDensity", "3d", "Fades the world into color with exponential fog of the given density; 0 turns it off.", nil,
			g3dOv("fog_density", tV, color, arg("density", tD))), "Lässt die Welt mit exponentiellem Nebel der Dichte density in color verblassen; 0 schaltet ihn aus."),
		p6(sub("WorldSky", "3d", "Shows a gradient sky from the top over the horizon to the ground colour.", nil,
			g3dRaw("sky", tV, arg("top", tI), arg("horizon", tI), arg("ground", tI))), "Zeigt einen Verlaufshimmel von der Zenit- über die Horizont- bis zur Bodenfarbe."),
		p6(sub("WorldSun", "3d", "Shows a physical sky with the sun at elevation and azimuth degrees; turbidity 1-20 makes it hazier.", nil,
			g3dOv("sun", tV, arg("elevation", tD), arg("azimuth", tD), optArgF("turbidity", tD, 2))), "Zeigt einen physikalischen Himmel mit der Sonne bei elevation und azimuth Grad; turbidity 1-20 macht ihn dunstiger."),
		p6(sub("WorldEnvironment", "3d", "Sets how strongly the sky lights the world (0 or more).", nil,
			g3dOv("environment", tV, arg("intensity", tD))), "Setzt, wie stark der Himmel die Welt beleuchtet (0 oder mehr)."),
		p6(sub("WorldShadows", "3d", "Turns shadow maps on or off.", nil,
			g3dRaw("shadows", tV, on)), "Schaltet den Schattenwurf ein oder aus."),
		p6(sub("WorldExposure", "3d", "Sets the exposure of the tone mapping (above 0, default 1).", nil,
			g3dOv("exposure", tV, arg("exposure", tD))), "Setzt die Belichtung des Tone-Mappings (über 0, Standard 1)."),
		p6(sub("WorldBloom", "3d", "Makes bright parts glow; strength 0 turns bloom off and radius is 0-1.", nil,
			g3dOv("bloom", tV, arg("strength", tD), arg("radius", tD), arg("threshold", tD))), "Lässt helle Stellen leuchten; strength 0 schaltet Bloom aus, radius liegt bei 0-1."),
		p6(sub("ClearWorld", "3d", "Frees every entity and texture of the 3D world.", nil,
			g3dRaw("clear_world", tV)), "Gibt alle Entities und Texturen der 3D-Welt frei."),
		// Cameras, picking and projection (rows 104-115).
		p6(fn("CreateCamera", "3d", "Creates a perspective camera with a vertical view of fov degrees and returns its handle.", nil,
			g3dOv("create_camera", tI, optArgF("fov", tD, 60))), "Erzeugt eine Perspektivkamera mit fov Grad vertikalem Blickwinkel und gibt ihr Handle zurück."),
		p6(sub("CameraFOV", "3d", "Sets the vertical field of view of a camera (1-179 degrees).", nil,
			g3dOv("camera_fov", tV, cam, arg("fov", tD))), "Setzt den vertikalen Blickwinkel einer Kamera (1-179 Grad)."),
		p6(sub("CameraRange", "3d", "Sets the nearest and the farthest distance a camera draws.", nil,
			g3dOv("camera_range", tV, cam, arg("near", tD), arg("far", tD))), "Setzt den kleinsten und den größten Abstand, den eine Kamera zeichnet."),
		p6(sub("CameraOrtho", "3d", "Makes a camera orthographic with a view height of height metres; 0 makes it perspective again.", nil,
			g3dOv("camera_ortho", tV, cam, arg("height", tD))), "Macht eine Kamera orthografisch mit height Metern Bildhöhe; 0 macht sie wieder perspektivisch."),
		p6(fn("CameraPick", "3d", "Returns the entity under screen pixel x, y as a camera sees it, or 0.", nil,
			g3dOv("camera_pick", tI, cam, x, y)), "Gibt die Entity unter dem Bildschirmpunkt x, y aus Sicht einer Kamera zurück, sonst 0."),
		p6(fn("PickedEntity", "3d", "Returns the entity of the last CameraPick, or 0.", nil,
			g3dRaw("picked_entity", tI)), "Gibt die Entity des letzten CameraPick zurück, sonst 0."),
		p6(fn("PickedX", "3d", "Returns the world x of the point the last CameraPick hit.", nil,
			g3dRaw("picked_x", tD)), "Gibt die Welt-x-Koordinate des Punkts zurück, den der letzte CameraPick traf."),
		p6(fn("PickedY", "3d", "Returns the world y of the point the last CameraPick hit.", nil,
			g3dRaw("picked_y", tD)), "Gibt die Welt-y-Koordinate des Punkts zurück, den der letzte CameraPick traf."),
		p6(fn("PickedZ", "3d", "Returns the world z of the point the last CameraPick hit.", nil,
			g3dRaw("picked_z", tD)), "Gibt die Welt-z-Koordinate des Punkts zurück, den der letzte CameraPick traf."),
		p6(sub("CameraProject", "3d", "Projects the world point x, y, z onto the screen for ProjectedX and ProjectedY.", nil,
			g3dOv("camera_project", tV, cam, x, y, z)), "Projiziert den Weltpunkt x, y, z für ProjectedX und ProjectedY auf den Bildschirm."),
		p6(fn("ProjectedX", "3d", "Returns the screen x of the last CameraProject, or -1 when the point was behind the camera.", nil,
			g3dRaw("projected_x", tD)), "Gibt die Bildschirm-x-Koordinate des letzten CameraProject zurück, -1 für einen Punkt hinter der Kamera."),
		p6(fn("ProjectedY", "3d", "Returns the screen y of the last CameraProject, or -1 when the point was behind the camera.", nil,
			g3dRaw("projected_y", tD)), "Gibt die Bildschirm-y-Koordinate des letzten CameraProject zurück, -1 für einen Punkt hinter der Kamera."),
		// Primitives, built meshes, models (rows 116-130).
		p6(fn("CreatePivot", "3d", "Creates an empty entity that groups and moves other entities.", nil,
			g3dOv("create_pivot", tI)), "Erzeugt eine leere Entity, die andere Entities gruppiert und bewegt."),
		p6(fn("CreateCube", "3d", "Creates a cube with 1 m sides and returns its handle.", nil,
			g3dOv("create_cube", tI)), "Erzeugt einen Würfel mit 1 m Kantenlänge und gibt sein Handle zurück."),
		p6(fn("CreateSphere", "3d", "Creates a sphere 1 m across from segments segments (3-128).", nil,
			g3dOv("create_sphere", tI, segments)), "Erzeugt eine Kugel mit 1 m Durchmesser aus segments Segmenten (3-128)."),
		p6(fn("CreateCylinder", "3d", "Creates a cylinder 1 m high and 1 m across from segments segments (3-128).", nil,
			g3dOv("create_cylinder", tI, segments)), "Erzeugt einen Zylinder, 1 m hoch und 1 m breit, aus segments Segmenten (3-128)."),
		p6(fn("CreateCone", "3d", "Creates a cone 1 m high with a base 1 m across from segments segments (3-128).", nil,
			g3dOv("create_cone", tI, segments)), "Erzeugt einen Kegel, 1 m hoch mit 1 m breiter Grundfläche, aus segments Segmenten (3-128)."),
		p6(fn("CreatePlane", "3d", "Creates a 1 x 1 m plane in XZ facing up, with divisions squares per side.", nil,
			g3dOv("create_plane", tI, optArg("divisions", tI, 1))), "Erzeugt eine nach oben weisende 1 x 1 m große Fläche in XZ mit divisions Feldern pro Seite."),
		p6(fn("CreateTorus", "3d", "Creates a ring 1 m across whose tube is thickness (0-1) of the ring radius.", nil,
			g3dOv("create_torus", tI, optArgF("thickness", tD, 0.25), optArg("segments", tI, 32))), "Erzeugt einen Ring mit 1 m Durchmesser, dessen Rohr thickness (0-1) des Ringradius dick ist."),
		p6(fn("CreateMesh", "3d", "Creates an empty mesh for AddVertex and AddTriangle.", nil,
			g3dOv("create_mesh", tI)), "Erzeugt ein leeres Mesh für AddVertex und AddTriangle."),
		p6(fn("AddVertex", "3d", "Adds a vertex with texture coordinates u, v to a CreateMesh mesh and returns its index.", nil,
			g3dOv("add_vertex", tI, mesh, x, y, z, optArgF("u", tD, 0), optArgF("v", tD, 0))), "Fügt einem CreateMesh-Mesh einen Eckpunkt mit den Texturkoordinaten u, v hinzu und gibt seinen Index zurück."),
		p6(sub("AddTriangle", "3d", "Adds a triangle of three vertex indexes to a CreateMesh mesh.", nil,
			g3dOv("add_triangle", tV, mesh, arg("a", tI), arg("b", tI), arg("c", tI))), "Fügt einem CreateMesh-Mesh ein Dreieck aus drei Eckpunkt-Indizes hinzu."),
		p6(sub("VertexColor", "3d", "Sets the colour of one vertex of a CreateMesh mesh.", nil,
			g3dOv("vertex_color", tV, mesh, arg("index", tI), color)), "Setzt die Farbe eines Eckpunkts eines CreateMesh-Meshes."),
		p6s(fn("LoadMesh", "3d", "Loads a glb, gltf, obj or stl model from the project's assets folder and returns its handle.", nil,
			g3dOv("load_mesh", tI, arg("path", tStr))), "Lädt ein glb-, gltf-, obj- oder stl-Modell aus dem Asset-Ordner des Projekts und gibt sein Handle zurück."),
		p6(fn("FindChild", "3d", "Returns the handle of the named node below an entity, or of an empty child when no node has that name; never 0.", nil,
			g3dOv("find_child", tI, e, arg("name", tStr))), "Gibt das Handle des benannten Knotens unterhalb einer Entity zurück, sonst ein leeres Kind; nie 0."),
		p6(fn("CopyEntity", "3d", "Copies an entity with its children and returns the handle of the new top-level entity.", nil,
			g3dOv("copy_entity", tI, e)), "Kopiert eine Entity samt Kindern und gibt das Handle der neuen Entity auf oberster Ebene zurück."),
		p6(sub("FreeEntity", "3d", "Frees an entity with everything below it, its body and its looping sounds.", nil,
			g3dOv("free_entity", tV, e)), "Gibt eine Entity mit allem darunter, ihrem Körper und ihren Endlosklängen frei."),
		// Transforms (rows 131-148).
		p6(sub("PositionEntity", "3d", "Places an entity at x, y, z in its parent's space, or in the world when global is True.", nil,
			g3dOv("position_entity", tV, e, x, y, z, global)), "Setzt eine Entity im Raum ihres Elternteils auf x, y, z, mit global True in der Welt."),
		p6(sub("MoveEntity", "3d", "Moves an entity along its own axes.", nil,
			g3dOv("move_entity", tV, e, x, y, z)), "Bewegt eine Entity entlang ihrer eigenen Achsen."),
		p6(sub("TranslateEntity", "3d", "Moves an entity along its parent's axes.", nil,
			g3dOv("translate_entity", tV, e, x, y, z)), "Bewegt eine Entity entlang der Achsen ihres Elternteils."),
		p6(sub("RotateEntity", "3d", "Sets the rotation of an entity to pitch, yaw and roll degrees.", nil,
			g3dOv("rotate_entity", tV, e, pitch, yaw, roll)), "Setzt die Drehung einer Entity auf pitch, yaw und roll Grad."),
		p6(sub("TurnEntity", "3d", "Turns an entity by pitch, yaw and roll degrees from its current rotation.", nil,
			g3dOv("turn_entity", tV, e, pitch, yaw, roll)), "Dreht eine Entity von ihrer jetzigen Drehung aus um pitch, yaw und roll Grad weiter."),
		p6(sub("ScaleEntity", "3d", "Sets the scale of an entity along x, y and z.", nil,
			g3dOv("scale_entity", tV, e, x, y, z)), "Setzt die Skalierung einer Entity entlang x, y und z."),
		p6(sub("PointEntity", "3d", "Turns an entity so that its front (-Z) faces another entity.", nil,
			g3dOv("point_entity", tV, e, arg("target", tI))), "Dreht eine Entity so, dass ihre Vorderseite (-Z) zu einer anderen Entity zeigt."),
		p6(sub("LookAt", "3d", "Turns an entity so that its front (-Z) faces the world point x, y, z.", nil,
			g3dOv("look_at", tV, e, x, y, z)), "Dreht eine Entity so, dass ihre Vorderseite (-Z) zum Weltpunkt x, y, z zeigt."),
		p6(sub("EntityParent", "3d", "Attaches an entity to a parent (0 = the world); keepWorld keeps its place in the world.", nil,
			g3dOv("entity_parent", tV, e, arg("parent", tI), optArg("keepWorld", tB, -1))), "Hängt eine Entity an ein Elternteil (0 = die Welt); keepWorld behält ihren Platz in der Welt."),
		p6(sub("ShowEntity", "3d", "Shows a hidden entity again.", nil,
			g3dOv("show_entity", tV, e)), "Zeigt eine versteckte Entity wieder an."),
		p6(sub("HideEntity", "3d", "Hides an entity and everything below it.", nil,
			g3dOv("hide_entity", tV, e)), "Versteckt eine Entity und alles darunter."),
		p6(fn("EntityX", "3d", "Returns the x position of an entity, in the world when global is True.", nil,
			g3dOv("entity_x", tD, e, global)), "Gibt die x-Position einer Entity zurück, mit global True in der Welt."),
		p6(fn("EntityY", "3d", "Returns the y position of an entity, in the world when global is True.", nil,
			g3dOv("entity_y", tD, e, global)), "Gibt die y-Position einer Entity zurück, mit global True in der Welt."),
		p6(fn("EntityZ", "3d", "Returns the z position of an entity, in the world when global is True.", nil,
			g3dOv("entity_z", tD, e, global)), "Gibt die z-Position einer Entity zurück, mit global True in der Welt."),
		p6(fn("EntityPitch", "3d", "Returns the pitch of an entity in degrees.", nil,
			g3dOv("entity_pitch", tD, e)), "Gibt den Nickwinkel einer Entity in Grad zurück."),
		p6(fn("EntityYaw", "3d", "Returns the yaw of an entity in degrees.", nil,
			g3dOv("entity_yaw", tD, e)), "Gibt den Gierwinkel einer Entity in Grad zurück."),
		p6(fn("EntityRoll", "3d", "Returns the roll of an entity in degrees.", nil,
			g3dOv("entity_roll", tD, e)), "Gibt den Rollwinkel einer Entity in Grad zurück."),
		p6(fn("EntityDistance", "3d", "Returns the distance between two entities in the world.", nil,
			g3dOv("entity_distance", tD, arg("a", tI), arg("b", tI))), "Gibt den Abstand zweier Entities in der Welt zurück."),
		// Look (rows 149-157).
		p6(sub("EntityPickable", "3d", "Sets whether CameraPick can hit an entity.", nil,
			g3dOv("entity_pickable", tV, e, on)), "Legt fest, ob CameraPick eine Entity treffen kann."),
		p6(sub("EntityColor", "3d", "Sets the colour of an entity and of every mesh below it.", nil,
			g3dOv("entity_color", tV, e, color)), "Setzt die Farbe einer Entity und aller Meshes darunter."),
		p6(sub("EntityPBR", "3d", "Sets how metallic and how rough an entity looks (0-1 each).", nil,
			g3dOv("entity_pbr", tV, e, arg("metalness", tD), arg("roughness", tD))), "Setzt, wie metallisch und wie rau eine Entity wirkt (je 0-1)."),
		p6(sub("EntityEmissive", "3d", "Makes an entity glow in color with the given intensity.", nil,
			g3dOv("entity_emissive", tV, e, color, optArgF("intensity", tD, 1))), "Lässt eine Entity in color mit der Stärke intensity leuchten."),
		p6(sub("EntityAlpha", "3d", "Sets the opacity of an entity (0-1).", nil,
			g3dOv("entity_alpha", tV, e, arg("alpha", tD))), "Setzt die Deckkraft einer Entity (0-1)."),
		p6(sub("EntityWireframe", "3d", "Draws an entity as a wire frame or solid again.", nil,
			g3dOv("entity_wireframe", tV, e, on)), "Zeichnet eine Entity als Drahtgitter oder wieder massiv."),
		p6(sub("EntityFlat", "3d", "Shades an entity with flat facets or smoothly again.", nil,
			g3dOv("entity_flat", tV, e, on)), "Schattiert eine Entity mit flachen Facetten oder wieder glatt."),
		p6(sub("EntityShadow", "3d", "Sets whether an entity casts and receives shadows.", nil,
			g3dOv("entity_shadow", tV, e, arg("cast", tB), optArg("receive", tB, -1))), "Legt fest, ob eine Entity Schatten wirft und empfängt."),
		p6(sub("EntityTexture", "3d", "Puts a texture into slot color, emissive, normal, roughness or bump of an entity; texture 0 removes it.", nil,
			g3dOv("entity_texture", tV, e, tex, optArgS("slot", "color"))), "Legt eine Textur in den Slot color, emissive, normal, roughness oder bump einer Entity; Textur 0 entfernt sie."),
		// Textures (rows 158-161).
		p6s(fn("LoadTexture", "3d", "Loads an image file from the project's assets folder as a texture and returns its handle.", nil,
			g3dOv("load_texture", tI, arg("path", tStr))), "Lädt eine Bilddatei aus dem Asset-Ordner des Projekts als Textur und gibt ihr Handle zurück."),
		p6(fn("CreateTexture", "3d", "Creates a texture from a copy of an image's pixels and returns its handle.", nil,
			g3dOv("create_texture", tI, arg("image", tI))), "Erzeugt eine Textur aus einer Kopie der Pixel eines Bildes und gibt ihr Handle zurück."),
		p6(sub("TextureRepeat", "3d", "Repeats a texture u times across and v times down.", nil,
			g3dOv("texture_repeat", tV, tex, arg("u", tD), arg("v", tD))), "Wiederholt eine Textur u-mal in der Breite und v-mal in der Höhe."),
		p6(sub("FreeTexture", "3d", "Frees a texture; its handle becomes invalid.", nil,
			g3dOv("free_texture", tV, tex)), "Gibt eine Textur frei; ihr Handle wird ungültig."),
		// Lights (rows 162-166).
		p6(fn("CreateLight", "3d", "Creates an ambient, hemisphere, directional, point or spot light; intensity -1 uses the kind's default.", nil,
			g3dOv("create_light", tI, arg("kind", tStr), optArg("color", tI, 0xFFFFFF), optArgF("intensity", tD, -1))), "Erzeugt ein Licht der Art ambient, hemisphere, directional, point oder spot; intensity -1 nimmt den Standardwert der Art."),
		p6(sub("LightColor", "3d", "Sets the colour and intensity of a light; ground is the lower colour of a hemisphere light.", nil,
			g3dOv("light_color", tV, light, color, arg("intensity", tD), optArg("ground", tI, 0))), "Setzt Farbe und Stärke eines Lichts; ground ist die untere Farbe eines Hemisphärenlichts."),
		p6(sub("LightRange", "3d", "Sets how far a point or spot light reaches; 0 means without limit.", nil,
			g3dOv("light_range", tV, light, arg("distance", tD))), "Setzt, wie weit ein Punkt- oder Spotlicht reicht; 0 heißt unbegrenzt."),
		p6(sub("LightCone", "3d", "Sets the cone angle (up to 90 degrees) and the soft edge (0-1) of a spot light.", nil,
			g3dOv("light_cone", tV, light, arg("angle", tD), optArgF("penumbra", tD, 0.2))), "Setzt den Kegelwinkel (bis 90 Grad) und den weichen Rand (0-1) eines Spotlichts."),
		p6(sub("LightShadow", "3d", "Turns the shadows of a light on or off, with a shadow map of size pixels covering range metres.", nil,
			g3dOv("light_shadow", tV, light, on, optArg("size", tI, 1024), optArgF("range", tD, 20))), "Schaltet die Schatten eines Lichts mit einer Schattenkarte von size Pixeln für range Meter ein oder aus."),
		// Particles, points, animation (rows 167-175).
		p6(fn("CreateEmitter", "3d", "Creates a particle emitter for up to max particles and returns its handle.", nil,
			g3dOv("create_emitter", tI, arg("max", tI), optArg("texture", tI, 0))), "Erzeugt einen Partikel-Emitter für bis zu max Partikel und gibt sein Handle zurück."),
		p6(sub("EmitterRate", "3d", "Sets how many particles an emitter makes per second and how many seconds each one lives.", nil,
			g3dOv("emitter_rate", tV, em, arg("perSecond", tD), arg("life", tD))), "Setzt, wie viele Partikel ein Emitter pro Sekunde erzeugt und wie viele Sekunden jedes lebt."),
		p6(sub("EmitterMotion", "3d", "Sets the start speed, the spread angle and the gravity of an emitter's particles.", nil,
			g3dOv("emitter_motion", tV, em, arg("speed", tD), arg("spread", tD), arg("gx", tD), arg("gy", tD), arg("gz", tD))), "Setzt Startgeschwindigkeit, Streuwinkel und Schwerkraft der Partikel eines Emitters."),
		p6(sub("EmitterLook", "3d", "Sets how an emitter's particles change colour and size over their life.", nil,
			g3dOv("emitter_look", tV, em, arg("startColor", tI), arg("endColor", tI), arg("startSize", tD), arg("endSize", tD))), "Setzt, wie die Partikel eines Emitters im Lauf ihres Lebens Farbe und Größe ändern."),
		p6(sub("EmitBurst", "3d", "Makes an emitter release count particles at once.", nil,
			g3dOv("emit_burst", tV, em, arg("count", tI))), "Lässt einen Emitter count Partikel auf einmal ausstoßen."),
		p6(fn("CreatePoints", "3d", "Creates an empty point cloud with the given point size and returns its handle.", nil,
			g3dOv("create_points", tI, optArgF("size", tD, 1))), "Erzeugt eine leere Punktwolke mit der Punktgröße size und gibt ihr Handle zurück."),
		p6(sub("AddPoint", "3d", "Adds a coloured point to a point cloud.", nil,
			g3dOv("add_point", tV, arg("points", tI), x, y, z, color)), "Fügt einer Punktwolke einen farbigen Punkt hinzu."),
		p6(sub("Animate", "3d", "Plays an animation clip of a loaded model in a loop; clip -1 stops it.", nil,
			g3dOv("animate", tV, e, arg("clip", tI), optArgF("speed", tD, 1))), "Spielt einen Animationsclip eines geladenen Modells in Schleife ab; clip -1 hält ihn an."),
		p6(fn("AnimationCount", "3d", "Returns the number of animation clips of a loaded model.", nil,
			g3dOv("animation_count", tI, e)), "Gibt die Zahl der Animationsclips eines geladenen Modells zurück."),
	}
}
