import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { storymakerHostParts, storymakerPlayerParts } from './storymaker-bundle-parts.js';
import { desktopSoundParts } from './desktop-sound-bundle-parts.js';
import { openSelectors } from './css-selector-buckets.mjs';
import './build-storymaker-vendor.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');

const desktopMainParts = [
  'ui/js/shared/browser-audio-lease.js',
  'ui/js/desktop/icon-theme-resolver.js',
  'ui/js/desktop/shared/calculator-expression.js',
  'ui/js/desktop/core/accessibility-runtime.js',
  'ui/js/desktop/core/notification-center-runtime.js',
  'ui/js/desktop/core/settings-catalog-runtime.js',
  'ui/js/desktop/core/search-results-runtime.js',
  'ui/js/desktop/core/file-associations-runtime.js',
  'ui/js/desktop/core/file-history-runtime.js',
  'ui/js/desktop/core/session-actions-runtime.js',
  'ui/js/desktop/core/workspace-manager-runtime.js',
  'ui/js/desktop/core/custom-wallpaper-runtime.js',
  'ui/js/desktop/core/window-overview-runtime.js',
  'ui/js/desktop/core/desktop-foundation.js',
  'ui/js/desktop/core/dictation-runtime.js',
  'ui/js/desktop/core/icon-theme-runtime.js',
  'ui/js/desktop/core/theme-runtime.js',
  'ui/js/desktop/core/window-effects-runtime.js',
  'ui/js/desktop/core/cursor-runtime.js',
  'ui/js/desktop/core/sound-runtime.js',
  'ui/js/desktop/core/screensaver-runtime.js',
  'ui/js/desktop/core/mini-icons-runtime.js',
  'ui/js/desktop/core/global-menu-runtime.js',
  'ui/js/desktop/core/pet-model-catalog.js',
  'ui/js/desktop/core/pet-reactions.js',
  'ui/js/desktop/core/pet-runtime.js',
  'ui/js/desktop/core/icon-selection-runtime.js',
  'ui/js/desktop/core/sip-phone-people.js',
  'ui/js/desktop/core/sip-phone-look.js',
  'ui/js/desktop/core/sip-phone-chrome.js',
  'ui/js/desktop/core/sip-phone-audio.js',
  'ui/js/desktop/core/sip-phone-runtime.js',
  'ui/js/desktop/core/sip-phone-gadget-runtime.js',
  'ui/js/desktop/core/window-shell-runtime.js',
  'ui/js/desktop/core/taskbar-thumbnails-runtime.js',
  'ui/js/desktop/core/fruity-dock-scroll.js',
  'ui/js/desktop/core/window-layouts-runtime.js',
  'ui/js/desktop/core/window-titlebar-slot.js',
  'ui/js/desktop/core/window-interactions-runtime.js',
  'ui/js/desktop/core/window-ai-context.js',
  'ui/js/desktop/core/lifecycle-cleanup.js',
  'ui/js/desktop/core/widget-autosize-runtime.js',
  'ui/js/desktop/core/shortcut-runtime.js',
  'ui/js/desktop/core/file-dialog-runtime.js',
  'ui/js/desktop/core/file-dialog-sources.js',
  'ui/js/desktop/core/file-dialog-preview.js',
  'ui/js/desktop/core/file-dialog-view.js',
  'ui/js/desktop/core/file-dialog-inputs.js',
  'ui/js/desktop/core/email-export-runtime.js',
  'ui/js/desktop/core/file-conflict-runtime.js',
  'ui/js/desktop/core/print-runtime.js',
  'ui/js/desktop/core/media-session-runtime.js',
  'ui/js/desktop/core/session-runtime.js',
  'ui/js/desktop/core/settings-runtime.js',
  'ui/js/desktop/core/quick-settings-runtime.js',
  'ui/js/desktop/core/spaces-runtime.js',
  'ui/js/desktop/core/spaces-overview-runtime.js',
  'ui/js/desktop/core/shell-chrome-runtime.js',
  'ui/js/desktop/core/polish-runtime.js',
  'ui/js/desktop/core/spotlight-runtime.js',
  'ui/js/desktop/core/start-search-runtime.js',
  'ui/js/desktop/core/desktop-file-drops.js',
  'ui/js/desktop/core/desktop-window-file-drops.js',
  'ui/js/desktop/core/widget-drawer-runtime.js',
  'ui/js/desktop/core/widget-sysmon-runtime.js',
  'ui/js/desktop/core/widget-meshcore-runtime.js',
  'ui/js/desktop/core/widget-printer-runtime.js',
  'ui/js/desktop/core/widget-fritzbox-charts.js',
  'ui/js/desktop/core/widget-fritzbox-runtime.js',
  'ui/js/desktop/core/widget-network-cameras-runtime.js',
  'ui/js/desktop/core/sticky-notes-runtime.js',
  'ui/js/desktop/core/widget-leafy-runtime.js',
  'ui/js/desktop/core/media-keys-runtime.js',
  'ui/js/desktop/apps/gog-sources.js',
  'ui/js/desktop/apps/calendar-views.js',
  'ui/js/desktop/core/clock-calendar-runtime.js',
  'ui/js/desktop/apps/calendar-editor.js',
  'ui/js/desktop/apps/calendar.js',
  'ui/js/desktop/apps/quickconnect-console.js',
  'ui/js/desktop/apps/quickconnect-login.js',
  'ui/js/desktop/apps/quickconnect-terminal.js',
  'ui/js/desktop/apps/quickconnect-sftp-navigator.js',
  'ui/js/desktop/apps/quickconnect-serial-model.js',
  'ui/js/desktop/apps/quickconnect-serial-views.js',
  'ui/js/desktop/apps/quickconnect-serial-transport.js',
  'ui/js/desktop/apps/quickconnect-serial.js',
  'ui/js/desktop/apps/quickconnect-rdp.js',
  'ui/js/desktop/core/menus-and-routing.js',
  'ui/js/desktop/apps/editor-filemenu.js',
  'ui/js/desktop/apps/planning-gallery-music.js',
  'ui/js/desktop/apps/quickconnect-files.js',
  'ui/js/desktop/apps/quickconnect-upload-queue.js',
  'ui/js/desktop/apps/quickconnect-files-panel.js',
  'ui/js/desktop/apps/quickconnect-remote-agent.js',
  'ui/js/desktop/apps/quickconnect-launchpad-chat.js',
  'ui/js/desktop/core/sdk-events-bootstrap.js'
];

