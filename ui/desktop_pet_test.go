package ui

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func TestDesktopPetRuntimeSynchronizesBootstrapChanges(t *testing.T) {
	t.Parallel()

	runtime := readDesktopAssetText(t, "js/desktop/core/pet-runtime.js")
	for _, marker := range []string{
		"function syncPetBootstrap(payload)",
		"state.bootstrap.active_pet_id = payload.active_pet_id || '';",
		"settings['pet.active_id'] = state.bootstrap.active_pet_id;",
		"case 'pet_changed':\n                syncPetBootstrap(event.payload);\n                loadPet();",
		"syncBootstrap: syncPetBootstrap",
	} {
		if !containsAssetStructure(runtime, marker) {
			t.Fatalf("desktop pet runtime is missing bootstrap sync marker %q", marker)
		}
	}
	for _, marker := range []string{
		"const pet = pets.find(p => p.id === id);",
		"return pet || pets[0] || null;",
		"spriteEl.style.setProperty('--pet-row-y', '-' + (def.row * PET_FRAME_H) + 'px');",
		"spriteEl.style.setProperty('--pet-frame-end-x', '-' + (def.frames * PET_FRAME_W) + 'px');",
	} {
		if !strings.Contains(runtime, marker) {
			t.Fatalf("desktop pet runtime is missing visibility fallback marker %q", marker)
		}
	}

	picker := readDesktopAssetText(t, "js/desktop/apps/pet-picker.js")
	for _, marker := range []string{
		"const body = await api('/api/desktop/pets?action=activate'",
		"syncPetBootstrap({ active_pet_id: body.active_pet_id || id });",
		"const body = await api('/api/desktop/settings'",
		"syncPetBootstrap({ settings: body.settings || { [key]: value } });",
	} {
		if !containsAssetStructure(picker, marker) {
			t.Fatalf("desktop pet picker is missing runtime sync marker %q", marker)
		}
	}

	bundle := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	for _, marker := range []string{
		"function syncPetBootstrap(payload)",
		"syncBootstrap: syncPetBootstrap",
		"return pet || pets[0] || null;",
		"spriteEl.style.setProperty('--pet-row-y', '-' + (def.row * PET_FRAME_H) + 'px');",
	} {
		if !strings.Contains(bundle, marker) {
			t.Fatalf("desktop main bundle is missing runtime sync marker %q", marker)
		}
	}
}

func TestDesktopPetAssetURLsPreserveNestedSpritePaths(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/core/pet-runtime.js",
		"js/desktop/apps/pet-picker.js",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			"function petAssetURL(id, relPath)",
			".split('/')",
			".map(encodeURIComponent)",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s is missing nested pet asset URL marker %q", path, marker)
			}
		}
		if strings.Contains(source, "encodeURIComponent(pet.spritesheet") {
			t.Fatalf("%s must encode pet spritesheet path segment-by-segment, not as one escaped path", path)
		}
	}

	bundle := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	if !strings.Contains(bundle, "function petAssetURL(id, relPath)") {
		t.Fatalf("desktop main bundle is missing pet asset URL helper")
	}
}

func TestDesktopPetLayerSitsBelowWindowsByDefault(t *testing.T) {
	t.Parallel()

	base := readDesktopAssetText(t, "css/desktop-base.css")
	if !strings.Contains(base, "--vd-z-pet: calc(var(--vd-z-window) - 1);") {
		t.Fatalf("desktop base CSS must define --vd-z-pet below windows")
	}

	petCSS := readDesktopAssetText(t, "css/desktop-pet.css")
	layerBody := desktopExactCSSRuleBody(t, petCSS, ".vd-pet-layer")
	if !strings.Contains(layerBody, "z-index: var(--vd-z-pet, 99);") {
		t.Fatalf("desktop pet layer should use --vd-z-pet, got %s", layerBody)
	}

	bundle := readDesktopAssetText(t, "css/desktop-shell.bundle.css")
	for _, marker := range []string{
		"--vd-z-pet: calc(var(--vd-z-window) - 1);",
		"z-index: var(--vd-z-pet, 99);",
	} {
		if !strings.Contains(bundle, marker) {
			t.Fatalf("desktop shell CSS bundle is missing pet layer marker %q", marker)
		}
	}
}

