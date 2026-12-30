package ui

import (
	"strings"
	"testing"
)

func TestFileManagerInlineRenameMarkers(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/file-manager.js")
	for _, marker := range []string{
		"data-rename-input",
		"finishRename",
		"cancelRename",
		"fm.renamePath === file.path",
		"event.key === 'Enter'",
		"event.key === 'Escape'",
		"renameInput.addEventListener('blur'",
		"method: 'PATCH'",
		"old_path: path",
		"new_path: nextPath",
		"/api/desktop/file",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("file manager rename missing marker %q", marker)
		}
	}

	cssText := readAllDesktopCSS(t)
	if !strings.Contains(cssText, ".fm-rename-input") {
		t.Fatalf("desktop stylesheet missing file manager rename input rule")
	}
}

func TestFileManagerAsyncStateIsWindowScoped(t *testing.T) {
	t.Parallel()

	core, err := Content.ReadFile("js/desktop/file-manager/core-render.js")
	if err != nil {
		t.Fatal(err)
	}
	operations, err := Content.ReadFile("js/desktop/file-manager/actions-operations.js")
	if err != nil {
		t.Fatal(err)
	}
	input, err := Content.ReadFile("js/desktop/file-manager/actions-input.js")
	if err != nil {
		t.Fatal(err)
	}
	for _, marker := range []string{
		"navigationGeneration: 0",
		"function withInstance(instance, callback)",
		"function isLiveInstance(instance)",
		"const generation = ++instance.navigationGeneration",
		"instance.navigationGeneration !== generation",
		"fm.renameDraft = renameInput.value",
	} {
		if !strings.Contains(string(core), marker) {
			t.Fatalf("file manager source missing per-window lifecycle marker %q", marker)
		}
	}
	for _, marker := range []string{
		"setActiveInstance(instance)",
		"withInstance(instance, () =>",
		"if (!isLiveInstance(instance)) return;",
		"fm.renameDraft = file.name",
	} {
		if !strings.Contains(string(operations), marker) {
			t.Fatalf("file manager operations missing stale-window guard %q", marker)
		}
	}
	if !strings.Contains(string(input), "if (renameInput.isConnected && activeFileArea(instance)?.contains(renameInput)) withInstance(instance, () => finishRename(renameInput))") {
		t.Fatal("detached or inactive rename input must not submit under a different pane")
	}
}

func TestFileManagerKeyboardShortcutsAreInstanceScoped(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/file-manager.js")
	if strings.Contains(source, "document.activeElement === document.body") {
		t.Fatalf("file manager keyboard shortcuts must not run from body focus")
	}
	for _, marker := range []string{
		"fm.activeKeyboardWindow",
		"root.addEventListener('focusin'",
		"root.addEventListener('pointerdown'",
		"instance.activeKeyboardWindow = instance.windowId",
		"fm.activeKeyboardWindow !== fm.windowId",
		"root.contains(document.activeElement)",
		"function focusFileItem(path, rename = false)",
		"document.activeElement === root && activeFileArea(instance) === main",
		"focusFileItem(path);",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("file manager keyboard shortcut scoping missing marker %q", marker)
		}
	}
}

func TestFileManagerToolbarAndContextMenuCleanup(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/file-manager.js")
	if count := strings.Count(source, "function updateToolbarState()"); count != 1 {
		t.Fatalf("file manager toolbar updater count = %d, want 1", count)
	}
	for _, marker := range []string{
		"Math.max(8,",
		"menuRect.left < 8",
		"menuRect.top < 8",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("file manager context menu clamp missing marker %q", marker)
		}
	}
}

func TestFileManagerContextMenuPreservesThemeIconKeys(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/file-manager.js")
	for _, marker := range []string{
		"icon: item.icon || 'tools'",
		"fallback: contextIconGlyph(item.icon)",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("file manager context menu theme icon conversion missing marker %q", marker)
		}
	}
	if strings.Contains(source, "icon: contextIconGlyph(item.icon)") {
		t.Fatal("file manager context menu must not pass legacy glyphs as icon keys")
	}
}

