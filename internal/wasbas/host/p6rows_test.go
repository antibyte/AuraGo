package host

import (
	"strings"
	"testing"
)

// p6G3d lists the wb_g3d rows of P6 Part 0 section 5.1 (indexes 93..175) as
// name:jsSig[:result] with i = VI32 and d = VF64; jsSig ends in t for a Stmt
// row.
const p6G3d = "render_world:it clear_color:i fog:iddt fog_density:idt sky:iii sun:dddt environment:dt shadows:i exposure:dt " +
	"bloom:dddt clear_world: create_camera:dt:i camera_fov:idt camera_range:iddt camera_ortho:idt camera_pick:iddt:i " +
	"picked_entity::i picked_x::d picked_y::d picked_z::d camera_project:idddt projected_x::d projected_y::d " +
	"create_pivot:t:i create_cube:t:i create_sphere:it:i create_cylinder:it:i create_cone:it:i create_plane:it:i " +
	"create_torus:dit:i create_mesh:t:i add_vertex:idddddt:i add_triangle:iiiit vertex_color:iiit load_mesh:st:i " +
	"find_child:ist:i copy_entity:it:i free_entity:it position_entity:idddit move_entity:idddt translate_entity:idddt " +
	"rotate_entity:idddt turn_entity:idddt scale_entity:idddt point_entity:iit look_at:idddt entity_parent:iiit " +
	"show_entity:it hide_entity:it entity_x:iit:d entity_y:iit:d entity_z:iit:d entity_pitch:it:d entity_yaw:it:d " +
	"entity_roll:it:d entity_distance:iit:d entity_pickable:iit entity_color:iit entity_pbr:iddt entity_emissive:iidt " +
	"entity_alpha:idt entity_wireframe:iit entity_flat:iit entity_shadow:iiit entity_texture:iist load_texture:st:i " +
	"create_texture:it:i texture_repeat:iddt free_texture:it create_light:sidt:i light_color:iidit light_range:idt " +
	"light_cone:iddt light_shadow:iiidt create_emitter:iit:i emitter_rate:iddt emitter_motion:idddddt " +
	"emitter_look:iiiddt emit_burst:iit create_points:dt:i add_point:idddit animate:iidt animation_count:it:i"

// p6Phys and p6Snd list the wb_phys rows (indexes 176..191) and the
// positional wb_snd rows (192..193) of P6 Part 0 sections 5.2 and 5.3.
const p6Phys = "gravity:ddd add_body:issdt remove_body:it body_material:iddt body_damping:iddt apply_impulse:idddt " +
	"set_velocity:idddt velocity_x:it:d velocity_y:it:d velocity_z:it:d body_sleeping:it:i step:d collision_count::i " +
	"collision_a:it:i collision_b:it:i collision_speed:it:d"

const p6Snd = "emit_sound:iiddit sound_listener:it"

// TestP6Rows checks the P6 rows of P6 Part 0 section 5: names, JS signatures
// and results, module and file, Phase 6, Suspends with Fetch res_i32 exactly
// for load_mesh and load_texture, and no ErrCode or NoReturn.
func TestP6Rows(t *testing.T) {
	g3d := strings.Fields(p6G3d)
	if IdxG3dRenderWorld != 93 || IdxG3dAnimationCount != 175 || len(g3d) != 83 {
		t.Fatalf("IdxG3dRenderWorld %d, IdxG3dAnimationCount %d, %d names; want 93, 175 and 83", IdxG3dRenderWorld, IdxG3dAnimationCount, len(g3d))
	}
	checkP6Rows(t, IdxG3dRenderWorld, g3d, "wb_g3d", "gfx3d.js")
	phys, snd := strings.Fields(p6Phys), strings.Fields(p6Snd)
	if IdxPhysGravity != 176 || IdxPhysCollisionSpeed != 191 || IdxSndEmitSound != 192 || IdxSndSoundListener != 193 || len(phys) != 16 || len(snd) != 2 {
		t.Fatalf("IdxPhysGravity %d, IdxPhysCollisionSpeed %d, IdxSndEmitSound %d, IdxSndSoundListener %d; want 176, 191, 192 and 193",
			IdxPhysGravity, IdxPhysCollisionSpeed, IdxSndEmitSound, IdxSndSoundListener)
	}
	checkP6Rows(t, IdxPhysGravity, phys, "wb_phys", "physics.js")
	checkP6Rows(t, IdxSndEmitSound, snd, "wb_snd", "audio.js")
}

// checkP6Rows compares the rows from index first on with want.
func checkP6Rows(t *testing.T, first int, want []string, module, file string) {
	t.Helper()
	letter := map[ValType]string{VI32: "i", VF64: "d"}
	for i, w := range want {
		imp := Registry[first+i]
		got := imp.Name + ":" + jsSig(imp)
		if len(imp.Results) == 1 {
			got += ":" + letter[imp.Results[0]]
		}
		load := imp.Name == "load_mesh" || imp.Name == "load_texture"
		if got != w || len(imp.Results) > 1 || imp.Module != module || imp.JSFile != file || imp.Phase != 6 || imp.Doc == "" ||
			imp.Suspends != load || (load && imp.Fetch != "res_i32") || (!load && imp.Fetch != "") || imp.ErrCode || imp.NoReturn {
			t.Errorf("row %d = %+v, want %s", first+i+1, imp, w)
		}
	}
}
