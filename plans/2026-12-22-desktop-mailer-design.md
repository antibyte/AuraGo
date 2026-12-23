# Desktop Mailer: Design Record

Status: Approved and built (2026-12-22). User handbook: `documentation/manuals/{de,en}/28-mailer.md`. Rules for changes: Mailer section in `ui/js/desktop/apps/AGENTS.md`.

## Goal
A mail client on the level of a top product: nothing in the way, every frequent action one gesture away, nothing scary, and a few small moments that make it pleasant to work with. No function of the old app was dropped.

## Principles
1. **The mail is the stage.** No product name, logo or status bar inside the app.
2. **One gesture away.** Frequent actions work by hover button, key, drag, context menu, swipe and command palette, under the same name everywhere.
3. **Nothing is scary.** Archive, trash, junk, move, snooze, read state and star can be undone. Only permanent deletion asks first.
4. **Instant.** The list changes with the click; a refusal by the server brings the row back with a clear sentence.
5. **Small moments, never in the way.** Motion is short, interruptible and off under `prefers-reduced-motion`.

## Decisions
1. **Colours** come only from the theme materials (`--vd-mat-*`, `--vd-theme-*`, `--vd-accent`) through the `--mail-*` tokens in `desktop-app-mailer.css`. A filled accent surface always uses the pair `--mail-fill` / `--mail-on-fill`. Text has at least 4.5:1 in all 18 theme variants.
2. **Layout by container width**, never by viewport: from 1100 px side bar, list and reader; from 720 px the side bar shrinks to icons; below that one pane with a drawer, a floating compose button and a bottom bar in the reader.
3. **Undo waits before it sends.** Archive, trash, junk, move and snooze leave the list at once, but the request goes out only after 6 seconds, on leaving the app or when a different action follows. Reason: the server cannot put a moved mail back into its old folder reliably. Star and read state are sent at once and undone by the opposite action.
4. **Reply inside the conversation.** The composer is one component for the window and for the place under the mail. The quoted mail is folded, but the saved draft always contains it in full.
5. **Sending** keeps the 10 second undo window of the server. If the server cannot confirm a delivery, the outbox says so and never resends on its own.
6. **Snooze and "send later"** use one picker. German uses one word family for snooze: Zurückstellen, Zurückgestellt, Zurückholen.
7. **Writing help and summary** run only after a click, and the text and provider are named before anything leaves the machine.
8. **Conversation length** in the list is `conversation_count` (everything the reader shows), while `count` stays the number of mails that match the view.

## Mail content and safety
- Mail HTML is sanitized and shown in a sandboxed frame without scripts, forms or top navigation. The frame shares the origin of the desktop, because its height can only be measured that way; the content security policy inside it therefore forbids scripts explicitly, and a test guards the sandbox value.
- Pictures from the internet load only after "Bilder laden". Addresses in the home network and on AuraGo itself are refused even then.
- Pictures embedded in the text do not count as attachments in the list and in the attachment filter. The rule condition "has attachment" in `internal/mailer/rules.go` still counts them, so that existing rules keep their meaning.

## Server additions
- Thread lists carry attachment names, labels, the conversation length and the counts for the side bar.
- `mailer_messages_list` and `mailer_messages_filter` are covering indexes for the list, the search and the filters.
- `mailer_message_facts` stores per message whether it has files and who it was addressed to. Triggers keep it current, also for writes by an older program version; older mail is filled in small background batches after the start, and until then the stored body answers. All changes are additive.

## Speed
- The list keeps one shared set of row buttons and uses 3D only while a picture turns. Before, 75 % of the frames came late while scrolling; now none.
- The composer runs one save at a time. While a large file uploads, saving waits for it.

## Known limits
- One damaged row in the database still breaks the page it is on, as before.
- Not tried with a real mail server, OAuth sign-in, a screen reader, a real touch device, Firefox or Safari. The texts in the 14 languages besides German and English had no review by native speakers.