func TestDesktopPetRuntimeHydratesMissingBootstrapPets(t *testing.T) {
	t.Parallel()

	runtime := readDesktopAssetText(t, "js/desktop/core/pet-runtime.js")
	for _, marker := range []string{
		"let petRuntimeInitialized = false;",
		"let petCatalogHydration = null;",
		"async function hydratePetCatalog()",
		"api('/api/desktop/pets')",
		"api('/api/desktop/settings')",
		"hydratePetCatalog();",
		"if (petRuntimeInitialized) return;",
		"petRuntimeInitialized = true;",
		"initPetRuntime();",
	} {
		if !strings.Contains(runtime, marker) {
			t.Fatalf("desktop pet runtime is missing bootstrap hydration marker %q", marker)
		}
	}

	picker := readDesktopAssetText(t, "js/desktop/apps/pet-picker.js")
	if !containsAssetStructure(picker, "syncPetBootstrap({ pets, active_pet_id: activeId, settings }); if (window.PetRuntime && typeof window.PetRuntime.load === 'function') window.PetRuntime.load();") {
		t.Fatal("desktop pet picker must re-render the runtime after loading pets/settings")
	}

	bundle := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	for _, marker := range []string{
		"let petRuntimeInitialized = false;",
		"let petCatalogHydration = null;",
		"async function hydratePetCatalog()",
		"api('/api/desktop/pets')",
		"api('/api/desktop/settings')",
		"hydratePetCatalog();",
		"if (petRuntimeInitialized) return;",
		"petRuntimeInitialized = true;",
		"initPetRuntime();",
	} {
		if !strings.Contains(bundle, marker) {
			t.Fatalf("desktop main bundle is missing pet hydration marker %q", marker)
		}
	}
}

func TestDesktopPetRuntimeLoadsEarlyAndStartsItself(t *testing.T) {
	t.Parallel()

	buildScriptBytes, err := os.ReadFile("../scripts/build-ui-bundles.js")
	if err != nil {
		t.Fatalf("read desktop bundle build script: %v", err)
	}
	buildScript := string(buildScriptBytes)
	foundationIdx := strings.Index(buildScript, "'ui/js/desktop/core/desktop-foundation.js'")
	petIdx := strings.Index(buildScript, "'ui/js/desktop/core/pet-runtime.js'")
	windowIdx := strings.Index(buildScript, "'ui/js/desktop/core/window-shell-runtime.js'")
	if foundationIdx < 0 || petIdx < 0 || windowIdx < 0 {
		t.Fatal("desktop bundle source list is missing expected core runtime entries")
	}
	if !(foundationIdx < petIdx && petIdx < windowIdx) {
		t.Fatalf("pet runtime must load immediately after desktop foundation; foundation=%d pet=%d window=%d", foundationIdx, petIdx, windowIdx)
	}
	catalogIdx := strings.Index(buildScript, "'ui/js/desktop/core/pet-model-catalog.js'")
	if catalogIdx < 0 || catalogIdx > petIdx {
		t.Fatalf("pet model catalog must be listed before the pet runtime; catalog=%d pet=%d", catalogIdx, petIdx)
	}

	bundle := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	foundationMarker := strings.Index(bundle, "/* ui/js/desktop/core/desktop-foundation.js */")
	petMarker := strings.Index(bundle, "/* ui/js/desktop/core/pet-runtime.js */")
	windowMarker := strings.Index(bundle, "/* ui/js/desktop/core/window-shell-runtime.js */")
	if foundationMarker < 0 || petMarker < 0 || windowMarker < 0 {
		t.Fatal("desktop main bundle is missing expected core runtime markers")
	}
	if !(foundationMarker < petMarker && petMarker < windowMarker) {
		t.Fatalf("desktop main bundle must load pet runtime immediately after foundation; foundation=%d pet=%d window=%d", foundationMarker, petMarker, windowMarker)
	}
	catalogMarker := strings.Index(bundle, "/* ui/js/desktop/core/pet-model-catalog.js */")
	if catalogMarker < 0 || catalogMarker > petMarker {
		t.Fatalf("desktop main bundle must define the pet model catalog before the pet runtime; catalog=%d pet=%d", catalogMarker, petMarker)
	}
	for _, marker := range []string{
		"function petModelAssetFolder(id)",
		"modelAssetFolder: petModelAssetFolder",
	} {
		if !strings.Contains(bundle, marker) {
			t.Fatalf("desktop main bundle is missing pet model catalog marker %q", marker)
		}
	}
}

