(function () {
    'use strict';

    window.AuraDesktopModules = window.AuraDesktopModules || {};

    const modulePromises = new Map();
    const appPromises = new Map();
    const readyApps = new Set();
    const bundlePaths = {
        main: '/js/desktop/bundles/main.bundle.js',
        'file-manager': '/js/desktop/bundles/file-manager.bundle.js',
        'code-studio': '/js/desktop/bundles/code-studio.bundle.js',
        'desktop-sounds': '/js/desktop/bundles/desktop-sounds.bundle.js',
        'desktop-theme-fx': '/js/desktop/bundles/desktop-theme-fx.bundle.js'
    };
    const commonAppStyles = ['/css/desktop-app-common.css', '/css/desktop-gog.css'];

    function appStyles(...styles) {
        return commonAppStyles.concat(styles);
    }

    const DESKTOP_APP_ASSETS = {
        kaggle: {
            styles: appStyles('/css/desktop-app-kaggle.css', '/css/desktop-app-kaggle-browse.css', '/css/desktop-app-kaggle-item.css', '/css/desktop-app-kaggle-work.css', '/css/desktop-app-kaggle-notebook.css'),
            scripts: [
                '/js/vendor/purify.min.js',
                '/js/vendor/markdown-it.min.js',
                '/js/desktop/apps/kaggle/covers.js',
                '/js/desktop/apps/kaggle/kit.js',
                '/js/desktop/apps/kaggle/kit-ui.js',
                '/js/desktop/apps/kaggle/kit-hub.js',
                '/js/desktop/apps/kaggle/jobs.js',
                '/js/desktop/apps/kaggle/jobs-page.js',
                '/js/desktop/apps/kaggle/cards.js',
                '/js/desktop/apps/kaggle/home.js',
                '/js/desktop/apps/kaggle/browse.js',
                '/js/desktop/apps/kaggle/item-frame.js',
                '/js/desktop/apps/kaggle/item.js',
                '/js/desktop/apps/kaggle/talk.js',
                '/js/desktop/apps/kaggle/submit.js',
                '/js/desktop/apps/kaggle/benchmark.js',
                '/js/desktop/apps/kaggle/competition.js',
                '/js/desktop/apps/kaggle/transfers.js',
                '/js/desktop/apps/kaggle/project-files.js',
                '/js/desktop/apps/kaggle/projects.js',
                '/js/desktop/apps/kaggle/console.js',
                '/js/desktop/apps/kaggle/notebook-model.js',
                '/js/desktop/apps/kaggle/notebook-output.js',
                '/js/desktop/apps/kaggle/notebook-cell.js',
                '/js/desktop/apps/kaggle/notebook-page.js',
                '/js/desktop/apps/kaggle-notebook.js',
                '/js/desktop/apps/kaggle.js'
            ]
        },
        qr: { styles: ['/css/desktop-qr.css'], scripts: ['/js/desktop/shared/qr-dialog.js'] },
        findit: {
            styles: appStyles('/css/desktop-app-findit.css'),
            scripts: ['/js/desktop/apps/findit-model.js', '/js/desktop/apps/findit-dialogs.js', '/js/desktop/apps/findit-csv.js', '/js/desktop/apps/findit-items.js', '/js/desktop/apps/findit-projects.js', '/js/desktop/apps/findit-compare.js', '/js/desktop/apps/findit-locations.js', '/js/desktop/apps/findit-templates.js', '/js/desktop/apps/findit-workflows.js', '/js/desktop/apps/findit.js']
        },
        ecalc: {
            styles: appStyles('/css/desktop-app-ecalc.css'),
            scripts: ['/js/desktop/apps/ecalc/ecalc-expr.js', '/js/desktop/apps/ecalc/ecalc-units.js', '/js/desktop/apps/ecalc/ecalc-eseries.js', '/js/desktop/apps/ecalc/ecalc-solve.js', '/js/desktop/apps/ecalc/ecalc-tables.js', '/js/desktop/apps/ecalc/ecalc-codes.js', '/js/desktop/apps/ecalc/ecalc-typeset.js', '/js/desktop/apps/ecalc/ecalc-symbols.js', '/js/desktop/apps/ecalc/ecalc-chart.js', '/js/desktop/apps/ecalc/ecalc-schematics-basics.js', '/js/desktop/apps/ecalc/ecalc-schematics-digital.js', '/js/desktop/apps/ecalc/ecalc-schematics-drives.js', '/js/desktop/apps/ecalc/ecalc-schematics-filters.js', '/js/desktop/apps/ecalc/ecalc-schematics-opamps.js', '/js/desktop/apps/ecalc/ecalc-schematics-passive.js', '/js/desktop/apps/ecalc/ecalc-schematics-power.js', '/js/desktop/apps/ecalc/ecalc-schematics-rf.js', '/js/desktop/apps/ecalc/ecalc-schematics-semiconductors.js', '/js/desktop/apps/ecalc/ecalc-schematics-sensors.js', '/js/desktop/apps/ecalc/ecalc-schematics-timers.js', '/js/desktop/apps/ecalc/ecalc-schematics-wiring.js', '/js/desktop/apps/ecalc/ecalc-store.js', '/js/desktop/apps/ecalc/ecalc-calc-page.js', '/js/desktop/apps/ecalc/ecalc-table-page.js', '/js/desktop/apps/ecalc/ecalc-materials.js', '/js/desktop/apps/ecalc/ecalc-code-draw.js', '/js/desktop/apps/ecalc/ecalc-code-page.js', '/js/desktop/apps/ecalc/ecalc-pinout-draw.js', '/js/desktop/apps/ecalc/ecalc-pinout-page.js', '/js/desktop/apps/ecalc/ecalc-shell.js', '/js/desktop/apps/ecalc/ecalc.js']
        },
        wasbas: { styles: appStyles('/css/desktop-app-wasbas.css', '/css/wasbas-forms.css', '/css/desktop-app-wasbas-designer.css'), scripts: ['/js/desktop/apps/wasbas/wasbas-lang.js', '/js/desktop/apps/wasbas/wasbas-editor.js', '/js/desktop/apps/wasbas/wasbas-check.js', '/js/desktop/apps/wasbas/wasbas-devices.js', '/js/desktop/apps/wasbas/wasbas-models.js', '/js/desktop/apps/wasbas/wasbas-run.js', '/js/desktop/apps/wasbas/wasbas-project.js', '/js/desktop/apps/wasbas/wasbas-console.js', '/js/desktop/apps/wasbas/wasbas-examples.js', '/js/desktop/apps/wasbas/wasbas-layout.js', '/js/desktop/apps/wasbas/wasbas-library.js', '/js/desktop/apps/wasbas/wasbas-commands.js', '/js/desktop/apps/wasbas/wasbas-agent.js', '/js/desktop/apps/wasbas/wasbas-export.js', '/js/wasbas/runtime/gui.js', '/js/desktop/apps/wasbas/wasbas-form-source.js', '/js/desktop/apps/wasbas/wasbas-designer-catalog.js', '/js/desktop/apps/wasbas/wasbas-designer-geometry.js', '/js/desktop/apps/wasbas/wasbas-designer-templates.js', '/js/desktop/apps/wasbas/wasbas-designer-gestures.js', '/js/desktop/apps/wasbas/wasbas-designer-canvas.js', '/js/desktop/apps/wasbas/wasbas-designer-palette.js', '/js/desktop/apps/wasbas/wasbas-designer-editors.js', '/js/desktop/apps/wasbas/wasbas-designer-inspector.js', '/js/desktop/apps/wasbas/wasbas-designer-tabs.js', '/js/desktop/apps/wasbas/wasbas-designer.js', '/js/desktop/apps/wasbas/wasbas.js'] },
        'wasbas-player': { styles: appStyles('/css/desktop-app-wasbas.css'), scripts: ['/js/desktop/apps/wasbas/wasbas-devices.js', '/js/desktop/apps/wasbas/wasbas-models.js', '/js/desktop/apps/wasbas/wasbas-run.js', '/js/desktop/apps/wasbas/wasbas-player.js'] },
        'wasbas-manual': { styles: appStyles('/fonts/jetbrains-mono.css', '/css/wasbas-manual-content.css', '/css/desktop-app-wasbas-manual.css'), scripts: ['/js/desktop/apps/wasbas-manual/wasbas-manual-search.js', '/js/desktop/apps/wasbas-manual/wasbas-manual-view.js', '/js/desktop/apps/wasbas-manual/wasbas-manual.js'] },
        homedash: {
            styles: appStyles('/css/homedash.bundle.css', '/css/desktop-app-homedash.css'),
            scripts: ['/js/homedash/hd-core.js', '/js/homedash/hd-format.js', '/js/homedash/hd-colour.js', '/js/homedash/hd-grid.js', '/js/homedash/hd-layout.js', '/js/homedash/hd-doc.js', '/js/homedash/hd-history.js', '/js/homedash/hd-icons.js', '/js/homedash/hd-geometry.js', '/js/homedash/hd-input.js', '/js/homedash/hd-prim-displays.js', '/js/homedash/hd-prim-controls.js', '/js/homedash/hd-widgets.js', '/js/homedash/hd-control.js', '/js/homedash/hd-popover.js', '/js/homedash/widgets/hd-w-misc.js', '/js/homedash/widgets/hd-w-climate.js', '/js/homedash/widgets/hd-w-light.js', '/js/homedash/widgets/hd-w-sensor.js', '/js/homedash/widgets/hd-w-switch.js', '/js/homedash/widgets/hd-w-action.js', '/js/homedash/widgets/hd-w-select.js', '/js/homedash/widgets/hd-w-number.js', '/js/homedash/hd-moreinfo.js', '/js/homedash/hd-tone.js', '/js/homedash/hd-api.js', '/js/homedash/hd-stream.js', '/js/homedash/hd-store.js', '/js/homedash/hd-command.js','/js/homedash/hd-catalog.js', '/js/homedash/hd-render.js', '/js/homedash/hd-sheet.js', '/js/homedash/hd-view.js', '/js/homedash/hd-mini.js', '/js/homedash/hd-clipboard.js', '/js/homedash/hd-commands.js', '/js/homedash/hd-save.js', '/js/homedash/hd-gestures.js', '/js/homedash/hd-editbar.js', '/js/homedash/hd-form.js', '/js/homedash/hd-samples.js', '/js/homedash/hd-palette.js', '/js/homedash/hd-entity-picker.js', '/js/homedash/hd-inspector.js', '/js/homedash/hd-look.js', '/js/homedash/hd-designer-dialogs.js', '/js/homedash/hd-designer.js', '/js/homedash/hd-app.js', '/js/desktop/apps/homedash-home.js', '/js/desktop/apps/homedash.js']
        },
        storymaker: {
            styles: appStyles('/css/desktop-app-storymaker.css'),
            scripts: ['/js/desktop/apps/storymaker-core.js', '/js/desktop/apps/storymaker-model.js', '/js/desktop/apps/storymaker-api.js', '/js/desktop/apps/storymaker-assets.js', '/js/desktop/apps/storymaker-player.js', '/js/desktop/apps/storymaker-projects.js', '/js/desktop/apps/storymaker-strip.js', '/js/desktop/apps/storymaker-inspector.js', '/js/desktop/apps/storymaker-code.js', '/js/desktop/apps/storymaker-export.js', '/js/desktop/apps/storymaker-audio.js', '/js/desktop/apps/storymaker-voice.js', '/js/desktop/apps/storymaker-music.js', '/js/desktop/apps/storymaker-agent.js', '/js/desktop/apps/storymaker-dialog.js', '/js/desktop/apps/storymaker-handoff.js', '/js/desktop/apps/storymaker-issues.js', '/js/desktop/apps/storymaker.js']
        },
        'chibi-sensei': {
            styles: appStyles('/css/desktop-app-chibi-sensei.css'),
            scripts: ['/js/desktop/apps/chibi-sensei/chibi-sensei-core.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-api.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-mascot.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-projects.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-steps.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-table.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-data.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-generate.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-training.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-chart.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-run.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-chat.js', '/js/desktop/apps/chibi-sensei/chibi-sensei-test.js', '/js/desktop/apps/chibi-sensei/chibi-sensei.js']
        },
        'minigolf': {
            styles: appStyles('/css/desktop-app-minigolf.css'),
            scripts: ['/js/desktop/apps/minigolf.js']
        },
        'pinball': { styles: appStyles('/css/desktop-app-pinball.css'), scripts: ['/js/desktop/apps/pinball.js'] },
        'voxel-territory': { styles: appStyles('/css/desktop-app-voxel-territory.css'), scripts: ['/js/desktop/apps/voxel-territory.js'] },
        runenpfad: {
            styles: appStyles('/css/desktop-app-runenpfad.css'),
            scripts: [
                '/js/desktop/apps/runenpfad/biomes.js', '/js/desktop/apps/runenpfad/fx.js', '/js/desktop/apps/runenpfad/physics.js', '/js/desktop/apps/runenpfad/behaviors.js',
                '/js/desktop/apps/runenpfad/bosses.js', '/js/desktop/apps/runenpfad/variety.js', '/js/desktop/apps/runenpfad/profile.js', '/js/desktop/apps/runenpfad/runes.js',
                '/js/desktop/apps/runenpfad/zones.js', '/js/desktop/apps/runenpfad/zones-extra.js', '/js/desktop/apps/runenpfad/gauntlets.js', '/js/desktop/apps/runenpfad/swing.js',
                '/js/desktop/apps/runenpfad/puzzles.js', '/js/desktop/apps/runenpfad/dragons.js', '/js/desktop/apps/runenpfad/npcs.js', '/js/desktop/apps/runenpfad/npc-story.js',
                '/js/desktop/apps/runenpfad/npc-story-late.js', '/js/desktop/apps/runenpfad/dialogue.js', '/js/desktop/apps/runenpfad/trade.js', '/js/desktop/apps/runenpfad/duel-patterns.js',
                '/js/desktop/apps/runenpfad/duel.js', '/js/desktop/apps/runenpfad/place-rooms.js', '/js/desktop/apps/runenpfad/interior-mobs.js', '/js/desktop/apps/runenpfad/interior-bosses.js',
                '/js/desktop/apps/runenpfad/interior-things.js', '/js/desktop/apps/runenpfad/deep-mobs.js', '/js/desktop/apps/runenpfad/brandur.js', '/js/desktop/apps/runenpfad/interior.js',
                '/js/desktop/apps/runenpfad/places.js', '/js/desktop/apps/runenpfad/folk.js', '/js/desktop/apps/runenpfad/folk-story.js', '/js/desktop/apps/runenpfad/journal-story.js',
                '/js/desktop/apps/runenpfad/ember-story.js', '/js/desktop/apps/runenpfad/ember-story-folk.js', '/js/desktop/apps/runenpfad/village-rooms.js', '/js/desktop/apps/runenpfad/place-rooms-deep.js',
                '/js/desktop/apps/runenpfad/deeps-rooms.js', '/js/desktop/apps/runenpfad/village.js', '/js/desktop/apps/runenpfad/cutscenes.js', '/js/desktop/apps/runenpfad/chronicle.js',
                '/js/desktop/apps/runenpfad/ember.js', '/js/desktop/apps/runenpfad/crafts.js', '/js/desktop/apps/runenpfad/dice.js', '/js/desktop/apps/runenpfad/bounties.js',
                '/js/desktop/apps/runenpfad/levels.js', '/js/desktop/apps/runenpfad/levels-sky.js', '/js/desktop/apps/runenpfad/tower.js', '/js/desktop/apps/runenpfad/combat.js',
                '/js/desktop/apps/runenpfad/moves.js', '/js/desktop/apps/runenpfad/sim.js', '/js/desktop/apps/runenpfad/audio-dsp.js', '/js/desktop/apps/runenpfad/sfx.js',
                '/js/desktop/apps/runenpfad/sfx-rooms.js', '/js/desktop/apps/runenpfad/sfx-deeps.js', '/js/desktop/apps/runenpfad/sfx-sky.js', '/js/desktop/apps/runenpfad/audio-mix.js',
                '/js/desktop/apps/runenpfad/audio.js', '/js/desktop/apps/runenpfad/music-voices.js', '/js/desktop/apps/runenpfad/music.js', '/js/desktop/apps/runenpfad/music-scores.js',
                '/js/desktop/apps/runenpfad/duel-music.js', '/js/desktop/apps/runenpfad/place-music.js', '/js/desktop/apps/runenpfad/story-music.js', '/js/desktop/apps/runenpfad/deeps-music.js',
                '/js/desktop/apps/runenpfad/music-sky.js', '/js/desktop/apps/runenpfad/backdrops.js', '/js/desktop/apps/runenpfad/backdrops-biomes.js', '/js/desktop/apps/runenpfad/parallax-art.js',
                '/js/desktop/apps/runenpfad/atmosphere.js', '/js/desktop/apps/runenpfad/decor.js', '/js/desktop/apps/runenpfad/art.js', '/js/desktop/apps/runenpfad/props-art.js',
                '/js/desktop/apps/runenpfad/set-pieces.js', '/js/desktop/apps/runenpfad/hero-art.js', '/js/desktop/apps/runenpfad/actors.js', '/js/desktop/apps/runenpfad/stage-art.js',
                '/js/desktop/apps/runenpfad/sky-art.js', '/js/desktop/apps/runenpfad/npc-view.js', '/js/desktop/apps/runenpfad/duel-view.js', '/js/desktop/apps/runenpfad/place-view.js',
                '/js/desktop/apps/runenpfad/interior-bake.js', '/js/desktop/apps/runenpfad/interior-things-view.js', '/js/desktop/apps/runenpfad/brandur-view.js', '/js/desktop/apps/runenpfad/deeps-map-view.js',
                '/js/desktop/apps/runenpfad/interior-view.js', '/js/desktop/apps/runenpfad/cutscene-view.js', '/js/desktop/apps/runenpfad/postfx.js', '/js/desktop/apps/runenpfad/camera-rig.js',
                '/js/desktop/apps/runenpfad/pixel-forms.js', '/js/desktop/apps/runenpfad/canopy.js', '/js/desktop/apps/runenpfad/rune-light.js',
                '/js/desktop/apps/runenpfad/feel-fx.js', '/js/desktop/apps/runenpfad/view.js', '/js/desktop/apps/runenpfad/hud.js', '/js/desktop/apps/runenpfad/dialogue-ui.js',
                '/js/desktop/apps/runenpfad/worldmap-ui.js', '/js/desktop/apps/runenpfad/cutscene-ui.js', '/js/desktop/apps/runenpfad/crafts-ui.js', '/js/desktop/apps/runenpfad/games-ui.js',
                '/js/desktop/apps/runenpfad/shop-ui.js', '/js/desktop/apps/runenpfad/tower-ui.js', '/js/desktop/apps/runenpfad/input.js', '/js/desktop/apps/runenpfad/gamepad.js',
                '/js/desktop/apps/runenpfad/echo.js', '/js/desktop/apps/runenpfad/echo-audio.js',
                '/js/desktop/apps/runenpfad/vista-life.js', '/js/desktop/apps/runenpfad/echo-view.js', '/js/desktop/apps/runenpfad/echo-ui.js',
                '/js/desktop/apps/runenpfad/app.js'
            ]
        },
        'aura-drift': {
            styles: appStyles('/css/desktop-app-aura-drift.css'),
            scripts: [
                '/js/vendor/aura-drift/three-runtime.js',
                '/js/desktop/apps/aura-drift-core.js',
                '/js/desktop/apps/aura-drift-physics.js',
                '/js/desktop/apps/aura-drift-track.js',
                '/js/desktop/apps/aura-drift-style.js',
                '/js/desktop/apps/aura-drift-conditions.js',
                '/js/desktop/apps/aura-drift-tricks.js',
                '/js/desktop/apps/aura-drift-features.js',
                '/js/desktop/apps/aura-drift-spider-ai.js',
                '/js/desktop/apps/aura-drift-zombie.js',
                '/js/desktop/apps/aura-drift-weapons.js',
                '/js/desktop/apps/aura-drift-projectiles.js',
                '/js/desktop/apps/aura-drift-modes.js',
                '/js/desktop/apps/aura-drift-ai.js',
                '/js/desktop/apps/aura-drift-race.js',
                '/js/desktop/apps/aura-drift-banter.js',
                '/js/desktop/apps/aura-drift-camera.js',
                '/js/desktop/apps/aura-drift-look.js',
                '/js/desktop/apps/aura-drift-assets.js',
                '/js/desktop/apps/aura-drift-surfaces.js',
                '/js/desktop/apps/aura-drift-ground.js',
                '/js/desktop/apps/aura-drift-cars.js',
                '/js/desktop/apps/aura-drift-scenery.js',
                '/js/desktop/apps/aura-drift-render.js',
                '/js/desktop/apps/aura-drift-terrain.js',
                '/js/desktop/apps/aura-drift-road.js',
                '/js/desktop/apps/aura-drift-wet.js',
                '/js/desktop/apps/aura-drift-sky.js',
                '/js/desktop/apps/aura-drift-envmap.js',
                '/js/desktop/apps/aura-drift-bridges.js',
                '/js/desktop/apps/aura-drift-foliage.js',
                '/js/desktop/apps/aura-drift-city.js',
                '/js/desktop/apps/aura-drift-props.js',
                '/js/desktop/apps/aura-drift-heroes.js',
                '/js/desktop/apps/aura-drift-env-fx.js',
                '/js/desktop/apps/aura-drift-ambient.js',
                '/js/desktop/apps/aura-drift-pet-decor.js',
                '/js/desktop/apps/aura-drift-landmarks.js',
                '/js/desktop/apps/aura-drift-flora.js',
                '/js/desktop/apps/aura-drift-flora-pack.js',
                '/js/desktop/apps/aura-drift-spider.js',
                '/js/desktop/apps/aura-drift-zombie-view.js',
                '/js/desktop/apps/aura-drift-weapon-meshes.js',
                '/js/desktop/apps/aura-drift-animals.js',
                '/js/desktop/apps/aura-drift-pickups.js',
                '/js/desktop/apps/aura-drift-actors.js',
                '/js/desktop/apps/aura-drift-carlight.js',
                '/js/desktop/apps/aura-drift-paint.js',
                '/js/desktop/apps/aura-drift-fx-resources.js',
                '/js/desktop/apps/aura-drift-fx.js',
                '/js/desktop/apps/aura-drift-flames.js',
                '/js/desktop/apps/aura-drift-fx-weapons.js',
                '/js/desktop/apps/aura-drift-post.js',
                '/js/desktop/apps/aura-drift-celebrate.js',
                '/js/desktop/apps/aura-drift-garage.js',
                '/js/desktop/apps/aura-drift-render3d.js',
                '/js/desktop/apps/aura-drift-pictures.js',
                '/js/desktop/apps/aura-drift-hud.js',
                '/js/desktop/apps/aura-drift-hud-fx.js',
                '/js/desktop/apps/aura-drift-hud-widgets.js',
                '/js/desktop/apps/aura-drift-audio-bank.js',
                '/js/desktop/apps/aura-drift-engine.js',
                '/js/desktop/apps/aura-drift-space.js',
                '/js/desktop/apps/aura-drift-audio.js',
                '/js/desktop/apps/aura-drift-music.js',
                '/js/desktop/apps/aura-drift-career.js',
                '/js/desktop/apps/aura-drift-ui.js',
                '/js/desktop/apps/aura-drift-ui-cards.js',
                '/js/desktop/apps/aura-drift-ui-career.js',
                '/js/desktop/apps/aura-drift-woof-lines.js',
                '/js/desktop/apps/aura-drift-woof.js',
                '/js/desktop/apps/aura-drift-shell-support.js',
                '/js/desktop/apps/aura-drift.js'
            ]
        },
        startrader: {
            styles: appStyles('/css/desktop-app-startrader.css', '/css/desktop-app-startrader-hub.css', '/css/desktop-app-startrader-screens.css', '/css/desktop-app-startrader-talk.css', '/css/desktop-app-startrader-map.css', '/css/desktop-app-startrader-flight.css', '/css/desktop-app-startrader-life.css', '/css/desktop-app-startrader-bar.css'),
            scripts: [
                '/js/vendor/aura-drift/three-runtime.js',
                '/js/desktop/apps/startrader/core.js',
                '/js/desktop/apps/startrader/rng.js',
                '/js/desktop/apps/startrader/names.js',
                '/js/desktop/apps/startrader/data-goods.js',
                '/js/desktop/apps/startrader/data-hulls.js',
                '/js/desktop/apps/startrader/data-equipment.js',
                '/js/desktop/apps/startrader/data-species.js',
                '/js/desktop/apps/startrader/galaxy.js',
                '/js/desktop/apps/startrader/galaxy-layout.js',
                '/js/desktop/apps/startrader/galaxy-attrs.js',
                '/js/desktop/apps/startrader/galaxy-routes.js',
                '/js/desktop/apps/startrader/factions.js',
                '/js/desktop/apps/startrader/diplomacy.js',
                '/js/desktop/apps/startrader/ships.js',
                '/js/desktop/apps/startrader/economy.js',
                '/js/desktop/apps/startrader/economy-trade.js',
                '/js/desktop/apps/startrader/events.js',
                '/js/desktop/apps/startrader/npc.js',
                '/js/desktop/apps/startrader/player.js',
                '/js/desktop/apps/startrader/player-services.js',
                '/js/desktop/apps/startrader/law.js',
                '/js/desktop/apps/startrader/missions-data.js',
                '/js/desktop/apps/startrader/missions-gen.js',
                '/js/desktop/apps/startrader/missions.js',
                '/js/desktop/apps/startrader/missions-spawn.js',
                '/js/desktop/apps/startrader/dialogue-data.js',
                '/js/desktop/apps/startrader/dialogue-data-port.js',
                '/js/desktop/apps/startrader/dialogue-vars.js',
                '/js/desktop/apps/startrader/dialogue.js',
                '/js/desktop/apps/startrader/sim-services.js',
                '/js/desktop/apps/startrader/sim.js',
                '/js/desktop/apps/startrader/sim-flight.js',
                '/js/desktop/apps/startrader/sim-weapons.js',
                '/js/desktop/apps/startrader/sim-weapons-hit.js',
                '/js/desktop/apps/startrader/sim-ai.js',
                '/js/desktop/apps/startrader/sim-ai-roles.js',
                '/js/desktop/apps/startrader/sim-traffic.js',
                '/js/desktop/apps/startrader/sim-hails.js',
                '/js/desktop/apps/startrader/sim-travel.js',
                '/js/desktop/apps/startrader/world.js',
                '/js/desktop/apps/startrader/course.js',
                '/js/desktop/apps/startrader/guide.js',
                '/js/desktop/apps/startrader/save-clamp.js',
                '/js/desktop/apps/startrader/save.js',
                '/js/desktop/apps/startrader/signals-data.js',
                '/js/desktop/apps/startrader/signals.js',
                '/js/desktop/apps/startrader/sim-mining.js',
                '/js/desktop/apps/startrader/crew.js',
                '/js/desktop/apps/startrader/legends.js',
                '/js/desktop/apps/startrader/dice.js',
                '/js/desktop/apps/startrader/deals.js',
                '/js/desktop/apps/startrader/next-step.js',
                '/js/desktop/apps/startrader/sim-assist.js',
                '/js/desktop/apps/startrader/art.js',
                '/js/desktop/apps/startrader/portraits.js',
                '/js/desktop/apps/startrader/planet-pixels.js',
                '/js/desktop/apps/startrader/planet-art.js',
                '/js/desktop/apps/startrader/ship-art.js',
                '/js/desktop/apps/startrader/prop-art.js',
                '/js/desktop/apps/startrader/sfx-recipes.js',
                '/js/desktop/apps/startrader/sfx.js',
                '/js/desktop/apps/startrader/sfx-samples.js',
                '/js/desktop/apps/startrader/music-tracks.js',
                '/js/desktop/apps/startrader/music.js',
                '/js/desktop/apps/startrader/music-recorded.js',
                '/js/desktop/apps/startrader/ui-kit-text.js',
                '/js/desktop/apps/startrader/ui-kit.js',
                '/js/desktop/apps/startrader/ui-kit-icons.js',
                '/js/desktop/apps/startrader/input.js',
                '/js/desktop/apps/startrader/hud-radar.js',
                '/js/desktop/apps/startrader/hud.js',
                '/js/desktop/apps/startrader/hud-guide.js',
                '/js/desktop/apps/startrader/hud-actions.js',
                '/js/desktop/apps/startrader/view-pick.js',
                '/js/desktop/apps/startrader/view2d-fx.js',
                '/js/desktop/apps/startrader/sky-palette.js',
                '/js/desktop/apps/startrader/view2d-sky.js',
                '/js/desktop/apps/startrader/view2d-scene.js',
                '/js/desktop/apps/startrader/view2d-ships.js',
                '/js/desktop/apps/startrader/view2d-wonders.js',
                '/js/desktop/apps/startrader/view2d.js',
                '/js/desktop/apps/startrader/models-props.js',
                '/js/desktop/apps/startrader/models.js',
                '/js/desktop/apps/startrader/view3d-star.js',
                '/js/desktop/apps/startrader/view3d-sky.js',
                '/js/desktop/apps/startrader/view3d-planet-shaders.js',
                '/js/desktop/apps/startrader/view3d-planets.js',
                '/js/desktop/apps/startrader/view3d-wonders.js',
                '/js/desktop/apps/startrader/view3d-ships.js',
                '/js/desktop/apps/startrader/view3d-fx-shaders.js',
                '/js/desktop/apps/startrader/view3d-fx-particles.js',
                '/js/desktop/apps/startrader/view3d-fx.js',
                '/js/desktop/apps/startrader/view3d-post.js',
                '/js/desktop/apps/startrader/view3d-hyper.js',
                '/js/desktop/apps/startrader/view3d-cameras.js',
                '/js/desktop/apps/startrader/view3d.js',
                '/js/desktop/apps/startrader/ship-viewer.js',
                '/js/desktop/apps/startrader/map-math.js',
                '/js/desktop/apps/startrader/map-view.js',
                '/js/desktop/apps/startrader/map-view-galaxy.js',
                '/js/desktop/apps/startrader/map-view-universe.js',
                '/js/desktop/apps/startrader/map-view-system.js',
                '/js/desktop/apps/startrader/screens-title.js',
                '/js/desktop/apps/startrader/screens-menus.js',
                '/js/desktop/apps/startrader/screens-hub.js',
                '/js/desktop/apps/startrader/screens-guide.js',
                '/js/desktop/apps/startrader/screens-market-deals.js',
                '/js/desktop/apps/startrader/screens-market.js',
                '/js/desktop/apps/startrader/screens-shared.js',
                '/js/desktop/apps/startrader/screens-shipyard.js',
                '/js/desktop/apps/startrader/screens-outfitter-model.js',
                '/js/desktop/apps/startrader/screens-outfitter.js',
                '/js/desktop/apps/startrader/screens-cantina.js',
                '/js/desktop/apps/startrader/screens-admin.js',
                '/js/desktop/apps/startrader/screens-map-model.js',
                '/js/desktop/apps/startrader/screens-map-side.js',
                '/js/desktop/apps/startrader/screens-map.js',
                '/js/desktop/apps/startrader/screens-status.js',
                '/js/desktop/apps/startrader/screens-signal.js',
                '/js/desktop/apps/startrader/screens-crew.js',
                '/js/desktop/apps/startrader/screens-dice.js',
                '/js/desktop/apps/startrader/screens-legends.js',
                '/js/desktop/apps/startrader/screens-comm.js',
                '/js/desktop/apps/startrader/screens-end.js',
                '/js/desktop/apps/startrader/flow-space-view.js',
                '/js/desktop/apps/startrader/flow-space-loading.js',
                '/js/desktop/apps/startrader/flow-space-actions.js',
                '/js/desktop/apps/startrader/flow-space-audio.js',
                '/js/desktop/apps/startrader/flow-space.js',
                '/js/desktop/apps/startrader/flow-keys.js',
                '/js/desktop/apps/startrader/flow-logic.js',
                '/js/desktop/apps/startrader/flow.js',
                '/js/desktop/apps/startrader/app.js'
            ]
        },
        'aura-saga': {
            styles: appStyles('/css/desktop-app-aura-saga.css'),
            scripts: [
                '/js/desktop/apps/aura-saga/core.js', '/js/desktop/apps/aura-saga/rng.js', '/js/desktop/apps/aura-saga/pack-schema.js', '/js/desktop/apps/aura-saga/pack.js',
                '/js/desktop/apps/aura-saga/rules.js', '/js/desktop/apps/aura-saga/text.js', '/js/desktop/apps/aura-saga/world.js', '/js/desktop/apps/aura-saga/state.js',
                '/js/desktop/apps/aura-saga/dialogue.js', '/js/desktop/apps/aura-saga/commands.js', '/js/desktop/apps/aura-saga/engine.js', '/js/desktop/apps/aura-saga/triggers.js',
                '/js/desktop/apps/aura-saga/lexicon.js', '/js/desktop/apps/aura-saga/parser.js', '/js/desktop/apps/aura-saga/director.js', '/js/desktop/apps/aura-saga/ai-validate.js',
                '/js/desktop/apps/aura-saga/save-core.js', '/js/desktop/apps/aura-saga/words.js', '/js/desktop/apps/aura-saga/sentence.js', '/js/desktop/apps/aura-saga/offers.js',
                '/js/desktop/apps/aura-saga/scene.js', '/js/desktop/apps/aura-saga/pacing.js', '/js/desktop/apps/aura-saga/interlude.js', '/js/desktop/apps/aura-saga/log-core.js',
                '/js/desktop/apps/aura-saga/prefs.js', '/js/desktop/apps/aura-saga/kit.js', '/js/desktop/apps/aura-saga/net.js', '/js/desktop/apps/aura-saga/i18n.js',
                '/js/desktop/apps/aura-saga/save.js', '/js/desktop/apps/aura-saga/ai-client.js', '/js/desktop/apps/aura-saga/art.js', '/js/desktop/apps/aura-saga/stage-paint.js',
                '/js/desktop/apps/aura-saga/stage-grade.js', '/js/desktop/apps/aura-saga/stage-fx.js', '/js/desktop/apps/aura-saga/stage-sprites.js', '/js/desktop/apps/aura-saga/stage.js',
                '/js/desktop/apps/aura-saga/audio-synth.js', '/js/desktop/apps/aura-saga/audio-music.js', '/js/desktop/apps/aura-saga/audio-ambience.js', '/js/desktop/apps/aura-saga/audio-voice.js',
                '/js/desktop/apps/aura-saga/audio.js', '/js/desktop/apps/aura-saga/narrator.js', '/js/desktop/apps/aura-saga/ui-log.js', '/js/desktop/apps/aura-saga/ui-input.js',
                '/js/desktop/apps/aura-saga/ui-actions.js', '/js/desktop/apps/aura-saga/ui-hud.js', '/js/desktop/apps/aura-saga/ui-panels.js', '/js/desktop/apps/aura-saga/ui-page.js',
                '/js/desktop/apps/aura-saga/ui-shelf.js', '/js/desktop/apps/aura-saga/ui-menu.js', '/js/desktop/apps/aura-saga/flow-queue.js', '/js/desktop/apps/aura-saga/flow-input.js',
                '/js/desktop/apps/aura-saga/flow-ai.js', '/js/desktop/apps/aura-saga/flow-play.js', '/js/desktop/apps/aura-saga/flow.js', '/js/desktop/apps/aura-saga/app.js'
            ]
        },
        beyond: {
            styles: appStyles('/css/desktop-app-beyond.css'),
            scripts: [
                '/js/desktop/apps/beyond/core.js', '/js/desktop/apps/beyond/i18n.js', '/js/desktop/apps/beyond/net.js', '/js/desktop/apps/beyond/store.js',
                '/js/desktop/apps/beyond/art.js', '/js/desktop/apps/beyond/home.js', '/js/desktop/apps/beyond/stuhkreis.js',
                '/js/desktop/apps/beyond/scene-sound.js', '/js/desktop/apps/beyond/cinema.js', '/js/desktop/apps/beyond/incognito.js',
                '/js/desktop/apps/beyond/oracle.js', '/js/desktop/apps/beyond/episode.js', '/js/desktop/apps/beyond/studio.js',
                '/js/desktop/apps/beyond/robinson-world.js', '/js/desktop/apps/beyond/robinson-terrain.js',
                '/js/desktop/apps/beyond/robinson-render.js', '/js/desktop/apps/beyond/robinson-anim.js',
                '/js/desktop/apps/beyond/robinson-log.js', '/js/desktop/apps/beyond/app.js'
            ]
        },
        infra: { styles: appStyles('/css/desktop-app-infra.css', '/css/desktop-app-infra-canvas.css'), scripts: ['/js/desktop/apps/infra-model.js', '/js/desktop/apps/infra-lanes.js', '/js/desktop/apps/infra-store.js', '/js/desktop/apps/infra-picker.js', '/js/desktop/apps/infra-canvas.js', '/js/desktop/apps/infra-gestures.js', '/js/desktop/apps/infra-arrange.js', '/js/desktop/apps/infra-library.js', '/js/desktop/apps/infra-cleanup.js', '/js/desktop/apps/infra-inspector-forms.js', '/js/desktop/apps/infra-inspector.js', '/js/desktop/apps/infra-table.js', '/js/desktop/apps/infra-dialogs.js', '/js/desktop/apps/infra-import.js', '/js/desktop/apps/infra-menus.js', '/js/desktop/apps/infra.js'] },
        radar: {
            styles: appStyles('/css/desktop-app-radar.css', '/css/desktop-app-radar-stage.css', '/css/desktop-app-radar-views.css', '/css/desktop-app-radar-monitors.css'),
            scripts: [
                '/js/desktop/apps/radar/radar-core.js',
                '/js/desktop/apps/radar/radar-api.js',
                '/js/desktop/apps/radar/radar-audio.js',
                '/js/desktop/apps/radar/radar-ui.js',
                '/js/desktop/apps/radar/radar-scope-draw.js',
                '/js/desktop/apps/radar/radar-scope.js',
                '/js/desktop/apps/radar/radar-topology.js',
                '/js/desktop/apps/radar/radar-stage.js',
                '/js/desktop/apps/radar/radar-views.js',
                '/js/desktop/apps/radar/radar-inspector-tabs.js',
                '/js/desktop/apps/radar/radar-inspector.js',
                '/js/desktop/apps/radar/radar-overview.js',
                '/js/desktop/apps/radar/radar-strip.js',
                '/js/desktop/apps/radar/radar-deck.js',
                '/js/desktop/apps/radar/radar-actions.js',
                '/js/desktop/apps/radar/radar-monitors.js',
                '/js/desktop/apps/radar/radar.js'
            ]
        },
        'ruview': { styles: appStyles('/css/ruview.css'), scripts: ['/js/desktop/apps/ruview-model.js', '/js/desktop/apps/ruview-store.js', '/js/desktop/apps/ruview-views.js', '/js/desktop/apps/ruview.js'] },
        'docker-manager': { styles: appStyles('/css/xterm.css', '/css/desktop-app-docker-manager.css', '/css/desktop-app-docker-manager-overview.css', '/css/desktop-app-docker-manager-containers.css', '/css/desktop-app-docker-manager-map.css', '/css/desktop-app-docker-manager-resources.css'), scripts: ['/js/vendor/xterm.min.js', '/js/vendor/xterm-addon-fit.min.js', '/js/desktop/apps/docker-manager-model.js', '/js/desktop/apps/docker-manager-stack-model.js', '/js/desktop/apps/docker-manager-groups.js', '/js/desktop/apps/docker-manager-charts.js', '/js/desktop/apps/docker-manager-insight.js', '/js/desktop/apps/docker-manager-topology.js', '/js/desktop/apps/docker-manager-store.js', '/js/desktop/apps/docker-manager-live.js', '/js/desktop/apps/docker-manager-views.js', '/js/desktop/apps/docker-manager-stacks.js', '/js/desktop/apps/docker-manager-editor.js', '/js/desktop/apps/docker-manager-ops.js', '/js/desktop/apps/docker-manager-logs.js', '/js/desktop/apps/docker-manager-terminal.js', '/js/desktop/apps/docker-manager-panes.js', '/js/desktop/apps/docker-manager-palette.js', '/js/desktop/apps/docker-manager-dialogs.js', '/js/desktop/apps/docker-manager-newstack.js', '/js/desktop/apps/docker-manager-overview.js', '/js/desktop/apps/docker-manager-containers.js', '/js/desktop/apps/docker-manager-map.js', '/js/desktop/apps/docker-manager-resources.js', '/js/desktop/apps/docker-manager-shell.js', '/js/desktop/apps/docker-manager.js'] },
        'ha-switchboard': { styles: appStyles('/css/ha-switchboard.css'), scripts: ['/js/desktop/apps/ha-switchboard.js'] },
        'fritz-deluxe': {
            styles: appStyles('/css/desktop-app-fritz-deluxe.css'),
            scripts: ['/js/desktop/apps/fritz-tv.js', '/js/desktop/apps/fritz-deluxe.js']
        },
        'files': {
            styles: appStyles('/css/desktop-app-file-manager.css'),
            scripts: ['/js/desktop/bundles/file-manager.bundle.js']
        },
        'editor': {
            styles: appStyles('/css/desktop-app-office.css')
        },
        'writer': {
            styles: appStyles('/js/vendor/writer/engine.css', '/css/desktop-form-dialog.css', '/css/desktop-app-writer.css'),
            scripts: ['/js/vendor/purify.min.js', '/js/vendor/marked.min.js', '/js/desktop/apps/writer-session.js', '/js/desktop/apps/writer-layout.js', '/js/desktop/apps/writer-templates.js', '/js/desktop/apps/writer-pdf.js', '/js/desktop/apps/writer-objects.js', '/js/desktop/apps/writer-commands.js', '/js/desktop/shared/form-dialog.js', '/js/desktop/apps/writer-toolbar.js', '/js/desktop/apps/writer-dialogs.js', '/js/desktop/apps/writer-menus.js', '/js/desktop/apps/writer-context.js','/js/desktop/apps/writer-panels.js', '/js/desktop/apps/writer.js']
        },
        'sheets': {
            styles: appStyles('/js/vendor/sheets/engine.css', '/css/desktop-app-sheets.css'),
            scripts: ['/chart.min.js', '/js/desktop/apps/writer-session.js', '/js/desktop/apps/sheets-data.js', '/js/desktop/apps/sheets-panels.js', '/js/desktop/apps/sheets-charts.js', '/js/desktop/apps/sheets-images.js', '/js/desktop/apps/sheets.js']
        },
        'settings': { styles: appStyles('/css/desktop-app-settings.css'), scripts: ['/js/desktop/apps/settings.js'] },
        'calculator': { styles: appStyles('/css/desktop-app-calculator.css'), scripts: ['/js/desktop/apps/calculator.js'] },
        'todo': {
            styles: appStyles('/css/desktop-app-planning.css')
        },
        'calendar': {
            styles: appStyles('/css/desktop-app-calendar.css')
        },
        'music-player': {
            styles: appStyles('/css/desktop-app-planning.css')
        },
        'audio-player': {
            styles: appStyles('/css/desktop-app-audio-player.css'),
            scripts: [
                '/js/desktop/apps/audio-player-kit.js',
                '/js/desktop/apps/audio-player-tags.js',
                '/js/desktop/apps/audio-player-library.js',
                '/js/desktop/apps/audio-player-viz-signal.js',
                '/js/desktop/apps/audio-player-viz-gl.js',
                '/js/desktop/apps/audio-player-viz-cosmos.js',
                '/js/desktop/apps/audio-player-viz-matter.js',
                '/js/desktop/apps/audio-player-viz-worlds.js',
                '/js/desktop/apps/audio-player-viz-shapes.js',
                '/js/desktop/apps/audio-player-visualizer.js',
                '/js/desktop/apps/audio-player-eq.js',
                '/js/desktop/apps/audio-player-engine.js',
                '/js/desktop/apps/audio-player-list.js',
                '/js/desktop/apps/audio-player-wave.js',
                '/js/desktop/apps/audio-player-views.js',
                '/js/desktop/apps/audio-player-panels.js',
                '/js/desktop/apps/audio-player.js'
            ]
        },
        'gallery': {
            styles: appStyles('/css/desktop-app-gallery.css'),
            scripts: [
                '/js/desktop/apps/gallery-library.js',
                '/js/desktop/apps/gallery-metadata.js',
                '/js/desktop/apps/gallery-view.js',
                '/js/desktop/apps/gallery-wallpaper.js',
                '/js/desktop/apps/gallery-menus.js',
                '/js/desktop/apps/gallery-lightbox.js',
                '/js/desktop/apps/gallery.js'
            ]
        },
        'agent-chat': {
            styles: appStyles('/css/desktop-app-chat.css', '/css/chat-modules.css', '/css/hljs-github-dark.min.css', '/css/theme-optics.css'),
            scripts: [
                '/js/vendor/markdown-it.min.js',
                '/js/vendor/highlight.min.js',
                '/js/shared/render-markdown.js',
                '/js/shared/chat-core.js',
                '/js/shared/chat-stream-parser.js',
                '/js/chat/ui-icons.js',
                '/js/chat/modules/mermaid-loader.js',
                '/js/desktop/chat-renderer.js',
                '/js/shared/theme-optics-core.js',
                '/js/desktop/apps/agent-chat-optics-recipes.js',
                '/js/desktop/apps/agent-chat-optics.js',
                '/js/desktop/apps/agent-chat.js'
            ]
        },
        'live-speech': {
            styles: appStyles('/css/realtime-speech.css', '/css/desktop-app-live-speech.css'),
            scripts: [
                '/js/realtime-speech/vendor/ort.wasm.min.js',
                '/js/realtime-speech/silero-vad.js',
                '/js/realtime-speech/audio-engine.js',
                '/js/realtime-speech/provider-common.js',
                '/js/realtime-speech/headset-bridge.js',
                '/js/realtime-speech/provider-openai.js',
                '/js/realtime-speech/provider-xai.js',
                '/js/realtime-speech/provider-gemini.js',
                '/js/realtime-speech/provider-speech-lab.js',
                '/js/realtime-speech/core.js',
                '/js/realtime-speech/avatar.js',
                '/js/realtime-speech/panel.js',
                '/js/desktop/apps/live-speech-fx.js',
                '/js/desktop/apps/live-speech.js'
            ]
        },
        'code-studio': {
            styles: appStyles('/css/code-studio.bundle.css', '/css/xterm.css', '/css/learnings.css'),
            scripts: [
                '/js/shared/learnings.js',
                '/js/vendor/xterm.min.js',
                '/js/vendor/xterm-addon-fit.min.js',
                '/js/vendor/xterm-addon-search.min.js',
                '/js/vendor/highlight.min.js',
                '/js/vendor/markdown-it.min.js',
                '/js/vendor/purify.min.js',
                '/js/shared/chat-stream-parser.js',
                '/js/desktop/bundles/code-studio.bundle.js'
            ]
        },
        'terminal': {
            styles: appStyles('/css/xterm.css', '/css/desktop-app-terminal.css'),
            scripts: [
                '/js/vendor/xterm.min.js',
                '/js/vendor/xterm-addon-fit.min.js',
                '/js/vendor/xterm-addon-webgl.min.js',
                '/js/desktop/apps/terminal-styles.js',
                '/js/desktop/apps/terminal-crt.js',
                '/js/desktop/apps/terminal-audio.js',
                '/js/desktop/apps/terminal-text.js',
                '/js/desktop/apps/terminal-geometry.js',
                '/js/desktop/apps/terminal-modem.js',
                '/js/desktop/apps/terminal-retronet-directory.js',
                '/js/desktop/apps/terminal-retronet-session.js',
                '/js/desktop/apps/terminal-retronet-entries.js',
                '/js/desktop/apps/terminal.js'
            ]
        },
        'notes': {
            styles: appStyles('/js/vendor/notes/engine.css', '/css/desktop-app-notes.css', '/css/desktop-app-notes-nav.css', '/css/hljs-github.min.css'),
            scripts: [
                '/js/vendor/marked.min.js',
                '/js/vendor/purify.min.js',
                '/js/vendor/highlight.min.js',
                '/js/desktop/apps/notes-frontmatter.js',
                '/js/desktop/apps/notes-index.js',
                '/js/desktop/apps/notes-templates.js',
                '/js/desktop/apps/writer-session.js',
                '/js/desktop/apps/notes-editor.js',
                '/js/desktop/apps/notes-panels.js',
                '/js/desktop/apps/notes-sidebar.js',
                '/js/desktop/apps/notes-palette.js',
                '/js/desktop/apps/notes-graph.js',
                '/js/desktop/apps/notes.js'
            ]
        },
        'tresor': { styles: appStyles('/css/desktop-app-tresor.css'), scripts: ['/js/desktop/apps/tresor.js'] },
        'radio': {
            styles: appStyles('/css/radio.css'),
            scripts: ['/js/desktop/apps/radio.js']
        },
        'rtl-sdr': {
            styles: appStyles('/css/desktop-app-rtl-sdr.css'),
            scripts: ['/js/desktop/apps/rtl-sdr-runtime.js', '/js/desktop/apps/rtl-sdr-panel.js', '/js/desktop/apps/rtl-sdr-scope.js', '/js/desktop/apps/rtl-sdr.js']
        },
        'bluetooth': {
            styles: appStyles('/css/desktop-app-bluetooth.css'),
            scripts: ['/js/desktop/apps/bluetooth-views.js', '/js/desktop/apps/bluetooth.js']
        },
        'personal-radio': {
            styles: appStyles('/css/desktop-app-personal-radio.css'),
            scripts: ['/js/desktop/apps/personal-radio-player.js', '/js/desktop/apps/personal-radio-runtime.js', '/js/desktop/apps/personal-radio-settings.js', '/js/desktop/apps/personal-radio.js']
        },
        'synth-studio': {
            styles: appStyles('/css/desktop-app-synth-studio.css', '/css/desktop-app-synth-studio-frame.css', '/css/desktop-app-synth-studio-arrange.css', '/css/desktop-app-synth-studio-sound.css', '/css/desktop-app-synth-studio-mixer.css', '/css/desktop-app-synth-studio-perform.css', '/css/desktop-app-synth-studio-strudel.css', '/css/desktop-app-synth-studio-rb338.css', '/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css', '/css/desktop-app-synth-studio-speech.css'),
            scripts: ['/js/desktop/apps/writer-session.js', '/js/vendor/synth-studio/gm-data.js', '/js/desktop/apps/synth-studio-presets.js', '/js/desktop/apps/synth-studio-designer.js', '/js/vendor/synth-studio/tone-midi-2.0.28.bundle.js', '/js/desktop/apps/synth-studio-model.js', '/js/desktop/apps/synth-studio-demo-songs.js', '/js/desktop/apps/synth-studio-fx.js', '/js/desktop/apps/synth-studio-music.js', '/js/desktop/apps/synth-studio-voices.js', '/js/desktop/apps/synth-studio-audio.js', '/js/desktop/apps/synth-studio-export.js', '/js/desktop/apps/synth-studio-midi.js', '/js/desktop/apps/synth-studio-storage.js', '/js/desktop/apps/synth-studio-roll.js', '/js/desktop/apps/synth-studio-editor.js', '/js/desktop/apps/synth-studio-controls.js', '/js/desktop/apps/synth-studio-curves.js', '/js/desktop/apps/synth-studio-icons.js', '/js/desktop/apps/synth-studio-ticker.js', '/js/desktop/apps/synth-studio-shell.js', '/js/desktop/apps/synth-studio-library.js', '/js/desktop/apps/synth-studio-sound-browser.js', '/js/desktop/apps/synth-studio-sound-rack.js', '/js/desktop/apps/synth-studio-sound-kinds.js', '/js/desktop/apps/synth-studio-sound.js', '/js/desktop/apps/synth-studio-mixer.js', '/js/desktop/apps/synth-studio-params.js', '/js/desktop/apps/synth-studio-clips.js', '/js/desktop/apps/synth-studio-dock.js', '/js/desktop/apps/synth-studio-overview.js', '/js/desktop/apps/synth-studio-keyboard.js', '/js/desktop/apps/synth-studio-workspace.js', '/js/desktop/apps/synth-studio-compose.js', '/js/desktop/apps/synth-studio-performance.js', '/js/desktop/apps/synth-studio-stage.js', '/js/desktop/apps/synth-studio-strudel.js', '/js/desktop/apps/synth-studio-rb338-model.js', '/js/desktop/apps/synth-studio-rb338-host.js', '/js/desktop/bundles/synth-studio-rb338.bundle.js', '/js/desktop/apps/synth-studio-tracker-abi.js', '/js/desktop/apps/synth-studio-tracker-model.js', '/js/desktop/apps/synth-studio-tracker-host.js', '/js/desktop/bundles/synth-studio-tracker.bundle.js', '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio-speech-abi.js', '/js/desktop/apps/synth-studio-speech-lexicon.js', '/js/desktop/apps/synth-studio-speech-text.js', '/js/desktop/apps/synth-studio-speech-chips.js', '/js/desktop/apps/synth-studio-speech-ti99.js', '/js/desktop/apps/synth-studio-speech-pitch.js', '/js/desktop/apps/synth-studio-speech-score.js', '/js/desktop/apps/synth-studio-speech-host.js', '/js/desktop/bundles/synth-studio-speech.bundle.js', '/js/desktop/apps/synth-studio.js']
        },
        'video-studio': {
            styles: appStyles('/css/desktop-app-video-studio.css', '/css/desktop-app-video-studio-controls.css', '/css/desktop-app-video-studio-library.css', '/css/desktop-app-video-studio-stage.css', '/css/desktop-app-video-studio-inspector.css', '/css/desktop-app-video-studio-timeline.css', '/css/desktop-app-video-studio-colour.css', '/css/desktop-app-video-studio-export.css', '/css/desktop-app-video-studio-plan.css', '/css/desktop-app-video-studio-start.css', '/css/desktop-app-video-studio-phone.css', '/css/desktop-stickers.css'),
            scripts: ['/js/desktop/shared/sticker-catalog.js', '/js/desktop/shared/sticker-library.js', '/js/desktop/apps/video-studio-icons.js', '/js/desktop/apps/video-studio-time.js', '/js/desktop/apps/video-studio-effects.js', '/js/desktop/apps/video-studio-picture.js', '/js/desktop/apps/video-studio-anim.js', '/js/desktop/apps/video-studio-scope-math.js', '/js/desktop/apps/video-studio-media.js', '/js/desktop/apps/video-studio-gl.js', '/js/desktop/apps/video-studio-shaders.js', '/js/desktop/apps/video-studio-compositor.js', '/js/desktop/apps/video-studio-painter2d.js', '/js/desktop/apps/video-studio-preview.js', '/js/desktop/apps/video-studio-timeline.js', '/js/desktop/apps/video-studio-ruler.js', '/js/desktop/apps/video-studio-edit.js', '/js/desktop/apps/video-studio-keyframe-edit.js', '/js/desktop/apps/video-studio-navigation.js', '/js/desktop/apps/video-studio-source-edit.js', '/js/desktop/apps/video-studio-folders.js', '/js/desktop/apps/video-studio-inspector.js', '/js/desktop/apps/video-studio-colorwheel.js', '/js/desktop/apps/video-studio-core.js', '/js/desktop/apps/video-studio-workspace.js', '/js/desktop/apps/video-studio-tips.js', '/js/desktop/apps/video-studio-rows.js', '/js/desktop/apps/video-studio-fields.js', '/js/desktop/apps/video-studio-library.js', '/js/desktop/apps/video-studio-effects-library.js', '/js/desktop/apps/video-studio-artwork.js', '/js/desktop/apps/video-studio-jobs.js', '/js/desktop/apps/video-studio-export.js', '/js/desktop/apps/video-studio-stage.js', '/js/desktop/apps/video-studio-mask.js', '/js/desktop/apps/video-studio-editing.js', '/js/desktop/apps/video-studio-keyframes.js', '/js/desktop/apps/video-studio-inspector-effects.js', '/js/desktop/apps/video-studio-source.js', '/js/desktop/apps/video-studio-tracks.js', '/js/desktop/apps/video-studio-markers.js', '/js/desktop/apps/video-studio-transport.js', '/js/desktop/apps/video-studio-jog.js', '/js/desktop/apps/video-studio-rangerender.js', '/js/desktop/apps/video-studio-scopes.js', '/js/desktop/apps/video-studio-grade.js', '/js/desktop/apps/video-studio-colour.js', '/js/desktop/apps/video-studio-clip-canvas.js', '/js/desktop/apps/video-studio-clip-handles.js', '/js/desktop/apps/video-studio-meter.js', '/js/desktop/apps/video-studio-derive.js', '/js/desktop/apps/video-studio-projects.js', '/js/desktop/apps/video-studio-mediabin.js', '/js/desktop/apps/video-studio-menus.js', '/js/desktop/apps/video-studio-start.js', '/js/desktop/apps/video-studio-palette.js', '/js/desktop/apps/video-studio-phone.js', '/js/desktop/apps/video-studio-plan-board.js', '/js/desktop/apps/video-studio-plan.js', '/js/desktop/apps/video-studio-layout.js', '/js/desktop/apps/video-studio.js']
        },
        'teevee': {
            styles: appStyles('/css/teevee.css'),
            scripts: ['/js/vendor/hls.min.js', '/js/desktop/core/media-helpers.js', '/js/desktop/apps/teevee-crt.js', '/js/desktop/apps/teevee-catalog.js', '/js/desktop/apps/teevee-playback.js', '/js/desktop/apps/fritz-tv.js', '/js/desktop/apps/teevee.js']
        },
        'looper': {
            styles: appStyles('/css/desktop-app-looper.css'),
            scripts: ['/js/desktop/apps/looper-monitor.js', '/js/desktop/apps/looper.js']
        },
        'easydrag': {
            styles: appStyles('/css/desktop-app-easydrag.css'),
            modules: ['/js/vendor/pdf.min.js'],
            scripts: [
                '/js/desktop/apps/easydrag-core.js',
                '/js/desktop/apps/easydrag-format.js',
                '/js/desktop/apps/easydrag-status.js',
                '/js/desktop/apps/easydrag-kit.js',
                '/js/desktop/apps/easydrag-icons.js',
                '/js/desktop/apps/easydrag-actions.js',
                '/js/desktop/apps/easydrag-delight.js',
                '/js/desktop/apps/easydrag-durable.js',
                '/js/desktop/apps/easydrag-template.js',
                '/js/desktop/apps/easydrag-credentials.js',
                '/js/desktop/apps/easydrag-model.js',
                '/js/desktop/apps/easydrag-geometry.js',
                '/js/desktop/apps/easydrag-groups.js',
                '/js/desktop/apps/easydrag-saver.js',
                '/js/desktop/apps/easydrag-card.js',
                '/js/desktop/apps/easydrag-canvas.js',
                '/js/desktop/apps/easydrag-wires.js',
                '/js/desktop/apps/easydrag-interact.js',
                '/js/desktop/apps/easydrag-palette.js',
                '/js/desktop/apps/easydrag-template-field.js',
                '/js/desktop/apps/easydrag-fields-conditions.js',
                '/js/desktop/apps/easydrag-fields.js',
                '/js/desktop/apps/easydrag-forms.js',
                '/js/desktop/apps/easydrag-blocks.js',
                '/js/desktop/apps/easydrag-batches.js',
                '/js/desktop/apps/easydrag-block-fields.js',
                '/js/desktop/apps/easydrag-transform.js',
                '/js/desktop/apps/easydrag-mapping.js',
                '/js/desktop/apps/easydrag-output.js',
                '/js/desktop/apps/easydrag-results.js',
                '/js/desktop/apps/easydrag-inspector-settings.js',
                '/js/desktop/apps/easydrag-inspector-layout.js',
                '/js/desktop/apps/easydrag-detail.js',
                '/js/desktop/apps/easydrag-scenarios.js',
                '/js/desktop/apps/easydrag-testing.js',
                '/js/desktop/apps/easydrag-child-history.js',
                '/js/desktop/apps/easydrag-compare.js',
                '/js/desktop/apps/easydrag-approvals.js',
                '/js/desktop/apps/easydrag-run-stream.js',
                '/js/desktop/apps/easydrag-run-start.js',
                '/js/desktop/apps/easydrag-run-stop.js',
                '/js/desktop/apps/easydrag-run-drawer.js',
                '/js/desktop/apps/easydrag-runs.js',
                '/js/desktop/apps/easydrag-metadata.js',
                '/js/desktop/apps/easydrag-publish.js',
                '/js/desktop/apps/easydrag-credentials-move.js',
                '/js/desktop/apps/easydrag-library-pause.js',
                '/js/desktop/apps/easydrag-pack.js',
                '/js/desktop/apps/easydrag-credentials-purge.js',
                '/js/desktop/apps/easydrag-home-preview.js', '/js/desktop/apps/easydrag-home-toolbar.js', '/js/desktop/apps/easydrag-home-templates.js', '/js/desktop/apps/easydrag-home-grid.js',
                '/js/desktop/apps/easydrag-home.js',
                '/js/desktop/apps/easydrag-dialogs.js',
                '/js/desktop/apps/easydrag-history.js',
                '/js/desktop/apps/easydrag-workspace.js',
                '/js/desktop/apps/easydrag-authoring.js',
                '/js/desktop/apps/easydrag-extraction.js',
                '/js/desktop/apps/easydrag-flow-state.js',
                '/js/desktop/apps/easydrag-pill.js',
                '/js/desktop/apps/easydrag-header.js',
                '/js/desktop/apps/easydrag-dock.js',
                '/js/desktop/apps/easydrag-editor.js',
                '/js/desktop/apps/easydrag.js'
            ]
        },
        'viewer': {
            styles: appStyles('/css/desktop-app-viewer.css'),
            modules: ['/js/vendor/pdf.min.js'],
            scripts: ['/js/vendor/markdown-it.min.js', '/js/vendor/purify.min.js', '/js/desktop/apps/viewer.js']
        },
        'camera': {
            styles: appStyles('/css/camera.css'),
            scripts: ['/js/desktop/apps/camera-creative.js', '/js/desktop/apps/camera.js']
        },
        'game-maker-studio': {
            styles: appStyles('/css/desktop-app-game-maker-studio.css', '/css/learnings.css'),
            scripts: [
                '/js/shared/learnings.js',
                '/js/desktop/apps/game-maker-studio-api.js',
                '/js/desktop/apps/game-maker-studio-activity.js',
                '/js/desktop/apps/game-maker-studio-preview.js',
                '/js/desktop/apps/game-maker-studio-modals.js',
                '/js/desktop/apps/game-maker-studio-forma.js',
                '/js/desktop/apps/game-maker-studio-assets.js',
                '/js/desktop/apps/game-maker-studio-models.js',
                '/js/desktop/apps/game-maker-studio.js'
            ]
        },
        'forma-studio': {
            styles: appStyles('/css/desktop-app-forma-studio.css'),
            scripts: [
                '/js/vendor/three.min.js',
                '/js/vendor/GLTFLoader.min.js',
                '/js/vendor/OrbitControls.min.js',
                '/js/desktop/apps/forma-studio-viewer.js',
                '/js/desktop/apps/forma-studio.js'
            ]
        },
        'cyd-creator': {
            styles: appStyles('/css/desktop-app-cyd-creator.css', '/css/desktop-app-cyd-creator-shell.css', '/css/desktop-app-cyd-creator-code.css', '/css/desktop-app-cyd-creator-designer.css', '/css/desktop-app-cyd-creator-device.css'),
            scripts: [
                '/js/desktop/apps/cyd-creator-core.js',
                '/js/desktop/apps/cyd-creator-api.js',
                '/js/desktop/apps/cyd-creator-events.js',
                '/js/desktop/apps/cyd-creator-geometry.js',
                '/js/desktop/apps/cyd-creator-model.js',
                '/js/desktop/apps/cyd-creator-render.js',
                '/js/desktop/apps/cyd-creator-ui.js',
                '/js/desktop/apps/cyd-creator-thumbs.js',
                '/js/desktop/apps/cyd-creator-canvas.js',
                '/js/desktop/apps/cyd-creator-interact.js',
                '/js/desktop/apps/cyd-creator-palette.js',
                '/js/desktop/apps/cyd-creator-inspector-fields.js',
                '/js/desktop/apps/cyd-creator-icons.js',
                '/js/desktop/apps/cyd-creator-inspector.js',
                '/js/desktop/apps/cyd-creator-screens.js',
                '/js/desktop/apps/cyd-creator-designer.js',
                // CYD Creator plan 4b inserts geometry, model, render, canvas, interact, palette, inspector-fields, inspector, screens, designer above this line.
                '/js/desktop/apps/cyd-creator-code.js',
                '/js/desktop/apps/cyd-creator-simulator.js',
                '/js/desktop/apps/cyd-creator-dock.js',
                '/js/desktop/apps/cyd-creator-agent.js',
                '/js/desktop/apps/cyd-creator-home.js',
                // CYD Creator plan 5 inserts serial, flasher, monitor, devices, transfer here.
                '/js/desktop/apps/cyd-creator-serial.js',
                '/js/desktop/apps/firmware-md5.js',
                '/js/desktop/apps/cyd-creator-flasher.js',
                '/js/desktop/apps/cyd-creator-monitor.js',
                '/js/desktop/apps/cyd-creator-devices.js',
                '/js/desktop/apps/cyd-creator-transfer.js',
                '/js/desktop/apps/cyd-creator-newproject.js',
                '/js/desktop/apps/cyd-creator-toolbar.js',
                '/js/desktop/apps/cyd-creator-panes.js',
                '/js/desktop/apps/cyd-creator-app.js'
            ]
        },
        'sip-phone': {
            styles: appStyles('/css/desktop-app-sip-phone.css'),
            scripts: ['/js/desktop/apps/sip-phone-view.js', '/js/desktop/apps/sip-phone-call.js', '/js/desktop/apps/sip-phone.js']
        },
        'network-cameras': {
            styles: appStyles('/css/desktop-app-network-cameras.css', '/css/desktop-app-network-cameras-detection.css', '/css/go2rtc-tuya.css', '/css/go2rtc-source-form.css'),
            scripts: [
                '/js/go2rtc-tuya.js',
                '/js/go2rtc-source-form.js',
                '/js/desktop/apps/network-cameras-detection-views.js',
                '/js/desktop/apps/network-cameras-detection-zones.js',
                '/js/desktop/apps/network-cameras-detection.js',
                '/js/desktop/apps/network-cameras-media.js',
                '/js/desktop/apps/network-cameras.js'
            ]
        },
        'meshcore': {
            styles: appStyles('/css/desktop-app-meshcore.css'),
            scripts: ['/js/vendor/qrcode.min.js', '/js/desktop/apps/meshcore-device.js', '/js/desktop/apps/meshcore.js']
        },
        'noisemaker': {
            styles: appStyles('/css/desktop-app-noisemaker.css'),
            scripts: ['/js/desktop/apps/noisemaker-menus.js', '/js/desktop/apps/noisemaker-library.js', '/js/desktop/apps/noisemaker-player.js', '/js/desktop/apps/noisemaker-create.js', '/js/desktop/apps/noisemaker.js']
        },
        'zipper': {
            styles: appStyles('/css/zipper.css'),
            scripts: ['/js/desktop/apps/zipper.js']
        },
        'pixel': {
            // pixel-worker.js is loaded by runtime.runJob as a Worker, never as a script; the pixel-lib-*.js files are imported by it too.
            styles: appStyles(
                '/css/pixel.css',
                '/css/desktop-stickers.css',
                '/css/pixel-stickers.css',
                '/css/pixel-layers.css',
                '/css/pixel-filters.css',
                '/css/pixel-generators.css',
                '/css/pixel-cutout.css',
                '/css/pixel-selection.css',
                '/css/pixel-tools-pro.css',
                '/css/pixel-paint.css',
                '/css/pixel-smart.css',
                '/css/pixel-text3d.css'
            ),
            scripts: [
                '/js/desktop/shared/sticker-catalog.js',
                '/js/desktop/shared/sticker-library.js',
                '/js/desktop/apps/pixel-state.js',
                '/js/desktop/apps/pixel-lib-core.js',
                '/js/desktop/apps/pixel-lib-fx.js',
                '/js/desktop/apps/pixel-lib-gen.js',
                '/js/desktop/apps/pixel-lib-cutout.js',
                '/js/desktop/apps/pixel-lib-inpaint.js',
                '/js/desktop/apps/pixel-lib-paint.js',
                '/js/desktop/apps/pixel-lib-wet.js',
                '/js/desktop/apps/pixel-lib-text3d.js',
                '/js/desktop/apps/pixel-core.js',
                '/js/desktop/apps/pixel-qrcode.js',
                '/js/desktop/apps/pixel-view.js',
                '/js/desktop/apps/pixel-canvas.js',
                '/js/desktop/apps/pixel-tools.js',
                '/js/desktop/apps/pixel-actions.js',
                '/js/desktop/apps/pixel-filter-stack.js',
                '/js/desktop/apps/pixel-filters.js',
                '/js/desktop/apps/pixel-events.js',
                '/js/desktop/apps/pixel-stickers.js',
                '/js/desktop/apps/pixel-layers.js',
                '/js/desktop/apps/pixel-selection.js',
                '/js/desktop/apps/pixel-brush.js',
                '/js/desktop/apps/pixel-tools-pro.js',
                '/js/desktop/apps/pixel-paint.js',
                '/js/desktop/apps/pixel-paint-ui.js',
                '/js/desktop/apps/pixel-transform.js',
                '/js/desktop/apps/pixel-generators.js',
                '/js/desktop/apps/pixel-cutout.js',
                '/js/desktop/apps/pixel-smart.js',
                '/js/desktop/apps/pixel-commands.js',
                '/js/desktop/apps/pixel-ora.js',
                '/js/desktop/apps/pixel-text3d-gl.js',
                '/js/desktop/apps/pixel-text3d.js',
                '/js/desktop/apps/pixel-text3d-ui.js',
                '/js/desktop/apps/pixel-email.js',
                '/js/desktop/apps/pixel.js'
            ]
        },
        'galaxa-deluxe': {
            styles: appStyles('/css/galaxa-deluxe.css'),
            scripts: [
                '/js/desktop/apps/galaxa-constants.js',
                '/js/desktop/apps/galaxa-tweens.js',
                '/js/desktop/apps/galaxa-enemy-motion.js',
                '/js/desktop/apps/galaxa-enemy-fx.js',
                '/js/desktop/apps/galaxa-enemy-tactics.js',
                '/js/desktop/apps/galaxa-audio-core.js',
                '/js/desktop/apps/galaxa-audio-sfx.js',
                '/js/desktop/apps/galaxa-audio-music.js',
                '/js/desktop/apps/galaxa-audio.js',
                '/js/desktop/apps/galaxa-sprites.js',
                '/js/desktop/apps/galaxa-content.js',
                '/js/desktop/apps/galaxa-planets.js',
                '/js/desktop/apps/galaxa-background.js',
                '/js/desktop/apps/galaxa-asteroids.js',
                '/js/desktop/apps/galaxa-entities-core.js',
                '/js/desktop/apps/galaxa-entities-spawning.js',
                '/js/desktop/apps/galaxa-entities-behaviors.js',
                '/js/desktop/apps/galaxa-entities-weapons.js',
                '/js/desktop/apps/galaxa-entities-rewards.js',
                '/js/desktop/apps/galaxa-entities-combat.js',
                '/js/desktop/apps/galaxa-entities.js',
                '/js/desktop/apps/galaxa-render-effects.js',
                '/js/desktop/apps/galaxa-render-stage.js',
                '/js/desktop/apps/galaxa-render-hud.js',
                '/js/desktop/apps/galaxa-render-world.js',
                '/js/desktop/apps/galaxa-render.js',
                '/js/desktop/apps/galaxa-shop.js',
                '/js/desktop/apps/galaxa-relics.js',
                '/js/desktop/apps/galaxa-demo.js',
                '/js/desktop/apps/galaxa-supers.js',
                '/js/desktop/apps/galaxa-biome-transitions.js',
                '/js/desktop/apps/galaxa-combo-ladder.js',
                '/js/desktop/apps/galaxa-adaptive-music.js',
                '/js/desktop/apps/galaxa-modes.js',
                '/js/desktop/apps/galaxa-fx.js',
                '/js/desktop/apps/galaxa-campaign.js',
                '/js/desktop/apps/galaxa-game.js',
                '/js/desktop/apps/galaxa-deluxe.js'
            ]
        },
        'chess': {
            styles: appStyles('/css/cm-chessboard.css', '/css/desktop-app-chess.css'),
            scripts: [
                '/js/vendor/three.min.js',
                '/js/vendor/GLTFLoader.min.js',
                '/js/vendor/OrbitControls.min.js',
                '/js/desktop/apps/chess-engine.js',
                '/js/desktop/apps/chess-agent.js',
                '/js/desktop/apps/chess-commentary.js',
                '/js/desktop/apps/chess-fx.js',
                '/js/desktop/apps/chess-table.js',
                '/js/desktop/apps/chess-coach.js',
                '/js/desktop/apps/chess-3d-stage.js',
                '/js/desktop/apps/chess-3d-markers.js',
                '/js/desktop/apps/chess-3d-sound.js',
                '/js/desktop/apps/chess-3d-queue.js',
                '/js/desktop/apps/chess-3d-duel-kit.js',
                '/js/desktop/apps/chess-3d-duel-fx.js',
                '/js/desktop/apps/chess-3d-duel-camera.js',
                '/js/desktop/apps/chess-3d-grip.js',
                '/js/desktop/apps/chess-3d-duel-pack.js',
                '/js/desktop/apps/chess-3d-duel.js',
                '/js/desktop/apps/chess-3d-shatter.js',
                '/js/desktop/apps/chess-3d-figures.js',
                '/js/desktop/apps/chess-3d.js',
                '/js/desktop/apps/chess-3d-mode.js',
                '/js/desktop/apps/chess.js'
            ]
        },
        'layerling': { styles: appStyles('/css/desktop-app-layerling.css'), scripts: ['/js/desktop/apps/writer-session.js', '/js/desktop/apps/layerling.js'] },
        'nasscad': { styles: appStyles('/css/desktop-app-nasscad.css'), scripts: ['/js/desktop/apps/nasscad.js'] },
        'openscad': {
            styles: appStyles('/css/desktop-app-openscad.css', '/css/stl-viewer.css'),
            scripts: [
                '/js/vendor/three.min.js',
                '/js/vendor/STLLoader.min.js',
                '/js/vendor/OrbitControls.min.js',
                '/js/desktop/apps/openscad-defines.js',
                '/js/desktop/apps/openscad-language.js',
                '/js/desktop/apps/openscad-editor.js',
                '/js/desktop/apps/openscad.js'
            ]
        },
        'viewer-3d': {
            styles: appStyles('/css/stl-viewer.css'),
            scripts: [
                '/js/vendor/three.min.js',
                '/js/vendor/STLLoader.min.js',
                '/js/vendor/OrbitControls.min.js',
                '/js/desktop/apps/viewer-3d.js'
            ]
        },
        'system-info': {
            styles: appStyles('/css/desktop-app-system-info.css'),
            scripts: ['/chart.min.js', '/js/desktop/apps/system-info.js']
        },
        'log-viewer': {
            styles: appStyles('/css/desktop-app-log-viewer.css'),
            scripts: ['/js/desktop/apps/log-viewer-filters.js', '/js/desktop/apps/log-viewer-views.js', '/js/desktop/apps/log-viewer.js']
        },
        systemguard: {
            styles: appStyles('/css/desktop-app-systemguard.css'),
            scripts: ['/js/desktop/apps/systemguard.js']
        },
        espsdr: {
            styles: appStyles('/css/desktop-app-espsdr.css'),
            scripts: [
                '/js/desktop/apps/turboflash/firmware.js',
                '/js/desktop/apps/turboflash/profiles.js',
                '/js/desktop/apps/turboflash/transports.js',
                '/js/desktop/apps/firmware-md5.js',
                '/js/desktop/apps/turboflash/esp.js',
                '/js/desktop/apps/turboflash/session.js',
                '/js/vendor/espsdr/transport.js',
                '/js/vendor/espsdr/radio.js',
                '/js/desktop/apps/espsdr/firmware.js',
                '/js/desktop/apps/espsdr/scope.js',
                '/js/desktop/apps/espsdr/receiver.js',
                '/js/desktop/apps/espsdr/panel.js',
                '/js/desktop/apps/espsdr/app.js'
            ]
        },
        turboflash: {
            styles: appStyles('/css/desktop-app-turboflash.css'),
            scripts: [
                '/js/desktop/apps/turboflash/firmware.js',
                '/js/desktop/apps/turboflash/profiles.js',
                '/js/desktop/apps/turboflash/transports.js',
                '/js/desktop/apps/turboflash/avr.js',
                '/js/desktop/apps/turboflash/updi.js',
                '/js/desktop/apps/turboflash/stm32-rom.js',
                '/js/desktop/apps/turboflash/swd.js',
                '/js/desktop/apps/firmware-md5.js',
                '/js/desktop/apps/turboflash/esp.js',
                '/js/desktop/apps/turboflash/session.js',
                '/js/desktop/apps/turboflash/app.js'
            ]
        },
        'svg-magic': {
            styles: appStyles('/css/desktop-app-svg-magic.css'),
            scripts: ['/js/shared/svg-magic-status.js', '/js/desktop/apps/svg-magic.js']
        },
        'disk-management': {
            styles: appStyles('/css/desktop-app-disk-management.css'),
            scripts: ['/js/desktop/apps/disk-management.js']
        },
        'quick-connect': {
            styles: appStyles('/css/desktop-app-quick-connect.css', '/css/desktop-app-quick-connect-session.css', '/css/xterm.css'),
            modules: ['/js/vendor/novnc.min.js'],
            scripts: [
                '/js/vendor/xterm.min.js',
                '/js/vendor/xterm-addon-fit.min.js',
                '/js/vendor/xterm-addon-search.min.js'
            ]
        },
        'virtual-computers': {
            styles: appStyles('/css/xterm.css', '/css/desktop-app-virtual-computers.css'),
            modules: ['/js/vendor/novnc.min.js'],
            scripts: [
                '/js/vendor/xterm.min.js',
                '/js/vendor/xterm-addon-fit.min.js',
                '/js/desktop/apps/virtual-computers-terminal.js',
                '/js/desktop/apps/virtual-computers-vnc.js',
                '/js/desktop/apps/virtual-computers-workspaces.js',
                '/js/desktop/bundles/virtual-computers.bundle.js'
            ]
        },
        'launchpad': {
            styles: appStyles('/css/desktop-app-launchpad.css')
        },
        'software-store': {
            styles: appStyles('/css/desktop-app-software-store.css'),
            scripts: ['/js/desktop/apps/software-store.js']
        },
        'people': { styles: appStyles('/css/desktop-app-people.css'), scripts: ['/js/desktop/apps/people.js'] },
        'mission-control': {
            styles: appStyles('/css/desktop-app-mission-control.css'),
            scripts: [
                '/js/desktop/apps/mission-control-schedule.js',
                '/js/desktop/apps/mission-control-triggers.js',
                '/js/desktop/apps/mission-control-menus.js',
                '/js/desktop/apps/mission-control-list.js',
                '/js/desktop/apps/mission-control-detail.js',
                '/js/desktop/apps/mission-control-editor.js',
                '/js/desktop/apps/mission-control.js'
            ]
        },
        'cheater': {
            styles: appStyles('/css/desktop-app-cheater.css', '/css/hljs-github.min.css'),
            scripts: [
                '/js/vendor/marked.min.js',
                '/js/vendor/purify.min.js',
                '/js/vendor/highlight.min.js',
                '/js/desktop/apps/cheater.js',
                '/js/desktop/apps/cheater-templates.js',
                '/js/desktop/apps/cheater-toolbar.js',
                '/js/desktop/apps/cheater-spotlight.js',
                '/js/desktop/apps/cheater-attachments.js'
            ]
        },
        'detective': {
            styles: appStyles('/css/desktop-app-detective.css'),
            scripts: ['/js/desktop/apps/detective-views.js', '/js/desktop/apps/detective.js']
        },
        'newspaper': { styles: appStyles('/css/desktop-app-newspaper.css'), scripts: ['/js/desktop/apps/newspaper.js'] },
        tubewatch: {
            styles: appStyles('/css/desktop-app-tubewatch.css'),
            scripts: ['/js/desktop/apps/tubewatch.js']
        },
        unkernel: { styles: appStyles('/css/desktop-app-unkernel.css'), scripts: ['/js/desktop/apps/unkernel.js'] },
        'bookshelf': {
            styles: appStyles('/css/desktop-app-bookshelf.css'),
            scripts: ['/js/desktop/apps/bookshelf/reader.js', '/js/desktop/apps/bookshelf/api.js', '/js/desktop/apps/bookshelf/progress.js', '/js/desktop/apps/bookshelf.js']
        },
        'mailer': {
            styles: appStyles('/css/desktop-app-mailer.css', '/css/desktop-app-mailer-list.css', '/css/desktop-app-mailer-reader.css', '/css/desktop-app-mailer-compose.css', '/css/desktop-app-mailer-settings.css', '/css/desktop-stickers.css'),
            scripts: ['/js/vendor/marked.min.js', '/js/vendor/purify.min.js', '/js/desktop/shared/sticker-catalog.js', '/js/desktop/shared/sticker-library.js', '/js/desktop/apps/mailer-api.js', '/js/desktop/apps/mailer-icons.js', '/js/desktop/apps/mailer-views.js', '/js/desktop/apps/mailer-content.js', '/js/desktop/apps/mailer-queue.js', '/js/desktop/apps/mailer-feedback.js', '/js/desktop/apps/mailer-popover.js', '/js/desktop/apps/mailer-frame.js', '/js/desktop/apps/mailer-actions.js', '/js/desktop/apps/mailer-workflow.js', '/js/desktop/apps/mailer-stickers.js', '/js/desktop/apps/mailer-session-actions.js', '/js/desktop/apps/mailer-compose-lines.js', '/js/desktop/apps/mailer-compose-scene.js', '/js/desktop/apps/mailer-compose-draft.js', '/js/desktop/apps/mailer-compose-view.js', '/js/desktop/apps/mailer-compose-assist.js', '/js/desktop/apps/mailer-compose-inline.js', '/js/desktop/apps/mailer-compose.js', '/js/desktop/apps/mailer-settings-accounts.js', '/js/desktop/apps/mailer-settings-rules.js', '/js/desktop/apps/mailer-settings.js', '/js/desktop/apps/mailer-rail.js', '/js/desktop/apps/mailer-gestures.js', '/js/desktop/apps/mailer-list-special.js', '/js/desktop/apps/mailer-list.js', '/js/desktop/apps/mailer-home.js', '/js/desktop/apps/mailer-palette.js', '/js/desktop/apps/mailer-inline-reply.js', '/js/desktop/apps/mailer-reader-parts.js', '/js/desktop/apps/mailer-reader-files.js', '/js/desktop/apps/mailer-reader-assist.js', '/js/desktop/apps/mailer-reader.js', '/js/desktop/apps/mailer.js']
        },
        'local-wikipedia': {
            styles: appStyles('/css/desktop-app-local-wikipedia.css'),
            scripts: ['/js/desktop/apps/local-wikipedia-views.js', '/js/desktop/apps/local-wikipedia.js']
        },
        'retro-games': {
            styles: appStyles('/css/desktop-app-retro-games.css', '/css/desktop-app-retro-games-cabinet.css'),
            scripts: ['/js/desktop/apps/retro-games-views.js', '/js/desktop/apps/retro-games-sfx.js', '/js/desktop/apps/retro-games-attract.js', '/js/desktop/apps/retro-games-player.js', '/js/desktop/apps/retro-games.js']
        },
        'homepage-studio': {
            styles: appStyles('/css/desktop-app-homepage-studio.css', '/css/desktop-app-homepage-studio-annotate.css', '/css/desktop-app-homepage-studio-newpage.css', '/css/desktop-app-homepage-studio-builder.css', '/css/desktop-app-homepage-studio-editor.css', '/css/desktop-app-homepage-studio-panels.css', '/css/desktop-app-homepage-studio-library.css', '/css/desktop-app-homepage-studio-media.css', '/css/chat-modules.css', '/css/hljs-github-dark.min.css'),
            scripts: [
                '/js/vendor/markdown-it.min.js',
                '/js/vendor/highlight.min.js',
                '/js/shared/render-markdown.js',
                '/js/shared/chat-core.js',
                '/js/shared/chat-stream-parser.js',
                '/js/desktop/chat-renderer.js',
                '/js/desktop/apps/homepage-studio-preview.js',
                '/js/desktop/apps/homepage-studio-sites.js',
                '/js/desktop/apps/homepage-studio-history.js',
                '/js/desktop/apps/homepage-studio-designs.js',
                '/js/desktop/apps/homepage-studio-annotate.js',
                '/js/desktop/apps/homepage-studio-newpage.js',
                '/js/desktop/apps/homepage-studio-icons.js',
                '/js/desktop/apps/homepage-studio-free.js',
                '/js/desktop/apps/homepage-studio-snap.js',
                '/js/desktop/apps/homepage-studio-style.js',
                '/js/desktop/apps/homepage-studio-blocks.js',
                '/js/desktop/apps/homepage-studio-canvas.js',
                '/js/desktop/apps/homepage-studio-overlay.js',
                '/js/desktop/apps/homepage-studio-drag.js',
                '/js/desktop/apps/homepage-studio-arrange.js',
                '/js/desktop/apps/homepage-studio-inspector.js',
                '/js/desktop/apps/homepage-studio-controls.js',
                '/js/desktop/apps/homepage-studio-workspace.js',
                '/js/desktop/apps/homepage-studio-layers.js',
                '/js/desktop/apps/homepage-studio-presets.js',
                '/js/desktop/apps/homepage-studio-sections.js',
                '/js/desktop/apps/homepage-studio-media.js',
                '/js/desktop/apps/homepage-studio-drafts.js',
                '/js/desktop/apps/homepage-studio-templates.js',
                '/js/desktop/apps/homepage-studio-gallery.js',
                '/js/desktop/apps/homepage-studio-publish.js',
                '/js/desktop/apps/homepage-studio-palette.js',
                '/js/desktop/apps/homepage-studio-builder.js',
                '/js/desktop/apps/homepage-studio.js'
            ]
        },
        'pet-picker': { styles: appStyles('/css/desktop-app-pet-picker.css'), scripts: ['/js/desktop/apps/pet-picker.js'] },
        'system-world': {
            styles: appStyles('/css/desktop-app-sysworld.css'),
            scripts: [
                '/js/desktop/apps/sysworld-data.js',
                '/js/desktop/apps/sysworld-hud-kit.js',
                '/js/desktop/apps/sysworld-hud-views.js',
                '/js/desktop/apps/sysworld-hud-arrival.js',
                '/js/desktop/apps/sysworld-hud-map.js',
                '/js/desktop/apps/sysworld-hud-pins.js',
                '/js/desktop/apps/sysworld-hud-quiet.js',
                '/js/desktop/apps/sysworld-hud-overlays.js',
                '/js/desktop/apps/sysworld-hud-dock.js',
                '/js/desktop/apps/sysworld-hud.js',
                '/js/desktop/apps/sysworld-controls.js',
                '/js/desktop/apps/sysworld-terminal-data.js',
                '/js/desktop/apps/sysworld-terminal-chart.js',
                '/js/desktop/apps/sysworld-terminal-pages.js',
                '/js/desktop/apps/sysworld-terminal-views.js',
                '/js/desktop/apps/sysworld-terminal.js',
                '/js/desktop/apps/sysworld-arcade.js',
                '/js/desktop/apps/sysworld-phone.js',
                '/js/desktop/apps/sysworld.js'
            ]
        },
        // Loaded on demand from inside System World: the games on the first cabinet, the telephone on the first call.
        'system-world-arcade': {
            styles: appStyles('/css/desktop-app-sysworld-arcade.css'),
            scripts: [
                '/js/desktop/apps/sysworld-game-synth.js',
                '/js/desktop/apps/sysworld-regatta-sim.js',
                '/js/desktop/apps/sysworld-regatta-art.js',
                '/js/desktop/apps/sysworld-regatta-view.js',
                '/js/desktop/apps/sysworld-regatta.js',
                '/js/desktop/apps/sysworld-coral-sim.js',
                '/js/desktop/apps/sysworld-coral-art.js',
                '/js/desktop/apps/sysworld-coral-view.js',
                '/js/desktop/apps/sysworld-coral.js'
            ]
        },
        'system-world-phone': {
            styles: appStyles('/css/desktop-app-sysworld-phone.css'),
            scripts: [
                '/js/desktop/apps/sysworld-phone-tones.js',
                '/js/realtime-speech/phone-line.js'
            ]
        }
    };

    function versionedURL(url) {
        if (window.AuraLazyAssets && typeof window.AuraLazyAssets.versionedURL === 'function') {
            return window.AuraLazyAssets.versionedURL(url);
        }
        if (!url || /^(?:data:|blob:|https?:)?\/\//i.test(url)) return url;
        const separator = url.includes('?') ? '&' : '?';
        return url + separator + 'v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
    }

    function fallbackLoadScript(src) {
        const versioned = versionedURL(src);
        const existing = document.querySelector('script[data-aurago-lazy-src="' + src + '"],script[src="' + versioned + '"]');
        if (existing && existing.dataset.auragoLoaded === '1') return Promise.resolve(existing);
        return new Promise((resolve, reject) => {
            const script = existing || document.createElement('script');
            script.dataset.auragoLazySrc = src;
            script.onload = () => {
                script.dataset.auragoLoaded = '1';
                resolve(script);
            };
            script.onerror = () => reject(new Error('Failed to load script: ' + src));
            if (!existing) {
                script.src = versioned;
                document.head.appendChild(script);
            }
        });
    }

    function fallbackLoadStyle(href) {
        const versioned = versionedURL(href);
        const existing = document.querySelector('link[data-aurago-lazy-href="' + href + '"],link[href="' + versioned + '"]');
        if (existing) return Promise.resolve(existing);
        return new Promise((resolve, reject) => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.dataset.auragoLazyHref = href;
            link.href = versioned;
            link.onload = () => resolve(link);
            link.onerror = () => reject(new Error('Failed to load stylesheet: ' + href));
            document.head.appendChild(link);
        });
    }

    function assetLoader() {
        if (window.AuraLazyAssets) return window.AuraLazyAssets;
        return { loadScript: fallbackLoadScript, loadStyle: fallbackLoadStyle };
    }

    function loadScript(src) {
        return assetLoader().loadScript(src);
    }

    function loadStyle(href) {
        return assetLoader().loadStyle(href);
    }

    function loadScriptsInOrder(scripts) {
        return (scripts || []).reduce((promise, src) => {
            return promise.then(() => {
                const bundleLabel = Object.keys(bundlePaths).find(label => bundlePaths[label] === src);
                return bundleLabel ? loadBundle(bundleLabel, src) : loadScript(src);
            });
        }, Promise.resolve());
    }

    function loadStyles(styles) {
        return Promise.all((styles || []).map(href => loadStyle(href).catch(err => {
            console.warn('Desktop app stylesheet failed to load; continuing without optional CSS', href, err);
            return null;
        })));
    }

    function loadBundle(label, src) {
        label = String(label || 'module');
        src = src || bundlePaths[label];
        if (!src) return Promise.reject(new Error('Desktop bundle is not prebuilt: ' + label));
        const cacheKey = 'bundle:' + label + ':' + src;
        if (modulePromises.has(cacheKey)) return modulePromises.get(cacheKey);
        const promise = assetLoader().loadScript(src)
            .then(() => {
                window.dispatchEvent(new CustomEvent('aurago:module-loaded', { detail: { label } }));
            })
            .catch(err => {
                modulePromises.delete(cacheKey);
                console.error('Failed to load desktop bundle', label, err);
                window.dispatchEvent(new CustomEvent('aurago:module-load-error', { detail: { label, error: err } }));
                throw err;
            });
        modulePromises.set(cacheKey, promise);
        return promise;
    }

    function loadScriptParts(label, _parts) {
        return loadBundle(label, bundlePaths[String(label || '')]);
    }

    // App id → i18n section prefixes to merge into window.I18N before scripts run.
    // Shell only embeds desktop.*; apps load their own sections on demand.
    const APP_I18N_SECTIONS = {
        kaggle: ['kaggle'],
        'minigolf': ['minigolf'],
        'pinball': ['pinball'],
        'voxel-territory': ['voxel_territory'],
        'aura-drift': ['aura_drift'],
        infra: [],
        radar: ['radar'],
        'ruview': ['ruview'],
        'docker-manager': ['docker_manager'],
        homedash: ['homedash'],
        'agent-chat': ['chat'],
        'cheater': ['cheater'],
        'cyd-creator': ['cyd_creator'],
        'easydrag': ['easydrag'],
        'chess': [],
        'code-studio': ['codeStudio', 'learnings'],
        'galaxa-deluxe': ['galaxa'],
        'game-maker-studio': ['game_maker', 'learnings', 'forma'],
        'forma-studio': ['forma'],
        'homepage-studio': ['homepage_studio'],
        'live-speech': [],
        'sip-phone': ['sip_phone'],
        'mission-control': ['missions'],
        'newspaper': ['newspaper'],
        tubewatch: ['tubewatch'],
        'bookshelf': ['bookshelf'],
        findit: ['findit'],
        'mailer': ['mailer', 'stickers'],
        'personal-radio': ['personalRadio'],
        'layerling': ['layerling'],
        'synth-studio': ['synthStudio'],
        'video-studio': ['videoStudio', 'stickers'],
        'rtl-sdr': ['rtlSdr'],
        'bluetooth': ['bluetooth'],
        'pixel': ['pixel', 'stickers'],
        'system-world': ['sysworld'],
        storymaker: ['storymaker'],
        'chibi-sensei': ['chibi_sensei'],
        wasbas: ['wasbas'],
        'wasbas-player': ['wasbas'],
        'wasbas-manual': ['wasbas'],
        'svg-magic': ['svg_magic'],
        systemguard: ['systemguard'],
        turboflash: ['turboflash'],
        espsdr: ['espsdr', 'turboflash'],
        'disk-management': ['disk_management'],
        files: ['disk_management'],
        'viewer': ['viewer'],
        'viewer-3d': ['viewer'],
        'zipper': ['zipper'],
        'tresor': ['tresor']
    };
    const loadedI18nSections = new Set();

    function loadAppI18nSections(appId) {
        const sections = APP_I18N_SECTIONS[appId];
        if (!sections || !sections.length) return Promise.resolve();
        const pending = sections.filter(s => s && !loadedI18nSections.has(s));
        if (!pending.length) return Promise.resolve();
        const lang = (window.SYSTEM_LANG || document.documentElement.lang || 'en').toString();
        const url = '/api/i18n?lang=' + encodeURIComponent(lang) +
            '&sections=' + encodeURIComponent(pending.join(','));
        return fetch(url, { credentials: 'same-origin' })
            .then(resp => {
                if (!resp.ok) throw new Error('i18n sections HTTP ' + resp.status);
                return resp.json();
            })
            .then(body => {
                const data = (body && body.data) || {};
                window.I18N = Object.assign({}, window.I18N || {}, data);
                pending.forEach(s => loadedI18nSections.add(s));
            })
            .catch(err => {
                console.warn('Desktop app i18n sections failed to load', appId, pending, err);
            });
    }

    function loadAppAssets(appId) {
        const assets = DESKTOP_APP_ASSETS[appId];
        if (!assets) {
            // Still try i18n for apps without dedicated asset bundles.
            return loadAppI18nSections(appId).then(() => {
                readyApps.add(appId);
            });
        }
        if (readyApps.has(appId)) return Promise.resolve();
        if (appPromises.has(appId)) return appPromises.get(appId);
        const promise = loadAppI18nSections(appId)
            .then(() => loadStyles(assets.styles))
            .then(() => Promise.all((assets.modules || []).map(src => import(versionedURL(src)))))
            .then(() => loadScriptsInOrder(assets.scripts))
            .then(() => {
                readyApps.add(appId);
            })
            .catch(err => {
                appPromises.delete(appId);
                console.error('Failed to load desktop app assets', appId, err);
                throw err;
            });
        appPromises.set(appId, promise);
        return promise;
    }

    function loadAppScript(appId) {
        return loadAppAssets(appId);
    }

    function appAssetsReady(appId) {
        return readyApps.has(appId) || !DESKTOP_APP_ASSETS[appId];
    }

    window.AuraDesktopModules.DESKTOP_APP_ASSETS = DESKTOP_APP_ASSETS;
    // Load the TV decoder only when the operator opens the television page.
    window.AuraDesktopModules.loadFritzTVAssets = () => Promise.all([
        loadScript('/js/vendor/hls.min.js'),
        loadScript('/js/desktop/core/media-helpers.js').then(() => Promise.all([
            loadScript('/js/desktop/apps/teevee-catalog.js'),
            loadScript('/js/desktop/apps/teevee-playback.js')
        ]))
    ]);
    window.AuraDesktopModules.loadBundle = loadBundle;
    window.AuraDesktopModules.loadScriptParts = loadScriptParts;
    window.AuraDesktopModules.loadAppAssets = loadAppAssets;
    window.AuraDesktopModules.loadAppI18nSections = loadAppI18nSections;
    window.AuraDesktopModules.loadAppScript = loadAppScript;
    window.AuraDesktopModules.appAssetsReady = appAssetsReady;
})();
