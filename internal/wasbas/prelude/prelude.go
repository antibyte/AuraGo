// Package prelude holds the WasBas prelude modules (Part 0 section 7): BASIC
// sources that sema compiles as extra modules when a program mentions one of
// their Public names (P4a-8).
package prelude

import (
	_ "embed"

	"aurago/internal/wasbas/ast"
)

// Module is one prelude source file: Name ("collections", "vec",
// "exceptions"), Path ("@prelude/<name>.bas"), Text (the BASIC source) and
// Names (its Public names, for the inclusion scan, P4a-8).
type Module struct {
	Name        string
	Path        string
	Text        string
	Names       []string
	AnyQB       bool   // include the module whenever a user file is QB (P4b-20)
	Need        uint32 // include the module when some user file's QBNeeds has one of these ast.QBNeed bits (P4c)
	CallerLines bool   // errors raised in the module report the user statement that called into it (particles design 3.4)
}

//go:embed text.bas
var textSource string

//go:embed exceptions.bas
var exceptionsText string

//go:embed collections.bas
var collectionsText string

//go:embed vec.bas
var vecText string

//go:embed qb.bas
var qbText string

//go:embed qbscreen.bas
var qbscreenText string

//go:embed qbsound.bas
var qbsoundText string

//go:embed sprites.bas
var spritesText string

//go:embed g3d.bas
var g3dText string

//go:embed tasks.bas
var tasksText string

//go:embed threads.bas
var threadsText string

//go:embed media.bas
var mediaText string

//go:embed ai.bas
var aiText string

//go:embed llm.bas
var llmText string

//go:embed particles.bas
var particlesText string

//go:embed physics2d.bas
var physics2dText string

//go:embed objects2d.bas
var objects2dText string

//go:embed physics3d.bas
var physics3dText string

//go:embed effects.bas
var effectsText string

// Modules returns the prelude modules in their fixed inclusion order.
// Every call returns a fresh slice. The qb module has
// no Public names: sema includes it whenever a user file is QB (P4b-20).
func Modules() []Module {
	return []Module{
		{Name: "text", Path: "@prelude/text.bas", Text: textSource, Names: []string{"Split", "Join"}},
		{Name: "exceptions", Path: "@prelude/exceptions.bas", Text: exceptionsText, Names: []string{"Exception", "RuntimeError"}},
		{Name: "collections", Path: "@prelude/collections.bas", Text: collectionsText, Names: []string{"List", "Map", "Set", "Queue", "Stack"}},
		{Name: "vec", Path: "@prelude/vec.bas", Text: vecText, Names: []string{"Vec2", "Vec3"}},
		{Name: "qb", Path: "@prelude/qb.bas", Text: qbText, AnyQB: true},
		{Name: "qbscreen", Path: "@prelude/qbscreen.bas", Text: qbscreenText, Need: ast.QBNeedScreen},
		{Name: "qbsound", Path: "@prelude/qbsound.bas", Text: qbsoundText, Need: ast.QBNeedSound},
		{Name: "sprites", Path: "@prelude/sprites.bas", Text: spritesText, Names: []string{"Sprite2D", "SpritePath", "SpriteSheet"}},
		{Name: "g3d", Path: "@prelude/g3d.bas", Text: g3dText, Names: []string{"Entity", "Mesh", "Camera3D", "Light", "Material", "Texture"}},
		{Name: "tasks", Path: "@prelude/tasks.bas", Text: tasksText, Names: []string{"TaskBase", "Task"}, CallerLines: true},
		{Name: "threads", Path: "@prelude/threads.bas", Text: threadsText, Names: []string{"ThreadBase", "Thread", "ThreadError", "Channel", "WaitAll", "WaitAny", "CpuCount", "UseCores"}, CallerLines: true},
		{Name: "media", Path: "@prelude/media.bas", Text: mediaText, Names: []string{"ImagePixels", "SetImagePixels", "Polygon", "FillPolygon", "MicSamples", "SoundSamples"}},
		{Name: "ai", Path: "@prelude/ai.bas", Text: aiText, Names: []string{"AiConfidence", "AiReason", "Understand", "StartUnderstand", "Extract", "StartExtract", "Embed", "StartEmbed", "Transcribe", "StartTranscribe", "Describe", "StartDescribe", "Similarity", "Job", "Understanding", "ToolCall"}},
		{Name: "llm", Path: "@prelude/llm.bas", Text: llmText, Names: []string{"LlmLoad", "LlmStartLoad", "LlmReady", "LlmBusy", "LlmProgress", "LlmBackend", "LlmStart", "LlmGenerate", "LlmText", "LlmError", "LlmCancel", "LlmUnload"}},
		{Name: "physics2d", Path: "@prelude/physics2d.bas", Text: physics2dText, Names: []string{"PhysicsFrame2D"}, CallerLines: true},
		{Name: "objects2d", Path: "@prelude/objects2d.bas", Text: objects2dText, Names: []string{"Physics2D"}, CallerLines: true},
		{Name: "physics3d", Path: "@prelude/physics3d.bas", Text: physics3dText, Names: []string{"Physics3D", "Box3D", "Ball3D", "Cylinder3D", "Floor3D", "PhysicsScene3D", "PhysicsFrame3D"}, CallerLines: true},
		{Name: "effects", Path: "@prelude/effects.bas", Text: effectsText, Names: []string{"Effect2D", "Effect3D", "EffectName2D", "EffectName3D"}, CallerLines: true},
		{Name: "particles", Path: "@prelude/particles.bas", Text: particlesText, Names: []string{"CreateParticles", "FreeParticles", "ParticlePreset", "ParticleRate", "ParticleMotion", "ParticleShape", "ParticleLook", "ParticleFade", "ParticleBlend", "ParticleSpin", "ParticleDrag", "ParticleFrames", "ParticleCollide", "ParticleOnDeath", "ParticleOnHit", "ParticlePosition", "ParticleBurst", "ParticleBurstAt", "UpdateParticles", "DrawParticles", "ParticleCount", "ParticleWind", "ParticleAttractor", "ParticleGround", "ParticleWall", "MoveParticleZone", "ParticleZoneForce", "FreeParticleZone"}, CallerLines: true},
	}
}