func TestDesktopPetRuntimeSchedulesAmbientAnimations(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/core/pet-runtime.js",
		"js/desktop/bundles/main.bundle.js",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			"const AMBIENT_MIN_DELAY_MS = 6000;",
			"const AMBIENT_MAX_DELAY_MS = 12000;",
			"const ambientStates = ['waving', 'jumping', 'running', 'running'];",
			"let ambientTimer = null;",
			"let ambientReturnTimer = null;",
			"function randomAmbientDelay()",
			"function clearAmbientTimers()",
			"function scheduleAmbientAnimation()",
			"function ambientRunPlan()",
			"function ambientRunDistance()",
			"function moveAmbientRun(",
			"function playAmbientAnimation()",
			"window.setTimeout(playAmbientAnimation, randomAmbientDelay())",
			"if (ambientState === 'running') {",
			"const runPlan = ambientRunPlan();",
			"const runningState = runPlan.deltaX < 0 ? 'running-left' : 'running-right';",
			"setSpriteState(runningState);",
			"moveAmbientRun(runPlan, ambientPlaybackMs(runningState), () => {",
			"setSpriteState(ambientState);",
			"if (layer && currentState === runningState) setSpriteState('idle');",
			"scheduleAmbientAnimation();",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s is missing ambient desktop pet animation marker %q", path, marker)
			}
		}
	}
}

func TestDesktopPetRuntimeHandlesAgentDrivenReactions(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/core/pet-runtime.js",
		"js/desktop/bundles/main.bundle.js",
	} {
		source := readDesktopAssetText(t, path)
		if path == "js/desktop/core/pet-runtime.js" {
			/* the event-to-reaction mapping lives in pet-reactions.js (bundled before the runtime) */
			source += readDesktopAssetText(t, "js/desktop/core/pet-reactions.js")
		}
		for _, marker := range []string{
			"const PET_REACTION_DURATION_MS = 2200;",
			"const PET_REACTION_DURATIONS_MS = {",
			"let reactionTimer = null;",
			"function clearReactionTimer()",
			"function applyReaction(reaction)",
			"function react(reaction, options = {})",
			"reactionTimer = window.setTimeout(() => {",
			"if (layer && currentState === stateId && !drag) {",
			"setSpriteState('idle');",
			"scheduleAmbientAnimation();",
			"function petReactionForAgentEvent(data)",
			"function agentActionStateReaction(data)",
			"function classifyAgentResponseReaction(text)",
			"function handleAgentEvent(data)",
			"function announceAgentResponse(text)",
			"showBubble(message, 'info');",
			"react(classifyAgentResponseReaction(message)",
			"handleAgentEvent",
			"announceAgentResponse",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s is missing agent-driven pet reaction marker %q", path, marker)
			}
		}

		for _, marker := range []string{
			"return 'thinking';",
			"return 'working';",
			"return 'editing';",
			"return 'testing';",
			"return 'waiting';",
			"return 'error';",
			"return 'success';",
			"return 'celebrating';",
			"return 'waving';",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s is missing agent reaction mapping marker %q", path, marker)
			}
		}
	}
}