const chatMainParts = [
  'ui/js/chat/main/state-dom.js',
  'ui/js/chat/main/i18n-ui-chrome.js',
  'ui/js/chat/main/feedback-audio-plan.js',
  'ui/js/chat/main/composer-uploads.js',
  'ui/js/chat/main/network-submit.js',
  'ui/js/chat/main/bootstrap.js'
];

const chatRuntimeParts = [
  'ui/js/shared/lazy-assets.js',
  'ui/js/shared/browser-audio-lease.js',
  'ui/js/chat/chat-activity.js',
  'ui/js/shared/chat-core.js',
  'ui/js/shared/chat-stream-parser.js',
  'ui/js/chat/theme-effects.js',
  'ui/js/chat/ui-icons.js',
  'ui/js/chat/audio-player.js',
  'ui/js/chat/modules/smart-scroller.js',
  'ui/js/chat/modules/code-blocks.js',
  'ui/js/chat/modules/chart-renderer.js',
  'ui/js/chat/modules/voice-recorder.js',
	'ui/js/chat/modules/speech-lab-recorder.js',
  'ui/js/chat/modules/speech-to-text.js',
  'ui/js/chat/modules/drag-drop.js',
  'ui/js/chat/modules/mermaid-loader.js',
  'ui/js/chat/modules/warnings.js',
  'ui/js/chat/modules/session-drawer.js',
  'ui/js/chat/modules/integrations-drawer.js',
  ...chatMainParts,
  'ui/js/chat/soundscape.js',
  'ui/js/chat/tool-icons.js',
  'ui/js/chat/robot-mascot.js',
  'ui/js/chat/chat-messages.js',
  'ui/js/chat/stl-viewer.js',
  'ui/js/chat/chat-question.js',
  'ui/js/chat/chat-vault-secret.js',
  'ui/js/chat/chat-streaming.js',
  'ui/js/chat/chat-history.js',
  'ui/js/chat/viewport-fix.js'
];