func TestFileManagerItemsCanDropOntoDesktop(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/main.js") + "\n" + readDesktopAssetText(t, "js/desktop/file-manager.js")
	fileManagerSource := readDesktopAssetText(t, "js/desktop/file-manager.js")
	if !strings.Contains(fileManagerSource, "const DESKTOP_FILE_DRAG_TYPE = 'application/x-aurago-desktop-files';") {
		t.Fatal("file manager bundle must define its own desktop file drag payload type")
	}
	for _, marker := range []string{
		"const DESKTOP_FILE_DRAG_TYPE = 'application/x-aurago-desktop-files'",
		"function fileManagerDragPayload(path)",
		"e.dataTransfer.setData(DESKTOP_FILE_DRAG_TYPE, JSON.stringify(fileManagerDragPayload(path)))",
		"function wireDesktopFileIconDrag(btn)",
		"btn.addEventListener('dragstart', event =>",
		"function desktopFileDragPayload(event)",
		"function wireDesktopFileDrops()",
		"function moveDraggedFilesToDesktop(paths, clientX, clientY)",
		"function fileManagerDragPayloadFromEvent(event)",
		"function moveDroppedDesktopFilesToFolder(paths, destPath)",
		"dragType: DESKTOP_FILE_DRAG_TYPE",
		"await api('/api/desktop/file',",
		"body: JSON.stringify({ old_path: src, new_path: newPath })",
		"saveIconPosition('desktop-entry-' + newPath",
		"workspace.addEventListener('drop', handleDesktopFileDrop)",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("desktop file drag-to-desktop integration missing marker %q", marker)
		}
	}
}

func TestFileManagerTrashRestoreMarkers(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/file-manager.js")
	for _, marker := range []string{
		"desktop.fm.restore",
		"selection-restore",
		"callbacks.restoreFromTrash",
		"action: 'empty-trash'",
		"function restoreSelected()",
		"function isTrashFolderPath(",
		"function isTrashItemPath(",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("file manager trash restore missing marker %q", marker)
		}
	}
}

func TestDesktopFileDragPayloadCanDropOnTrash(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/main.js")
	for _, marker := range []string{
		"function wireDesktopFileTrashDrop(btn)",
		"if (isTrashIcon(btn)) { wireDesktopFileTrashDrop(btn); return; }",
		"btn.addEventListener('dragover', event =>",
		"btn.addEventListener('drop', async event =>",
		"event.stopPropagation()",
		"await movePathsToTrash(payload.paths)",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("desktop file drag-to-trash integration missing marker %q", marker)
		}
	}
}

func TestDesktopAndFileManagerShareCutCopyPaste(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/main.js") + "\n" + readDesktopAssetText(t, "js/desktop/file-manager.js")
	for _, marker := range []string{
		"window.AuraDesktopFileClipboard",
		"function setDesktopFileClipboard(mode, paths)",
		"function hasDesktopFileClipboard()",
		"async function pasteDesktopFileClipboard(destBase, options)",
		"const batchPaths = desktopBatchPaths(btn)",
		"setDesktopFileClipboard('cut', batchPaths)",
		"setDesktopFileClipboard('copy', batchPaths)",
		"{ label: t('desktop.fm.cut'), action: 'cut'",
		"{ label: t('desktop.fm.copy'), action: 'copy'",
		"{ label: t('desktop.fm.paste'), action: 'paste'",
		"pasteDesktopFileClipboard(destBase",
		"desktop.fm.paste",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("desktop shared cut/copy/paste integration missing marker %q", marker)
		}
	}
}

func TestDesktopCoreFileCreationUsesLocalPathJoinHelper(t *testing.T) {
	t.Parallel()

	source := rawDesktopAssetText(t, "js/desktop/core/menus-and-routing.js")
	for _, signature := range []string{
		"async function createFileInPath(basePath)",
		"async function createFolderInPath(basePath)",
		"async function renamePath(path)",
	} {
		body := jsFunctionBodyInWindowMenuTest(t, source, signature)
		if strings.Contains(body, "joinPath(") {
			t.Fatalf("%s must not use the file-manager-local joinPath helper", signature)
		}
		if !strings.Contains(body, "workspaceJoinPath(") {
			t.Fatalf("%s must use workspaceJoinPath from the desktop core runtime", signature)
		}
	}
	// renderFiles (the desktop file toolbar) lives in editor-filemenu.js.
	settings := rawDesktopAssetText(t, "js/desktop/apps/editor-filemenu.js")
	if strings.Contains(settings, "joinPath(state.filesPath, 'untitled.txt')") {
		t.Fatal("desktop file toolbar must not reference the file-manager-local joinPath helper")
	}
	if !strings.Contains(settings, "workspaceJoinPath(state.filesPath, 'untitled.txt')") {
		t.Fatal("desktop file toolbar must use workspaceJoinPath for new file paths")
	}
	if strings.Contains(settings, "joinPath(path || state.filesPath, 'untitled.txt')") {
		t.Fatal("desktop fallback file menu must not reference the file-manager-local joinPath helper")
	}
	if !strings.Contains(settings, "workspaceJoinPath(path || state.filesPath, 'untitled.txt')") {
		t.Fatal("desktop fallback file menu must use workspaceJoinPath for new file paths")
	}
}