func TestDesktopPetBubbleRemainsVisibleUntilHideTimer(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/core/pet-runtime.js",
		"js/desktop/bundles/main.bundle.js",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			"bubbleEl.classList.add('is-visible');",
			"setTimeout(() => bubbleEl.classList.remove('opening'), 200);",
			"bubbleEl.className = 'vd-pet-bubble';",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s is missing persistent pet bubble visibility marker %q", path, marker)
			}
		}
	}

	for _, path := range []string{
		"css/desktop-pet.css",
		"css/desktop-shell.bundle.css",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			".vd-pet-bubble.is-visible,\n.vd-pet-bubble.opening",
			"opacity: 1;",
			"transform: translateX(-50%) translateY(0);",
		} {
			if !containsAssetStructure(source, marker) {
				t.Fatalf("%s is missing persistent pet bubble CSS marker %q", path, marker)
			}
		}
	}
}

func TestDesktopPetBubbleUsesReadableWidth(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"css/desktop-pet.css",
		"css/desktop-shell.bundle.css",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			"min-width: min(180px, calc(100vw - 32px));",
			"width: max-content;",
			"max-width: min(360px, calc(100vw - 32px));",
			"overflow-wrap: anywhere;",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s is missing readable pet bubble width marker %q", path, marker)
			}
		}
		for _, narrow := range []string{
			"min-width: 92px;",
			"max-width: min(220px, calc(100vw - 32px));",
		} {
			if strings.Contains(source, narrow) {
				t.Fatalf("%s must not keep narrow pet bubble marker %q", path, narrow)
			}
		}
	}
}

func TestDesktopPetBubbleStaysInsideViewportAtEdges(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/core/pet-runtime.js",
		"js/desktop/bundles/main.bundle.js",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			"const BUBBLE_VIEWPORT_MARGIN = 16;",
			"function positionBubbleInViewport()",
			"const layerRect = layer.getBoundingClientRect();",
			"const bubbleRect = bubbleEl.getBoundingClientRect();",
			"const desiredCenter = layerRect.left + layerRect.width / 2;",
			"const minCenter = BUBBLE_VIEWPORT_MARGIN + bubbleRect.width / 2;",
			"const maxCenter = window.innerWidth - BUBBLE_VIEWPORT_MARGIN - bubbleRect.width / 2;",
			"const clampedCenter = Math.max(minCenter, Math.min(desiredCenter, maxCenter));",
			"bubbleEl.style.left = Math.round(clampedCenter - layerRect.left) + 'px';",
			"positionBubbleInViewport();",
			"bubbleEl.style.left = '';",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s is missing viewport-safe pet bubble marker %q", path, marker)
			}
		}

		showIdx := strings.Index(source, "function showBubble(message, type, allowDeferred = true)")
		if showIdx < 0 {
			t.Fatalf("%s is missing showBubble", path)
		}
		showBody := source[showIdx:]
		positionIdx := strings.Index(showBody, "positionBubbleInViewport();")
		timerIdx := strings.Index(showBody, "bubbleTimer = setTimeout(() => hideBubble(), duration);")
		if positionIdx < 0 || timerIdx < 0 || positionIdx > timerIdx {
			t.Fatalf("%s must position pet bubble after showing it", path)
		}
	}
}

func TestDesktopPetSayLoadsLayerBeforeBubbleNoop(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/core/pet-runtime.js",
		"js/desktop/bundles/main.bundle.js",
	} {
		source := readDesktopAssetText(t, path)
		showIdx := strings.Index(source, "function showBubble(message, type, allowDeferred = true)")
		if showIdx < 0 {
			t.Fatalf("%s is missing showBubble", path)
		}
		body := source[showIdx:]
		loadIdx := assetStructureIndex(body, "if (!bubbleEl) { loadPet(); }")
		if loadIdx < 0 {
			t.Fatalf("%s must try to load the pet layer before showing a bubble", path)
		}
		deferIdx := assetStructureIndex(body, "if (allowDeferred) queuePendingBubble(text, type);")
		if deferIdx < 0 {
			t.Fatalf("%s must defer the pet bubble while the pet catalog hydrates", path)
		}
		returnIdx := assetStructureIndex(body, "if (allowDeferred) queuePendingBubble(text, type); return;")
		if returnIdx < 0 {
			t.Fatalf("%s is missing the disabled/unavailable pet bubble no-op", path)
		}
		if loadIdx > deferIdx {
			t.Fatalf("%s must load the pet layer before the bubble no-op", path)
		}
	}
}