const jsBundles = [
  {
    out: 'ui/js/desktop/bundles/virtual-computers.bundle.js',
    parts: [
      'ui/js/desktop/apps/virtual-computers-view.js',
      'ui/js/desktop/apps/virtual-computers-controls.js',
      'ui/js/desktop/apps/virtual-computers-operations.js'
    ]
  },
  {
    out: 'ui/js/desktop/bundles/synth-studio-rb338.bundle.js',
    parts: [
      'ui/js/desktop/apps/synth-studio-rb338-rack.js',
      'ui/js/desktop/apps/synth-studio-rb338-sequencer.js'
    ]
  },
  {
    out: 'ui/js/desktop/bundles/synth-studio-tracker.bundle.js',
    parts: [
      'ui/js/desktop/apps/synth-studio-tracker-files.js',
      'ui/js/desktop/apps/synth-studio-tracker-keys.js',
      'ui/js/desktop/apps/synth-studio-tracker-lists.js',
      'ui/js/desktop/apps/synth-studio-tracker-editor.js',
      'ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js',
      'ui/js/desktop/apps/synth-studio-tracker-sample-browser.js',
      'ui/js/desktop/apps/synth-studio-tracker-samples.js',
      'ui/js/desktop/apps/synth-studio-tracker-uade.js',
      'ui/js/desktop/apps/synth-studio-tracker-player.js',
      'ui/js/desktop/apps/synth-studio-tracker-content.js',
      'ui/js/desktop/apps/synth-studio-tracker.js'
    ]
  },
  {
    out: 'ui/js/desktop/bundles/synth-studio-sid.bundle.js',
    parts: [
      'ui/js/desktop/apps/synth-studio-sid-files.js',
      'ui/js/desktop/apps/synth-studio-sid-regs.js',
      'ui/js/desktop/apps/synth-studio-sid-keys.js',
      'ui/js/desktop/apps/synth-studio-sid-editor.js',
      'ui/js/desktop/apps/synth-studio-sid-instruments.js',
      'ui/js/desktop/apps/synth-studio-sid-library.js',
      'ui/js/desktop/apps/synth-studio-sid-player.js',
      'ui/js/desktop/apps/synth-studio-sid-arrange.js',
      'ui/js/desktop/apps/synth-studio-sid.js'
    ]
  },
  {
    out: 'ui/js/desktop/bundles/synth-studio-speech.bundle.js',
    parts: [
      'ui/js/desktop/apps/synth-studio-speech-voice.js',
      'ui/js/desktop/apps/synth-studio-speech-strip.js',
      'ui/js/desktop/apps/synth-studio-speech-keys.js',
      'ui/js/desktop/apps/synth-studio-speech-songs.js',
      'ui/js/desktop/apps/speech-songs/silicon-heart.js',
      'ui/js/desktop/apps/speech-songs/nachtstrom.js',
      'ui/js/desktop/apps/speech-songs/satellite-lullaby.js',
      'ui/js/desktop/apps/speech-songs/three-chip-choir.js',
      'ui/js/desktop/apps/synth-studio-speech-demos.js',
      'ui/js/desktop/apps/synth-studio-speech.js'
    ]
  },
  { out: 'ui/js/desktop/aura-desktop-sdk.js', parts: ['ui/js/desktop/icon-theme-resolver.js', 'ui/js/desktop/sdk-runtime.js'] },
  {
    out: 'ui/js/desktop/bundles/main.bundle.js',
    parts: desktopMainParts
  },
  {
    out: 'ui/js/desktop/bundles/file-manager.bundle.js',
    parts: [
      'ui/js/desktop/file-manager/core-render.js',
      'ui/js/desktop/file-manager/core-render-components.js',
      'ui/js/desktop/file-manager/actions-input.js',
      'ui/js/desktop/file-manager/actions-operations.js',
      'ui/js/desktop/file-manager/tabs.js',
      'ui/js/desktop/file-manager/preview-panel.js',
      'ui/js/desktop/file-manager/advanced-actions.js',
      'ui/js/desktop/file-manager/storage.js',
      'ui/js/desktop/file-manager/storage-actions.js',
      'ui/js/desktop/file-manager/lifecycle-export.js'
    ]
  },
  {
    out: 'ui/js/desktop/bundles/desktop-sounds.bundle.js',
    parts: desktopSoundParts
  },
  {
    out: 'ui/js/desktop/bundles/desktop-theme-fx.bundle.js',
    parts: [
      'ui/js/desktop/theme-fx/fx-core.js',
      'ui/js/desktop/theme-fx/sculpture-model.js',
      'ui/js/desktop/theme-fx/sculpture.js',
      'ui/js/desktop/theme-fx/dimension.js',
      'ui/js/desktop/theme-fx/giger.js',
      'ui/js/desktop/theme-fx/crazy.js',
      'ui/js/desktop/theme-fx/electronic_dreams.js',
      'ui/js/desktop/theme-fx/green_slime_geometry.js',
      'ui/js/desktop/theme-fx/green_slime_bubbles.js',
      'ui/js/desktop/theme-fx/green_slime_touch.js',
      'ui/js/desktop/theme-fx/green_slime_sim.js',
      'ui/js/desktop/theme-fx/green_slime_canvas2d.js',
      'ui/js/desktop/theme-fx/green_slime_gl_shaders.js',
      'ui/js/desktop/theme-fx/green_slime_gl.js',
      'ui/js/desktop/theme-fx/green_slime.js',
      'ui/js/desktop/theme-fx/voxel-sky.js',
      'ui/js/desktop/theme-fx/voxel-island.js',
      'ui/js/desktop/theme-fx/voxel-mesher.js',
      'ui/js/desktop/theme-fx/voxel-blocks.js',
      'ui/js/desktop/theme-fx/voxel-shaders.js',
      'ui/js/desktop/theme-fx/voxel-life.js',
      'ui/js/desktop/theme-fx/voxel-scene.js',
      'ui/js/desktop/theme-fx/voxel-graphics.js',
      'ui/js/desktop/theme-fx/voxel-fragments.js',
      'ui/js/desktop/theme-fx/voxel_world.js',
      'ui/js/desktop/theme-fx/orbit-choreo.js',
      'ui/js/desktop/theme-fx/orbit-particles.js',
      'ui/js/desktop/theme-fx/orbit-shaders.js',
      'ui/js/desktop/theme-fx/orbit-textures.js',
      'ui/js/desktop/theme-fx/orbit-models.js',
      'ui/js/desktop/theme-fx/orbit-scene.js',
      'ui/js/desktop/theme-fx/orbit-windows.js',
      'ui/js/desktop/theme-fx/orbit.js'
    ]
  },
  {
    out: 'ui/js/desktop/bundles/code-studio.bundle.js',
    parts: [
      // All parts share one closure: core.js opens it, app.js closes it. Functions are known everywhere, constants only
      // after their part, so whatever registers a view, a command or a listener while loading comes after extensions.js.
      // The *-model.js, run-entries.js, lsp-protocol.js and lsp-edits.js parts are pure and tested on their own.
      'ui/js/desktop/apps/code-studio/core.js',
      'ui/js/desktop/apps/code-studio/number-text.js',
      'ui/js/desktop/apps/code-studio/policy.js',
      'ui/js/desktop/apps/code-studio/api.js',
      'ui/js/desktop/apps/code-studio/shortcut-keys.js',
      'ui/js/desktop/apps/code-studio/command-words.js',
      'ui/js/desktop/apps/code-studio/extensions.js',
      'ui/js/desktop/apps/code-studio/icons.js',
      'ui/js/desktop/apps/code-studio/dom.js',
      'ui/js/desktop/apps/code-studio/row-list.js',
      'ui/js/desktop/apps/code-studio/layout-model.js',
      'ui/js/desktop/apps/code-studio/overlay-model.js',
      'ui/js/desktop/apps/code-studio/overlays.js',
      'ui/js/desktop/apps/code-studio/theme-tokens.js',
      'ui/js/desktop/apps/code-studio/layout.js',
      'ui/js/desktop/apps/code-studio/dock-head.js',
      'ui/js/desktop/apps/code-studio/session-model.js',
      'ui/js/desktop/apps/code-studio/session.js',
      'ui/js/desktop/apps/code-studio/dialog-layer.js',
      'ui/js/desktop/apps/code-studio/dialogs.js',
      'ui/js/desktop/apps/code-studio/error-text.js',
      'ui/js/desktop/apps/code-studio/undo-model.js',
      'ui/js/desktop/apps/code-studio/kept-text.js',
      'ui/js/desktop/apps/code-studio/undo-notice.js',
      // Editor area
      'ui/js/desktop/apps/code-studio/document-model.js',
      'ui/js/desktop/apps/code-studio/document-files.js',
      'ui/js/desktop/apps/code-studio/document-notice.js',
      'ui/js/desktop/apps/code-studio/drafts-model.js',
      'ui/js/desktop/apps/code-studio/drafts.js',
      'ui/js/desktop/apps/code-studio/closing.js',
      'ui/js/desktop/apps/code-studio/desktop-files.js',
      'ui/js/desktop/apps/code-studio/documents.js',
      'ui/js/desktop/apps/code-studio/tab-restore.js',
      'ui/js/desktop/apps/code-studio/tab-history.js',
      'ui/js/desktop/apps/code-studio/tab-picker.js',
      'ui/js/desktop/apps/code-studio/tab-drop-model.js',
      'ui/js/desktop/apps/code-studio/tabs.js',
      'ui/js/desktop/apps/code-studio/tab-drag.js',
      'ui/js/desktop/apps/code-studio/crumb-model.js',
      'ui/js/desktop/apps/code-studio/breadcrumbs.js',
      'ui/js/desktop/apps/code-studio/wrap-indent.js',
      'ui/js/desktop/apps/code-studio/marks-model.js',
      'ui/js/desktop/apps/code-studio/editor-marks.js',
      'ui/js/desktop/apps/code-studio/tab-doc.js',
      'ui/js/desktop/apps/code-studio/editor-static.js',
      'ui/js/desktop/apps/code-studio/editor-gutter.js',
      'ui/js/desktop/apps/code-studio/lens-model.js',
      'ui/js/desktop/apps/code-studio/editor-lens.js',
      'ui/js/desktop/apps/code-studio/doc-sources.js',
      'ui/js/desktop/apps/code-studio/editor.js',
      'ui/js/desktop/apps/code-studio/panels.js',
      'ui/js/desktop/apps/code-studio/viewer-model.js',
      'ui/js/desktop/apps/code-studio/viewer-source.js',
      'ui/js/desktop/apps/code-studio/viewers.js',
      'ui/js/desktop/apps/code-studio/viewer-picture.js',
      'ui/js/desktop/apps/code-studio/viewer-media.js',
      'ui/js/desktop/apps/code-studio/viewer-pdf.js',
      'ui/js/desktop/apps/code-studio/viewer-bytes.js',
      'ui/js/desktop/apps/code-studio/beside.js',
      'ui/js/desktop/apps/code-studio/csv-model.js',
      'ui/js/desktop/apps/code-studio/csv-view.js',
      'ui/js/desktop/apps/code-studio/markdown-model.js',
      'ui/js/desktop/apps/code-studio/markdown-render.js',
      'ui/js/desktop/apps/code-studio/markdown-pictures.js',
      'ui/js/desktop/apps/code-studio/markdown-scroll.js',
      'ui/js/desktop/apps/code-studio/markdown-view.js',
      'ui/js/desktop/apps/code-studio/viewers-commands.js',
      'ui/js/desktop/apps/code-studio/find-model.js',
      'ui/js/desktop/apps/code-studio/long-lines.js',
      'ui/js/desktop/apps/code-studio/editor-features.js',
      'ui/js/desktop/apps/code-studio/minimap-model.js',
      'ui/js/desktop/apps/code-studio/scroll-marks.js',
      'ui/js/desktop/apps/code-studio/minimap.js',
      'ui/js/desktop/apps/code-studio/indent-model.js',
      'ui/js/desktop/apps/code-studio/editor-indent.js',
      'ui/js/desktop/apps/code-studio/sticky-model.js',
      'ui/js/desktop/apps/code-studio/editor-sticky.js',
      'ui/js/desktop/apps/code-studio/color-model.js',
      'ui/js/desktop/apps/code-studio/editor-swatches.js',
      'ui/js/desktop/apps/code-studio/editor-pairs.js',
      'ui/js/desktop/apps/code-studio/expand-model.js',
      'ui/js/desktop/apps/code-studio/editor-expand.js',
      'ui/js/desktop/apps/code-studio/snippets-data.js',
      'ui/js/desktop/apps/code-studio/snippets-model.js',
      'ui/js/desktop/apps/code-studio/editor-snippets.js',
      'ui/js/desktop/apps/code-studio/find-marks.js',
      'ui/js/desktop/apps/code-studio/find.js',
      'ui/js/desktop/apps/code-studio/todo-model.js',
      'ui/js/desktop/apps/code-studio/settings.js',
      'ui/js/desktop/apps/code-studio/drafts-settings.js',
      'ui/js/desktop/apps/code-studio/settings-appearance.js',
      'ui/js/desktop/apps/code-studio/settings-ai.js',
      'ui/js/desktop/apps/code-studio/settings-view.js',
      'ui/js/desktop/apps/code-studio/format.js',
      // Views of the docks
      'ui/js/desktop/apps/code-studio/tree-model.js',
      'ui/js/desktop/apps/code-studio/file-move-model.js',
      'ui/js/desktop/apps/code-studio/timeline-model.js',
      'ui/js/desktop/apps/code-studio/tree-folders.js',
      'ui/js/desktop/apps/code-studio/file-tree.js',
      'ui/js/desktop/apps/code-studio/file-tree-rows.js',
      'ui/js/desktop/apps/code-studio/tree-filter.js',
      'ui/js/desktop/apps/code-studio/tree-edit.js',
      'ui/js/desktop/apps/code-studio/tree-menu.js',
      'ui/js/desktop/apps/code-studio/tree-drag.js',
      'ui/js/desktop/apps/code-studio/tree-job.js',
      'ui/js/desktop/apps/code-studio/file-actions.js',
      'ui/js/desktop/apps/code-studio/file-arrivals.js',
      'ui/js/desktop/apps/code-studio/file-moves.js',
      'ui/js/desktop/apps/code-studio/tab-follow.js',
      'ui/js/desktop/apps/code-studio/file-uploads.js',
      'ui/js/desktop/apps/code-studio/files-view.js',
      'ui/js/desktop/apps/code-studio/files-sections.js',
      'ui/js/desktop/apps/code-studio/outline.js',
      'ui/js/desktop/apps/code-studio/symbols-model.js',
      'ui/js/desktop/apps/code-studio/symbols.js',
      'ui/js/desktop/apps/code-studio/timeline-versions.js',
      'ui/js/desktop/apps/code-studio/timeline.js',
      'ui/js/desktop/apps/code-studio/search-model.js',
      'ui/js/desktop/apps/code-studio/search.js',
      'ui/js/desktop/apps/code-studio/search-results.js',
      'ui/js/desktop/apps/code-studio/replace.js',
      'ui/js/desktop/apps/code-studio/replace-result.js',
      'ui/js/desktop/apps/code-studio/git-model.js',
      'ui/js/desktop/apps/code-studio/git-graph-model.js',
      'ui/js/desktop/apps/code-studio/git-history-pages.js',
      'ui/js/desktop/apps/code-studio/git-repository.js',
      'ui/js/desktop/apps/code-studio/git.js',
      'ui/js/desktop/apps/code-studio/git-commit.js',
      'ui/js/desktop/apps/code-studio/git-amend.js',
      'ui/js/desktop/apps/code-studio/git-changes.js',
      'ui/js/desktop/apps/code-studio/git-actions.js',
      'ui/js/desktop/apps/code-studio/git-sync.js',
      'ui/js/desktop/apps/code-studio/git-operations.js',
      'ui/js/desktop/apps/code-studio/git-branches.js',
      'ui/js/desktop/apps/code-studio/git-stash.js',
      'ui/js/desktop/apps/code-studio/git-remotes.js',
      'ui/js/desktop/apps/code-studio/git-tags.js',
      'ui/js/desktop/apps/code-studio/git-tree.js',
      'ui/js/desktop/apps/code-studio/git-patch.js',
      'ui/js/desktop/apps/code-studio/git-history.js',
      'ui/js/desktop/apps/code-studio/git-history-rows.js',
      'ui/js/desktop/apps/code-studio/git-history-filter.js',
      'ui/js/desktop/apps/code-studio/git-history-details.js',
      'ui/js/desktop/apps/code-studio/git-commit-tab.js',
      // Git in the editor: change-model.js, conflict-model.js and diff-model.js are pure, git-base.js reads what the others show
      'ui/js/desktop/apps/code-studio/change-model.js',
      'ui/js/desktop/apps/code-studio/git-base.js',
      'ui/js/desktop/apps/code-studio/change-gutter.js',
      'ui/js/desktop/apps/code-studio/change-peek.js',
      'ui/js/desktop/apps/code-studio/change-stage.js',
      'ui/js/desktop/apps/code-studio/git-blame.js',
      'ui/js/desktop/apps/code-studio/blame-line.js',
      'ui/js/desktop/apps/code-studio/conflict-model.js',
      'ui/js/desktop/apps/code-studio/conflict-editor.js',
      'ui/js/desktop/apps/code-studio/diff-model.js',
      'ui/js/desktop/apps/code-studio/diff-live.js',
      'ui/js/desktop/apps/code-studio/diff-sides.js',
      'ui/js/desktop/apps/code-studio/diff-compare.js',
      'ui/js/desktop/apps/code-studio/diff-gutter.js',
      'ui/js/desktop/apps/code-studio/diff-rows.js',
      'ui/js/desktop/apps/code-studio/diff-align.js',
      'ui/js/desktop/apps/code-studio/diff-overview.js',
      'ui/js/desktop/apps/code-studio/diff-view.js',
      'ui/js/desktop/apps/code-studio/diff-find.js',
      'ui/js/desktop/apps/code-studio/diff-head.js',
      'ui/js/desktop/apps/code-studio/diff-actions.js',
      'ui/js/desktop/apps/code-studio/diff-patch.js',
      'ui/js/desktop/apps/code-studio/diff-editor.js',
      'ui/js/desktop/apps/code-studio/diff-open.js',
      'ui/js/desktop/apps/code-studio/todo-store.js',
      'ui/js/desktop/apps/code-studio/todo-view.js',
      'ui/js/desktop/apps/code-studio/aura-model.js',
      'ui/js/desktop/apps/code-studio/aura-stream.js',
      'ui/js/desktop/apps/code-studio/aura-markdown.js',
      'ui/js/desktop/apps/code-studio/aura-questions.js',
      'ui/js/desktop/apps/code-studio/aura-log.js',
      'ui/js/desktop/apps/code-studio/aura-context.js',
      'ui/js/desktop/apps/code-studio/aura-composer.js',
      'ui/js/desktop/apps/code-studio/aura-suggestion.js',
      'ui/js/desktop/apps/code-studio/aura-session.js',
      'ui/js/desktop/apps/code-studio/aura-view.js',
      'ui/js/desktop/apps/code-studio/terminal-model.js',
      'ui/js/desktop/apps/code-studio/terminal.js',
      'ui/js/desktop/apps/code-studio/terminal-connection.js',
      'ui/js/desktop/apps/code-studio/terminal-view.js',
      'ui/js/desktop/apps/code-studio/terminal-list.js',
      'ui/js/desktop/apps/code-studio/terminal-links.js',
      'ui/js/desktop/apps/code-studio/terminal-input.js',
      'ui/js/desktop/apps/code-studio/terminal-find.js',
      'ui/js/desktop/apps/code-studio/terminal-commands.js',
      'ui/js/desktop/apps/code-studio/problems-model.js',
      'ui/js/desktop/apps/code-studio/output.js',
      'ui/js/desktop/apps/code-studio/problems.js',
      'ui/js/desktop/apps/code-studio/problems-view.js',
      // Workspaces
      'ui/js/desktop/apps/code-studio/workspace-model.js',
      'ui/js/desktop/apps/code-studio/workspace.js',
      'ui/js/desktop/apps/code-studio/container-start-model.js',
      'ui/js/desktop/apps/code-studio/container-start.js',
      'ui/js/desktop/apps/code-studio/workspace-menu.js',
      'ui/js/desktop/apps/code-studio/workspace-errors.js',
      'ui/js/desktop/apps/code-studio/workspace-connect.js',
      'ui/js/desktop/apps/code-studio/workspace-connect-form.js',
      'ui/js/desktop/apps/code-studio/workspace-connect-folders.js',
      // Language servers: the parts after lsp-editor.js push into its list and into the one of lsp-transport.js while they load
      'ui/js/desktop/apps/code-studio/lsp-protocol.js',
      'ui/js/desktop/apps/code-studio/lsp-config.js',
      'ui/js/desktop/apps/code-studio/lsp.js',
      'ui/js/desktop/apps/code-studio/lsp-transport.js',
      'ui/js/desktop/apps/code-studio/lsp-workspace.js',
      'ui/js/desktop/apps/code-studio/lsp-editor.js',
      'ui/js/desktop/apps/code-studio/lsp-status.js',
      'ui/js/desktop/apps/code-studio/lsp-edits.js',
      'ui/js/desktop/apps/code-studio/lsp-actions.js',
      'ui/js/desktop/apps/code-studio/lsp-apply.js',
      'ui/js/desktop/apps/code-studio/lsp-references.js',
      'ui/js/desktop/apps/code-studio/lsp-rename.js',
      'ui/js/desktop/apps/code-studio/lsp-fixes.js',
      'ui/js/desktop/apps/code-studio/lsp-hints-model.js',
      'ui/js/desktop/apps/code-studio/lsp-hints.js',
      'ui/js/desktop/apps/code-studio/lsp-counts-model.js',
      'ui/js/desktop/apps/code-studio/lsp-counts.js',
      'ui/js/desktop/apps/code-studio/lsp-settings.js',
      'ui/js/desktop/apps/code-studio/lsp-places-model.js',
      'ui/js/desktop/apps/code-studio/lsp-targets.js',
      'ui/js/desktop/apps/code-studio/lsp-hierarchy.js',
      // Preview, running, and what is built from the registries
      'ui/js/desktop/apps/code-studio/preview-model.js',
      'ui/js/desktop/apps/code-studio/preview.js',
      'ui/js/desktop/apps/code-studio/preview-view.js',
      'ui/js/desktop/apps/code-studio/preview-sources.js',
      // Projects, runs, tests and ports: the *-model.js, run-codes.js, run-entries.js, run-config.js and test-*.js parts are pure
      'ui/js/desktop/apps/code-studio/run-codes.js',
      'ui/js/desktop/apps/code-studio/run-model.js',
      'ui/js/desktop/apps/code-studio/run-words.js',
      'ui/js/desktop/apps/code-studio/project-model.js',
      'ui/js/desktop/apps/code-studio/run-entries.js',
      'ui/js/desktop/apps/code-studio/run-config.js',
      'ui/js/desktop/apps/code-studio/run-stream-model.js',
      'ui/js/desktop/apps/code-studio/tools-model.js',
      'ui/js/desktop/apps/code-studio/projects.js',
      'ui/js/desktop/apps/code-studio/tools.js',
      'ui/js/desktop/apps/code-studio/run-stream.js',
      'ui/js/desktop/apps/code-studio/runs.js',
      'ui/js/desktop/apps/code-studio/run-choice.js',
      'ui/js/desktop/apps/code-studio/run-control.js',
      'ui/js/desktop/apps/code-studio/run-screen.js',
      'ui/js/desktop/apps/code-studio/run-dialog.js',
      'ui/js/desktop/apps/code-studio/run-notice.js',
      'ui/js/desktop/apps/code-studio/test-events.js',
      'ui/js/desktop/apps/code-studio/test-parse-go.js',
      'ui/js/desktop/apps/code-studio/test-parse-jest.js',
      'ui/js/desktop/apps/code-studio/test-parse-rust.js',
      'ui/js/desktop/apps/code-studio/test-helpers.js',
      'ui/js/desktop/apps/code-studio/test-runners.js',
      'ui/js/desktop/apps/code-studio/test-scan.js',
      'ui/js/desktop/apps/code-studio/test-model.js',
      'ui/js/desktop/apps/code-studio/tests-run.js',
      'ui/js/desktop/apps/code-studio/tests-view.js',
      'ui/js/desktop/apps/code-studio/tests-results.js',
      'ui/js/desktop/apps/code-studio/tests-editor.js',
      'ui/js/desktop/apps/code-studio/port-model.js',
      'ui/js/desktop/apps/code-studio/ports.js',
      'ui/js/desktop/apps/code-studio/ports-view.js',
      'ui/js/desktop/apps/code-studio/port-preview.js',
      'ui/js/desktop/apps/code-studio/project-dialog-model.js',
      'ui/js/desktop/apps/code-studio/template-samples.js',
      'ui/js/desktop/apps/code-studio/clone-model.js',
      'ui/js/desktop/apps/code-studio/project-dialog.js',
      'ui/js/desktop/apps/code-studio/clone-form.js',
      'ui/js/desktop/apps/code-studio/project-next.js',
      'ui/js/desktop/apps/code-studio/publish-model.js',
      'ui/js/desktop/apps/code-studio/publish.js',
      'ui/js/desktop/apps/code-studio/tools-view.js',
      'ui/js/desktop/apps/code-studio/missing-bar.js',
      'ui/js/desktop/apps/code-studio/start-model.js',
      'ui/js/desktop/apps/code-studio/start.js',
      'ui/js/desktop/apps/code-studio/start-lists.js',
      'ui/js/desktop/apps/code-studio/status.js',
      'ui/js/desktop/apps/code-studio/indent.js',
      'ui/js/desktop/apps/code-studio/deck.js',
      'ui/js/desktop/apps/code-studio/commands.js',
      'ui/js/desktop/apps/code-studio/change-commands.js',
      'ui/js/desktop/apps/code-studio/diff-commands.js',
      'ui/js/desktop/apps/code-studio/palette-model.js',
      'ui/js/desktop/apps/code-studio/project-index-model.js',
      'ui/js/desktop/apps/code-studio/project-index.js',
      'ui/js/desktop/apps/code-studio/command-palette-sources.js',
      'ui/js/desktop/apps/code-studio/command-palette.js',
      'ui/js/desktop/apps/code-studio/shortcuts.js',
      'ui/js/desktop/apps/code-studio/shortcut-sheet.js',
      'ui/js/desktop/apps/code-studio/app.js'
    ]
  },
  {
    out: 'ui/js/chat/bundles/chat-vendor.bundle.js',
    parts: [
      'ui/js/vendor/markdown-it.min.js',
      'ui/js/vendor/highlight.min.js',
      'ui/js/shared/render-markdown.js'
    ]
  },
  {
    out: 'ui/js/chat/bundles/chat-runtime.bundle.js',
    parts: chatRuntimeParts
  },
  {
    out: 'ui/js/chat/main.js',
    parts: chatMainParts
  },
  // Storymaker player: the document-realm host page and the worker-realm player (part lists shared with the tests).
  { out: 'ui/js/storymaker/host.bundle.js', parts: storymakerHostParts },
  { out: 'ui/js/storymaker/player.bundle.js', parts: storymakerPlayerParts }
];