func TestDesktopClipboardPastePreservesFileManagerRootPath(t *testing.T) {
	t.Parallel()

	mainSource := readDesktopAssetText(t, "js/desktop/main.js")
	fileManagerSource := readDesktopAssetText(t, "js/desktop/file-manager.js")
	for _, marker := range []struct {
		name   string
		source string
		want   string
	}{
		{
			name:   "desktop paste defaults only when destination is omitted",
			source: mainSource,
			want:   "normalizeDesktopPath(destBase == null ? 'Desktop' : destBase)",
		},
		{
			name:   "file manager paste snapshots and preserves an empty root path",
			source: fileManagerSource,
			want:   "const targetBase = destBase == null ? instance.currentPath : destBase;",
		},
		{
			name:   "file manager paste passes the captured destination to shared operations",
			source: fileManagerSource,
			want:   "await ops.paste(targetBase, {",
		},
	} {
		if !strings.Contains(marker.source, marker.want) {
			t.Fatalf("%s missing marker %q", marker.name, marker.want)
		}
	}
}

func TestFileManagerMobileInteractionMarkers(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/file-manager.js")
	for _, marker := range []string{
		"function isTouchLikePointer(event)",
		"function wireLongPress(element, callback, options)",
		"function openFileItem(path, type)",
		"function handleSidebarToggle()",
		"fm.sidebarOpen",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("file manager mobile interaction missing marker %q", marker)
		}
	}
}

func TestFileManagerDocumentMountMediaOpensInline(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/main.js") + "\n" + readDesktopAssetText(t, "js/desktop/file-manager.js")
	for _, marker := range []string{
		"function mediaPreviewURL(file)",
		"function mediaDownloadURL(file)",
		"url.searchParams.set('inline', '1')",
		"? `<video controls autoplay src=\"${esc(mediaPreviewURL(file))}\"></video>`",
		"? `<audio controls autoplay src=\"${esc(mediaPreviewURL(file))}\"></audio>`",
		"<a class=\"vd-button\" href=\"${esc(mediaDownloadURL(file))}\" download",
		"if (entry.web_path || entryLooksPlayableMedia(entry)) return openMediaPreview(entry);",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("file manager document-mount media playback missing marker %q", marker)
		}
	}
}

func TestDesktopFilesCanBeAddedOrAskedInAgentChat(t *testing.T) {
	t.Parallel()

	mainSource := readDesktopAssetText(t, "js/desktop/main.js")
	fileManagerSource := readDesktopAssetText(t, "js/desktop/file-manager.js")
	agentChatSource := readDesktopAssetText(t, "js/desktop/apps/agent-chat.js")
	combined := mainSource + "\n" + fileManagerSource + "\n" + agentChatSource
	for _, marker := range []string{
		"function chatFileContextFromEntry(entry)",
		"function addFileContextToChat(file)",
		"function askAgentAboutFile(file)",
		"function chatContextPayload(host)",
		"sendDesktopChatStream(host, message, chatContextPayload(host))",
		"body: JSON.stringify({ message, context })",
		"{ label: t('desktop.fm.add_to_chat'), action: 'add-to-chat'",
		"{ label: t('desktop.fm.ask_agent'), action: 'ask-agent'",
		"{ label: t('desktop.fm.add_to_chat'), icon: 'chat'",
		"{ label: t('desktop.fm.ask_agent'), icon: 'agent'",
		"openAgentChatForFile(entry)",
		"desktop.chat_ask_file_prompt",
	} {
		if !strings.Contains(combined, marker) {
			t.Fatalf("desktop file agent chat integration missing marker %q", marker)
		}
	}

	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		text := rawDesktopAssetText(t, "lang/desktop/"+lang+".json")
		for _, key := range []string{"desktop.fm.add_to_chat", "desktop.fm.ask_agent", "desktop.chat_file_context", "desktop.chat_ask_file_prompt"} {
			if !strings.Contains(text, `"`+key+`"`) {
				t.Fatalf("%s desktop translations missing %q", lang, key)
			}
		}
	}
}