func TestDesktopPetSayWaitsForHydratedLayer(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/core/pet-runtime.js",
		"js/desktop/bundles/main.bundle.js",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			"let pendingBubble = null;",
			"function queuePendingBubble(message, type)",
			"if (!petEnabled() || !petCatalogHydration || typeof petCatalogHydration.then !== 'function') return;",
			"pendingBubble = { message, type };",
			"showBubble(pending.message, pending.type, false);",
			"function showBubble(message, type, allowDeferred = true)",
			"if (allowDeferred) queuePendingBubble(text, type);",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s is missing hydrated pet bubble marker %q", path, marker)
			}
		}
	}
}

func TestDesktopPetContextMenuUsesSymbolFallbacksForToggleIcons(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/core/pet-runtime.js",
		"js/desktop/bundles/main.bundle.js",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			"const petVisible = petEnabled();",
			"const petOnTop = petAlwaysOnTop();",
			"fallback: petVisible ? '\\u2713' : '\\u2610'",
			"fallback: petOnTop ? '\\u2713' : '\\u2610'",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s is missing pet context menu symbol fallback marker %q", path, marker)
			}
		}
	}
}

func TestDesktopPetDragHangsAndSwaysBelowPointer(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/core/pet-runtime.js",
		"js/desktop/bundles/main.bundle.js",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			"const DRAG_HANG_OFFSET_Y = 28;",
			"const DRAG_TILT_MAX_DEG = 14;",
			"const DRAG_VEL_SMOOTH = 0.34;",
			"const DRAG_TILT_GAIN = 0.11;",
			"function dragHangPosition(pointerX, pointerY)",
			"function stepDragPhysics(now)",
			"function startDragMotionLoop()",
			"function settleDragTilt(onDone)",
			"function applyLayerTilt(deg)",
			"pointerX: event.clientX",
			"pointerY: event.clientY",
			"lastPointerX: event.clientX",
			"startDragMotionLoop();",
			"settleDragTilt(() => {",
			"drag.velX * DRAG_TILT_GAIN",
			"window.requestAnimationFrame(tick)",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s is missing desktop pet velocity drag marker %q", path, marker)
			}
		}
	}

	for _, path := range []string{
		"css/desktop-pet.css",
		"css/desktop-shell.bundle.css",
	} {
		source := readDesktopAssetText(t, path)
		if !strings.Contains(source, "transform-origin: 50% 0;") {
			t.Fatalf("%s must swing the desktop pet from the top edge while dragging", path)
		}
		if !strings.Contains(source, ".vd-pet-layer.dragging") {
			t.Fatalf("%s must disable transform easing while the pet is dragged", path)
		}
	}
}