const cssBundles = [
  {
    out: 'ui/css/desktop-shell.bundle.css',
    parts: [
      'ui/css/desktop-base.css',
      'ui/css/desktop-taskbar.css',
      'ui/css/desktop-start-menu.css',
      'ui/css/desktop-windows.css',
      'ui/css/desktop-window-layouts.css',
      'ui/css/desktop-search.css',
      'ui/css/desktop-icons.css',
      'ui/css/desktop-widgets.css',
      'ui/css/desktop-widget-fritzbox.css',
      'ui/css/desktop-widget-cameras.css',
      'ui/css/desktop-modals.css',
      'ui/css/desktop-file-dialog.css',
      'ui/css/desktop-shell-overrides.css',
      'ui/css/desktop-pet.css',
      'ui/css/desktop-realtime-speech.css',
      'ui/css/desktop-sip-phone-shell.css',
      'ui/css/desktop-chrome.css',
      'ui/css/desktop-quick-settings.css',
      'ui/css/desktop-workspaces.css',
      'ui/css/desktop-window-overview.css',
      'ui/css/desktop-custom-wallpaper.css',
      'ui/css/desktop-clock-calendar.css',
      'ui/css/desktop-wallpaper-live.css',
      'ui/css/desktop-wallpaper-themes.css',
      'ui/css/desktop-theme-amiga.css',
      'ui/css/desktop-theme-cyberpunk.css',
      'ui/css/desktop-theme-black-gloss.css',
      'ui/css/desktop-theme-crazy.css',
      'ui/css/desktop-theme-lollipop.css',
      'ui/css/desktop-theme-organic.css',
      'ui/css/desktop-theme-electronic-dreams.css',
      'ui/css/desktop-theme-windows-xp.css',
      'ui/css/desktop-theme-green-slime.css',
      'ui/css/desktop-theme-voxel-world.css',
      'ui/css/desktop-theme-orbit.css',
      'ui/css/desktop-sculpture.css',
      'ui/css/desktop-theme-dimension.css',
      'ui/css/desktop-theme-giger.css',
      'ui/css/desktop-theme-minimal.css',
      'ui/css/desktop-materials.css',
      'ui/css/desktop-materials-amiga.css',
      'ui/css/desktop-materials-cyberpunk.css',
      'ui/css/desktop-materials-black-gloss.css',
      'ui/css/desktop-materials-crazy.css',
      'ui/css/desktop-materials-lollipop.css',
      'ui/css/desktop-materials-organic.css',
      'ui/css/desktop-materials-electronic-dreams.css',
      'ui/css/desktop-materials-windows-xp.css',
      'ui/css/desktop-materials-green-slime.css',
      'ui/css/desktop-materials-voxel-world.css',
      'ui/css/desktop-materials-orbit.css',
      'ui/css/desktop-materials-dimension.css',
      'ui/css/desktop-materials-giger.css',
      'ui/css/desktop-materials-minimal.css',
      'ui/css/desktop-window-titlebar-slot.css',
      'ui/css/desktop-cursors.css',
      'ui/css/desktop-polish.css',
      'ui/css/desktop-accessibility.css'
    ]
  },
  {
    out: 'ui/css/chat.bundle.css',
    parts: [
      'ui/css/tokens.css',
      'ui/css/chat.css',
      'ui/css/chat-modules.css',
      'ui/css/stt-overlay.css',
      'ui/css/session-drawer.css',
      'ui/css/integrations-drawer.css',
      'ui/css/enhancements.css',
      'ui/css/chat-themes.css',
      'ui/css/chat-header-controls.css',
      'ui/css/theme-optics.css',
      'ui/css/chat-soundscape.css',
      'ui/css/chat-standard.css'
    ]
  },
  {
    // Tokens and shared classes come first (base, overlays, colors), then the frame, then one file for each region.
    out: 'ui/css/code-studio.bundle.css',
    parts: [
      'ui/css/code-studio-base.css',
      'ui/css/code-studio-overlays.css',
      'ui/css/code-studio-colors.css',
      'ui/css/code-studio.css',
      'ui/css/code-studio-deck.css',
      'ui/css/code-studio-files.css',
      'ui/css/code-studio-notice.css',
      'ui/css/code-studio-search.css',
      'ui/css/code-studio-todo.css',
      'ui/css/code-studio-git.css',
      'ui/css/code-studio-history.css',
      'ui/css/code-studio-diff.css',
      'ui/css/code-studio-editor.css',
      'ui/css/code-studio-marks.css',
      'ui/css/code-studio-lsp.css',
      'ui/css/code-studio-changes.css',
      'ui/css/code-studio-chrome.css',
      'ui/css/code-studio-panel.css',
      'ui/css/code-studio-aura.css',
      'ui/css/code-studio-palette.css',
      'ui/css/code-studio-start.css',
      'ui/css/code-studio-settings.css',
      'ui/css/code-studio-workspace.css',
      'ui/css/code-studio-preview.css',
      'ui/css/code-studio-run.css',
      'ui/css/code-studio-tests.css',
      'ui/css/code-studio-ports.css',
      'ui/css/code-studio-project.css',
      'ui/css/code-studio-tools.css',
      'ui/css/code-studio-viewers.css',
      'ui/css/code-studio-markdown.css'
    ]
  },
  {
    out: 'ui/css/homedash.bundle.css',
    parts: [
      'ui/css/homedash-tokens.css',
      'ui/css/homedash-bridge.css',
      'ui/css/homedash-base.css',
      'ui/css/homedash-primitives.css',
      'ui/css/homedash-family-glass.css',
      'ui/css/homedash-family-tactile.css',
      'ui/css/homedash-family-minimal.css',
      'ui/css/homedash-family-instrument.css',
      'ui/css/homedash-widgets.css',
      'ui/css/homedash-page.css',
      'ui/css/homedash-theme-palettes.css',
      'ui/css/homedash-theme-classic.css',
      'ui/css/homedash-theme-aurora.css',
      'ui/css/homedash-theme-blueprint.css',
      'ui/css/homedash-theme-clay.css',
      'ui/css/homedash-theme-deco.css'
    ]
  }
];

