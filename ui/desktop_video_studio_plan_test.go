package ui

import (
	"os/exec"
	"strings"
	"testing"
)

// The storyboard finds the field of every validator issue: the texts in the scene's row, everything else in the side
// panel, a transition in the scene before it, and what belongs to no field above the list.
func TestVideoStudioPlanIssuePlaces(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("Node.js required for the storyboard check")
	}
	script := `
const assert = require('node:assert/strict');
global.window = {VideoStudioParts: {}};
require('./js/desktop/apps/video-studio-plan-board.js');
const Board = window.VideoStudioPlanBoard, plan = {scenes: ['s1', 's2', 's3'].map(id => ({id}))};
const place = (code, scene_id, field) => { const hit = Board.placeIssues({plan, issues: [{code, scene_id, field: field || '', blocking: true}]})[0]; return hit.key + '@' + hit.row; };
const scene = {
  title_missing: 'title', title_too_long: 'title', prompt_missing: 'video_prompt', prompt_too_long: 'video_prompt', negative_prompt_too_long: 'negative_prompt', duration_unsupported: 'timing',
  use_seconds_invalid: 'timing', keyframe_source_invalid: 'keyframe', keyframe_prompt_missing: 'image_prompt', keyframe_asset_invalid: 'keyframe', narration_unavailable: 'narration', narration_too_long: 'narration'
};
for (const [code, slot] of Object.entries(scene)) assert.equal(place(code, 's2'), 's2:' + slot + '@1', code);
for (const code of ['transition_unknown', 'transition_unsupported', 'chain_too_long', 'blend_type_unknown', 'blend_type_unavailable', 'blend_overlap_invalid']) assert.equal(place(code, 's2'), 's2:transition@0', code);
assert.equal(place('first_scene_transition', 's1'), 's1:card@0');
const whole = {
  style_too_long: 'style', too_many_characters: 'characters', character_invalid: 'characters', character_reference_invalid: 'characters', music_unavailable: 'music', clip_audio_invalid: 'clip_audio',
  target_seconds_invalid: 'length', total_length_mismatch: 'length', total_length_too_long: 'length', no_scenes: 'general', too_many_scenes: 'general', idea_too_long: 'general', plan_unsupported_provider: 'general', profile_changed: 'general'
};
for (const [code, slot] of Object.entries(whole)) assert.equal(place(code), 'plan:' + slot + '@-1', code);
assert.equal(Object.keys(scene).length + 6 + 1 + Object.keys(whole).length, 33);
assert.equal(place('prompt_too_long', 's3', 'scenes[2].keyframe.image_prompt'), 's3:image_prompt@2');
assert.equal(place('prompt_too_long', '', 'audio.music.prompt'), 'plan:music@-1');
const order = Board.placeIssues({plan, issues: [{code: 'title_missing', scene_id: 's3'}, {code: 'transition_unknown', scene_id: 's2'}, {code: 'style_too_long'}]}).map(item => item.key);
assert.deepEqual(order, ['plan:style', 's2:transition', 's3:title'], 'the page order decides which problem is the first');
assert.equal(Board.modelName({provider: 'minimax', model: 'MiniMax-Hailuo-02', resolution: '1080P'}), 'MiniMax Hailuo 02, 1080p');
assert.equal(Board.modelName({provider: 'openrouter', model: 'google/veo-3.1-fast'}), 'Veo 3.1 Fast');
`
	if out, err := exec.Command(node, "-e", script).CombinedOutput(); err != nil {
		t.Fatalf("storyboard check failed (%v):\n%s", err, strings.TrimSpace(string(out)))
	}
}