func TestDesktopPetGravityDropsOntoDockBar(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/core/pet-runtime.js",
		"js/desktop/bundles/main.bundle.js",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			"const GRAVITY_ACCEL_PX_S2 = 2400;",
			"const GRAVITY_MAX_FALL_PX_S = 2400;",
			"function petGravity()",
			"return String(settingValue('pet.gravity')).toLowerCase() === 'true';",
			"function petFloorTop()",
			"function petRestingY(scale)",
			"function stopGravityFall()",
			"function startGravityFall()",
			"function persistRestingY(y)",
			"function watchDockFloor()",
			"new window.ResizeObserver(",
			"const petGravityOn = petGravity();",
			"fallback: petGravityOn ? '\\u2713' : '\\u2610'",
			"action: toggleGravity",
			"function toggleGravity()",
			"saveSetting('pet.gravity', String(next))",
			"if (petGravity()) target.y = startY;",
			"layer.classList.add('is-falling');",
			"layer.classList.remove('is-falling');",
			"startGravityFall();",
			"stopGravityFall();",
		} {
			if !containsAssetStructure(source, marker) {
				t.Fatalf("%s is missing pet gravity marker %q", path, marker)
			}
		}
	}

	// The floor has to follow the dock bar, not the raw viewport height.
	runtime := readDesktopAssetText(t, "js/desktop/core/pet-runtime.js")
	for _, marker := range []string{
		"document.getElementById('vd-taskbar-apps')",
		"document.querySelector('.vd-taskbar')",
		"if (shellLayout() === 'dock')",
	} {
		if !containsAssetStructure(runtime, marker) {
			t.Fatalf("desktop pet runtime is missing gravity floor marker %q", marker)
		}
	}

	foundation := readDesktopAssetText(t, "js/desktop/core/desktop-foundation.js")
	if !strings.Contains(foundation, "'pet.gravity': 'false',") {
		t.Fatal("desktop foundation is missing the pet.gravity default")
	}

	picker := readDesktopAssetText(t, "js/desktop/apps/pet-picker.js")
	for _, marker := range []string{
		"vd-pet-picker-gravity",
		"desktop.pet_gravity_desc",
		"saveSetting('pet.gravity', String(gravityInput.checked));",
	} {
		if !containsAssetStructure(picker, marker) {
			t.Fatalf("desktop pet picker is missing gravity marker %q", marker)
		}
	}

	for _, path := range []string{
		"css/desktop-pet.css",
		"css/desktop-shell.bundle.css",
	} {
		source := readDesktopAssetText(t, path)
		if !strings.Contains(source, ".vd-pet-layer.is-falling") {
			t.Fatalf("%s must disable the slide transition while the pet falls", path)
		}
	}

	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		var words map[string]string
		if err := json.Unmarshal([]byte(rawDesktopAssetText(t, "lang/desktop/"+lang+".json")), &words); err != nil {
			t.Fatal(err)
		}
		for _, key := range []string{"desktop.pet_gravity", "desktop.pet_gravity_desc"} {
			if strings.TrimSpace(words[key]) == "" {
				t.Errorf("%s missing %s", lang, key)
			}
		}
	}
}

func TestDesktopPetAnimationUsesRuntimePixelOffsets(t *testing.T) {
	t.Parallel()

	petCSS := readDesktopAssetText(t, "css/desktop-pet.css")
	for _, marker := range []string{
		"--pet-row-y: 0px;",
		"--pet-frame-end-x: -1152px;",
		"background-position: 0 var(--pet-row-y);",
		"to { background-position: var(--pet-frame-end-x) var(--pet-row-y); }",
	} {
		if !strings.Contains(petCSS, marker) {
			t.Fatalf("desktop pet CSS is missing stable animation marker %q", marker)
		}
	}
	if strings.Contains(petCSS, "calc(var(--pet-row)") || strings.Contains(petCSS, "calc(var(--pet-frames)") {
		t.Fatal("desktop pet CSS must not rely on unsupported calc() multiplication for sprite offsets")
	}

	bundle := readDesktopAssetText(t, "css/desktop-shell.bundle.css")
	if !strings.Contains(bundle, "background-position: 0 var(--pet-row-y);") {
		t.Fatal("desktop shell CSS bundle is missing stable pet background-position marker")
	}
	if strings.Contains(bundle, "calc(var(--pet-row)") || strings.Contains(bundle, "calc(var(--pet-frames)") {
		t.Fatal("desktop shell CSS bundle must not rely on unsupported calc() multiplication for pet sprite offsets")
	}
}