function toPosixPath(value) {
  return value.split(path.sep).join('/');
}

function normalizeBundleContent(value) {
  return value.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trimEnd();
}

async function emitBundle(bundle, content) {
  const outPath = path.join(root, bundle.out);
  if (checkOnly) {
    let existing = null;
    try {
      existing = await readFile(outPath);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const expected = Buffer.from(content, 'utf8');
    if (!existing || !existing.equals(expected)) {
      console.error(`Outdated ${toPosixPath(bundle.out)}; run npm run build:ui`);
      process.exitCode = 1;
    } else {
      console.log(`Checked ${toPosixPath(bundle.out)} (${bundle.parts.length} parts)`);
    }
    return;
  }
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, content, 'utf8');
  console.log(`Built ${toPosixPath(bundle.out)} (${bundle.parts.length} parts)`);
}

async function buildJSBundle(bundle) {
  const sections = [];
  for (const part of bundle.parts) {
    const absolute = path.join(root, part);
    const source = (await readFile(absolute, 'utf8')).replace(/^\uFEFF/, '');
    sections.push(`\n;\n/* ${toPosixPath(part)} */\n${normalizeBundleContent(source)}\n`);
  }
  const header = [
    '// Generated by scripts/build-ui-bundles.js. Do not edit by hand.',
    '// Source files are listed in scripts/build-ui-bundles.js.',
    ''
  ].join('\n');
  await emitBundle(bundle, normalizeBundleContent(header + sections.join('')) + '\n');
}

async function buildCSSBundle(bundle) {
  const sections = [];
  for (const part of bundle.parts) {
    const absolute = path.join(root, part);
    const source = (await readFile(absolute, 'utf8')).replace(/^\uFEFF/, '');
    sections.push(`\n/* ${toPosixPath(part)} */\n${openSelectors(normalizeBundleContent(source))}\n`);
  }
  const header = [
    '/* Generated by scripts/build-ui-bundles.js. Do not edit by hand.',
    '   Source files are listed in scripts/build-ui-bundles.js. */',
    ''
  ].join('\n');
  await emitBundle(bundle, normalizeBundleContent(header + sections.join('')) + '\n');
}

await Promise.all([
  ...jsBundles.map(buildJSBundle),
  ...cssBundles.map(buildCSSBundle)
]);
