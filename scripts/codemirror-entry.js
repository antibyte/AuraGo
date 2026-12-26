// Entry point that exports everything needed by the Code Studio editor.
export {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLineGutter,
  highlightSpecialChars,
  drawSelection,
  dropCursor,
  rectangularSelection,
  crosshairCursor,
  highlightActiveLine,
  gutter,
  GutterMarker,
  hoverTooltip,
  closeHoverTooltips,
  Decoration,
  ViewPlugin,
  WidgetType,
  // Code Studio stage 2: overlay layers, own tooltips, per-line gutter classes and widgets, room after the last line.
  layer,
  RectangleMarker,
  showTooltip,
  tooltips,
  gutterLineClass,
  gutterWidgetClass,
  lineNumberMarkers,
  scrollPastEnd,
} from '@codemirror/view';
export {
  EditorState,
  Prec,
  Compartment,
  Text,
  ChangeSet,
  StateField,
  StateEffect,
  RangeSet,
  RangeSetBuilder,
  Annotation,
  Transaction,
  EditorSelection,
  Facet,
} from '@codemirror/state';
export {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  undo,
  redo,
  isolateHistory,
  // Code Studio: undo brings back the marks that went with a deleted line (editor-marks.js).
  invertedEffects,
  moveLineUp,
  moveLineDown,
  copyLineUp,
  copyLineDown,
  toggleComment,
  deleteLine,
} from '@codemirror/commands';
export { searchKeymap, highlightSelectionMatches, selectNextOccurrence } from '@codemirror/search';
export {
  javascript,
  javascriptLanguage,
  typescriptLanguage,
  jsxLanguage,
  tsxLanguage,
} from '@codemirror/lang-javascript';
export { python } from '@codemirror/lang-python';
export { go } from './codemirror-go.js';
export { cpp } from '@codemirror/lang-cpp';
export { rust } from '@codemirror/lang-rust';
export { json } from '@codemirror/lang-json';
export { html } from '@codemirror/lang-html';
export { css } from '@codemirror/lang-css';
export { markdown } from '@codemirror/lang-markdown';
export { yaml } from '@codemirror/lang-yaml';
export { sql } from '@codemirror/lang-sql';
export { java } from '@codemirror/lang-java';
export { php } from '@codemirror/lang-php';
export { xml } from '@codemirror/lang-xml';
export { shell } from '@codemirror/legacy-modes/mode/shell';
export { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
export { toml } from '@codemirror/legacy-modes/mode/toml';
export { oneDark } from '@codemirror/theme-one-dark';
export {
  defaultHighlightStyle,
  syntaxHighlighting,
  indentUnit,
  foldGutter,
  foldKeymap,
  codeFolding,
  foldCode,
  unfoldCode,
  bracketMatching,
  indentOnInput,
  StreamLanguage,
  indentService,
  LanguageSupport,
  syntaxTree,
  foldService,
  StringStream,
  // Code Studio: syntax colours from the --cs-syn-* variables (theme-tokens.js) and the tree services of stage 2.
  HighlightStyle,
  ensureSyntaxTree,
  syntaxTreeAvailable,
  foldable,
  foldedRanges,
  highlightingFor,
  getIndentUnit,
  matchBrackets,
} from '@codemirror/language';
export { tags, tagHighlighter, highlightTree } from '@lezer/highlight';
export {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  snippetCompletion,
  startCompletion,
  ifNotIn,
  completionStatus,
  snippet,
  // Code Studio stage 3: Tab belongs to a suggestion of the model only while no list and no snippet field needs it.
  closeCompletion,
  hasNextSnippetField,
  hasPrevSnippetField,
} from '@codemirror/autocomplete';
export { lintKeymap, linter, lintGutter, setDiagnostics } from '@codemirror/lint';
// Code Studio IDE package 2b: the LSP client core (ui/js/desktop/apps/code-studio/lsp.js). References, rename and
// formatting of the library stay out; package 2c brings its own UI for them.
export {
  LSPClient,
  LSPPlugin,
  Workspace,
  serverCompletion,
  hoverTooltips,
  signatureHelp,
  showSignatureHelp,
  serverDiagnostics,
  jumpToDefinition,
  jumpToDefinitionKeymap,
} from '@codemirror/lsp-client';
// Code Studio stage 2: the diff editor, the change marks in the gutter and the conflict view share these chunks.
export {
  MergeView,
  unifiedMergeView,
  getChunks,
  goToNextChunk,
  goToPreviousChunk,
  getOriginalDoc,
  originalDocChangeEffect,
  uncollapseUnchanged,
  Chunk,
  diff,
  presentableDiff,
} from '@codemirror/merge';