func TestDesktopPetAnimationSurvivesReducedMotionWhenEnabled(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"css/desktop-pet.css",
		"css/desktop-shell.bundle.css",
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range []string{
			"@media (prefers-reduced-motion: reduce)",
			".desktop-body[data-animations=\"true\"] .vd-pet-sprite",
			"animation-duration: var(--pet-duration) !important;",
			"animation-iteration-count: var(--pet-iterations) !important;",
		} {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s must keep desktop pet sprite frames animated under reduced motion when AuraGo animations are enabled; missing %q", path, marker)
			}
		}
	}
}

func TestDesktopPetReloadsAfterBootstrapRefresh(t *testing.T) {
	t.Parallel()

	foundation := readDesktopAssetText(t, "js/desktop/core/desktop-foundation.js")
	for _, marker := range []string{
		"function refreshPetRuntime()",
		"window.PetRuntime.load();",
		"renderDesktop();\n            refreshPetRuntime();",
	} {
		if !containsAssetStructure(foundation, marker) {
			t.Fatalf("desktop foundation is missing pet refresh marker %q", marker)
		}
	}

	events := readDesktopAssetText(t, "js/desktop/core/sdk-events-bootstrap.js")
	if !containsAssetStructure(events, "renderDesktop(); refreshPetRuntime(); return;") {
		t.Fatal("desktop welcome event must refresh pet runtime after replacing bootstrap state")
	}

	bundle := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	for _, marker := range []string{
		"function refreshPetRuntime()",
		"renderDesktop();\n            refreshPetRuntime();",
		"renderDesktop();\n            refreshPetRuntime();\n            return;",
	} {
		if !containsAssetStructure(bundle, marker) {
			t.Fatalf("desktop main bundle is missing pet bootstrap refresh marker %q", marker)
		}
	}
}

func TestDesktopPetPickerAnimatesEveryPreview(t *testing.T) {
	t.Parallel()

	raw, err := os.ReadFile("../assets/desktop-pets/catalog.json")
	if err != nil {
		t.Fatal(err)
	}
	var catalog map[string]json.RawMessage
	if err := json.Unmarshal(raw, &catalog); err != nil || len(catalog) == 0 {
		t.Fatalf("pet catalog: %d entries, %v", len(catalog), err)
	}
	// 2304x1248 sheets; the size is read from the VP8X header (24-bit canvas size minus one).
	for folder := range catalog {
		data, err := Content.ReadFile("3d/pets/" + folder + "/preview.webp")
		if err != nil {
			t.Errorf("%s has no animated preview (assets/desktop-pets/render_previews.mjs): %v", folder, err)
			continue
		}
		if len(data) < 30 || string(data[:4]) != "RIFF" || string(data[8:16]) != "WEBPVP8X" {
			t.Errorf("%s preview is not an extended WebP", folder)
			continue
		}
		width := 1 + (int(data[24]) | int(data[25])<<8 | int(data[26])<<16)
		height := 1 + (int(data[27]) | int(data[28])<<8 | int(data[29])<<16)
		if width != 2304 || height != 1248 {
			t.Errorf("%s preview is %dx%d, want 2304x1248", folder, width, height)
		}
	}

	picker := readDesktopAssetText(t, "js/desktop/apps/pet-picker.js")
	for _, marker := range []string{"/preview.webp?v=", "new IntersectionObserver(", "classList.toggle('is-live', live)", "stopObservingThumbs();"} {
		if !strings.Contains(picker, marker) {
			t.Errorf("pet picker is missing %q", marker)
		}
	}
	css := readDesktopAssetText(t, "css/desktop-app-pet-picker.css")
	for _, marker := range []string{
		"animation-play-state: paused;",
		"animation-name: vd-pet-picker-sheet-x, vd-pet-picker-sheet-y;",
		"animation-name: vd-pet-picker-openpets;",
		".desktop-body[data-animations=\"true\"] .vd-pet-picker-thumb",
	} {
		if !strings.Contains(css, marker) {
			t.Errorf("pet picker CSS is missing %q", marker)
		}
	}
}
