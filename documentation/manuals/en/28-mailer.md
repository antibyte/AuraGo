# Chapter 28: Mailer – email on the desktop

Mailer is the email app in the Desktop's Communication category. It shows your existing mailboxes (IMAP or POP3 with
SMTP, Google, Microsoft and AgentMail) in one window and keeps them in sync in the background, even while the window is
closed. It has no calendar and no PGP or S/MIME support.

Technical details for administrators (configuration, OAuth callback address, storage, API routes) are in the
[operator reference](../../mailer.md).

## Table of Contents
1. [What You Need](#what-you-need)
2. [First Steps](#first-steps)
3. [Connecting Accounts](#connecting-accounts)
4. [Reading and Organizing Mail](#reading-and-organizing-mail)
5. [Writing and Sending](#writing-and-sending)
6. [Writing Assistance and Summaries](#writing-assistance-and-summaries)
7. [Search and Commands](#search-and-commands)
8. [Keyboard Shortcuts](#keyboard-shortcuts)
9. [Settings](#settings)
10. [Background Sync and Agent Access](#background-sync-and-agent-access)
11. [On a Phone](#on-a-phone)
12. [Good to Know](#good-to-know)
13. [Privacy and Safety](#privacy-and-safety)
14. [When Something Goes Wrong](#when-something-goes-wrong)

---

## What You Need

Mailer is a built-in Desktop app with no switch of its own. It is there whenever the Virtual Desktop is on, and it
depends on these settings:

- **Config → Apps & workspaces → Virtual Desktop** → "Enable Virtual Desktop" (`virtual_desktop.enabled`; the shipped
  `config_template.yaml` turns it on, a config without the key leaves it off). While the desktop is off, Mailer refuses
  all changes.
- **Mailer → Settings → Accounts → "Fetch email in the background"**. This is Mailer's own on/off switch. It is off on a
  new installation. While it is off, Mailer does not fetch new mail or load message bodies, and it refuses changes and
  sends. You can still link accounts. The value is stored in Mailer's database, not in `config.yaml`.
- **Config → Apps & workspaces → Virtual Desktop** → "Read-only mode" (`virtual_desktop.readonly`). Mail stays readable, but
  drafts, rules, read marks, account changes and sends are blocked.

Each account type has its own prerequisites:

- **Classic IMAP or POP3 accounts** need server names and a password. Use TLS or STARTTLS; see
  [Email Configuration](./08-integrations.md#email-configuration).
- **Google accounts** need the gog integration (**Config → Productivity → Google Workspace via gog**) or **Config → Productivity →
  Google Workspace**, with mail permissions for the account.
  See [Google Workspace Through gog](./08-integrations.md#google-workspace-through-gog).
- **Microsoft accounts** need your own Microsoft app registration (client ID and secret).
- For **Google and Microsoft**, enable **OAuth for Mailer only** in the Desktop settings to keep
  `agent.allow_network_requests` off. This option starts off. Existing network permissions still work.
- **AgentMail** needs **Config → Communication → AgentMail** with **Enabled** on and a primary inbox ID. Mailer links that
  inbox; it does not create one. See [AgentMail Integration](./08-integrations.md#agentmail-integration).

## First Steps

Without an account, Mailer greets you with "Connect your first account" and the button **Add account**.

1. Open **Mailer** in the start menu, category Communication.
2. Open the **Settings** (gear at the bottom left) and switch on **Fetch email in the background** under **Accounts**.
3. Click **Add account** and choose **Email** (any provider with IMAP or POP3), **Google** (Gmail and Google Workspace) or
   **Microsoft** (Outlook and Microsoft 365). Enter the address first: for well-known providers Mailer fills in the server
   details itself. An account AuraGo already knows is connected under **Available accounts**.
4. Click **Test receiving** and **Test sending** on the new account. The tests only sign in, they do not send anything.

Your mail then appears, and Mailer keeps it up to date in the background.

Enter a separate SMTP password when the host or username differs. IMAP moves need MOVE and permanent deletion needs
UIDPLUS. When the destination UID is unavailable after a move, wait for the next sync before acting on that message.

## Connecting Accounts

A source is an account an integration already knows: a classic account, a GoG account, a Google Workspace account or the
AgentMail inbox. Linking does not copy passwords or tokens into Mailer.

### Classic IMAP or POP3 accounts

Click **Add account** → **Email** and fill in the account name, the email address, the **Receiving protocol** and
**Receiving security** (**TLS from connection start** or **STARTTLS**), the incoming server and port, the **Outgoing SMTP
server**, its port and **Sending security**, plus **Username** and **Password**. The **Server settings** section is folded
and opens when you need it.

- The **Incoming port** field is shared by both protocols and starts at 993. Set 995 for POP3 with TLS, 143 for IMAP with
  STARTTLS or 110 for POP3 with STARTTLS.
- The password is stored in the Vault as `email_<id>_password`. SMTP username and SMTP password are optional; the SMTP
  password is stored as `email_<id>_smtp_password`.
- The new account starts with agent access and the inbox watcher off. If Mailer cannot connect, the account stays saved
  with the message "The account was created, but its connection could not be completed."
- An email address can have only one account. If it already exists, Mailer says "There is already an account for this address."

### Google accounts

**Add account** → **Google** offers **Gmail API** (the default), IMAP and POP3. Pick an existing GoG or Google Workspace
source in the list, or **Set up Google OAuth** to use your own client ID and client secret (stored in the Vault). New Google
accounts may read, send, change read state, labels and folders, but not delete permanently. For the redirect address, see
the [operator reference](../../mailer.md#oauth-application-registration).

### Microsoft accounts and AgentMail

**Add account** → **Microsoft** needs your own Microsoft app registration. Receiving uses IMAP or POP3, and sending uses
Microsoft's SMTP server. Tenant policies can still block SMTP sign-in.

AgentMail appears as a source once a primary inbox is configured. Replies stay in the AgentMail conversation while the
subject is unchanged.

### Linking, unlinking and account options

**Connect** links a source. **Disconnect** removes a connected account from Mailer. The confirmation reads: "Remove this
account from Mailer? Its shared integration and stored mail remain intact." The integration and the provider mailbox are
not deleted.

Each connected account also has these options under **Settings → Accounts**:

- **Active**: switched off, the account is not fetched. Its status then reads "Switched off".
- **Read only**: Mailer can only restrict an account, never widen it.
- **Agent has access** (shown for email and Google sources only, see
  [Background Sync and Agent Access](#background-sync-and-agent-access)).
- **Signature**: the signature used for this account.
- **Folders**: the mapping for Archive, Drafts, Spam, Sent and Trash.
- **Sign in again** or **Re-authorize** when the provider needs a new sign-in or new permissions. An expired sign-in shows
  "Microsoft wants you to sign in again."

Passwords and server settings are changed in the AuraGo configuration under "Email" (for Google: "Google Workspace via gog"
or "Google Workspace"), not in Mailer.

## Reading and Organizing Mail

### The three areas

Accounts, folders and labels are on the left, your mail list is in the middle, the open conversation is on the right. When
nothing is open, the right side shows what is waiting for you: messages that were not sent, snoozed mail that returns today,
unfinished drafts and unread mail. Each item has a button that takes you straight there.

- **Collapse sidebar** (key `[`) makes the left column narrow. In windows below 1100 pixels this happens by itself.
- Drag the edge of the list to change its width.
- **Comfortable** shows previews and attachments, **Compact** shows more emails at a glance. Switch with `Shift`+`D`, in the
  **More** menu above the list, or in the settings.

### The list

The list is grouped by day: today, yesterday, **This week**, **Last week**, then by month. Unread mail has a dot and bold type.
Each row also shows the names of the first attachments and up to two labels. The number next to the sender tells you how many
messages the conversation has.

- **All**, **Unread**, **Starred** and **Attachments** above the list filter with one click.
- The **More** menu changes the order, selects all loaded emails and marks everything as read.
- When new mail arrives while you are reading further down, the list stays where it is. A hint such as "2 new emails" appears
  at the top, and a click takes you there.

### Tidying up

There are several ways to do every frequent action. Use the one you like:

- **Hover:** point at a row, and buttons for archiving, deleting, snoozing and the read status appear in it.
- **Right-click:** the menu shows all actions and their keys.
- **Select:** point at the picture of a row, and it turns into a checkbox. A click selects the email, `Shift`+click selects a whole
  range, `Ctrl`+click adds single rows. A bar with all actions for the selection appears at the bottom.
- **Drag:** drag an email or the whole selection onto a folder or a label. Dropped on **Starred**, it is starred. Dropped on
  **Snoozed**, Mailer asks for the time. Folders of another account do not accept it.
- **Keys:** `J` and `K` move through the mail, `E` archives, `Del` deletes. All keys are listed
  [further down](#keyboard-shortcuts).

After archiving or deleting, Mailer opens the next email. In the settings you can choose **Back to the list** instead.

### Undo

You can take back archiving, deleting, spam, moving, snoozing and labels for 6 seconds: with **Undo** on the card that appears at the
bottom, or with `Z`. The ring on the card shows the time. It stops while you point at the card.

- The change goes to your provider only when the ring has run out. If you close Mailer earlier, it is sent at once.
- A star or the read status of a single email can be taken back with `Z` within 30 seconds, without a card.
- If the provider refuses a change, the email is back in its place and the card offers **Retry**.
- **Delete permanently** cannot be undone. That is why Mailer asks first. In the trash, `Del` leads to the same question.

### Snooze

A snoozed email leaves the inbox and returns at the time you choose. Other mail programs still show it. You can pick **This
evening** (18:00), **Tomorrow morning** (8:00), **This weekend** (Saturday, 10:00) and **Next week** (Monday, 8:00). When one of
these has already passed, Mailer offers a suitable one instead, for example **In 3 hours**. The calendar below takes any other
time.

Everything you snoozed is listed under **Snoozed**. **End snooze** puts an email back into the inbox at once.

### Reading a conversation

Mailer shows all messages of a conversation below each other. Those you have read are shortened to one line, and a click opens
them. In long conversations the middle ones are folded, for example into "3 more messages". Your own messages are called "You".

- **Pictures:** pictures from the internet stay hidden, because they can tell a sender that you opened the email. **Load
  pictures** shows them for this message only. Printing uses the same choice. Mailer never loads addresses from your home network.
- **Look:** simple emails take the colors of your desktop. Designed newsletters stay on white paper.
- **One-time codes:** when an email contains a sign-in code, it appears as a button above the text. A click copies it.
- **Attachments:** pictures open in a large view in which the arrow keys browse. All other files are downloaded, from two files on
  also together with **Download all**.
- **Quotes:** older quoted text is folded behind a button with three dots.
- **Links:** point at a link, and the bottom line shows where it really leads.
- **Contact:** a click on the sender opens their card. From there you copy the address, write to them, see all their mail or create a
  **Rule for this sender**.
- **Rules:** when a rule changed the email, a small line says so. If something went wrong, you can repeat it there.
- **Print** and **Download EML** are under **More actions**.

An opened email counts as read right away. Under **Settings → Appearance** you can change that to **After 3 seconds** or **Only by
hand**.

## Writing and Sending

### A new email

**Compose** (key `C`) opens a window of its own. Mailer suggests contacts while you type an address. An address that is not
complete turns red. The sender field only appears when you have several accounts that can send.

The bar at the bottom holds files, pictures and stickers, the formatting (**Aa**), templates, signatures, the writing assistance,
and dictation if it is set up in AuraGo. You can also drag files into the window. Select text, and the formatting appears right
above it.

Mailer keeps saving your draft, and the bar says when it did so last. While a large file is uploading, saving waits until it is
done. If you changed the same draft in two windows, Mailer asks whether to keep your edits or load the other version.

### Replying

Click into the reply field below the email, or press `R` (reply), `A` (reply to all) or `F` (forward). You write right inside the
conversation. The quoted message is folded, but it is sent in full.

- **Open in its own window** moves the reply into a large window.
- **Close, keep the draft** puts it aside. It is back when you open the conversation again.
- If an address takes no replies, for example `noreply`, Mailer says so and only offers forwarding.

### Sending

`Ctrl`+`Enter` or **Send** sends the email. You then have 10 seconds for **Undo**, which opens the draft again with everything in
it. After sending, the window closes by itself, unless you are using it.

- **Send later:** the arrow next to **Send** opens the same time picker as snoozing.
- **Forgotten attachment:** if you write "attached" and there is no file, Mailer reminds you. It also asks once about a missing
  subject. **Send anyway** always works.
- **Discard draft** can be taken back with **Undo** as well.

### The outbox

The **Outbox** shows what needs you first, then everything on its way, and finally what is done. An email that was not sent
names the reason. Go on with **Send again** or **Edit**.

**Delivery status unknown** means that the connection broke at the very moment of sending, and nobody knows whether the email
arrived. So that it does not arrive twice, Mailer never sends it again by itself.

1. Click **Check Sent**. If it is there, all is well.
2. If it is not there, click **Write again**. Mailer creates a new draft with the same content.

## Writing Assistance and Summaries

Both use the AI providers you set up in AuraGo. Nothing is sent without a click, and Mailer always tells you beforehand which text
goes to which provider. Recipients and attachments never go along.

**Writing assistance** (the button with the sparks in the compose window): choose **Shorter**, **Friendlier**, **More factual**,
**Improve**, **Translate** or **From notes**, or say in your own words what should change. If part of the text is selected, only that
part is changed. You see **Before** and **After** and decide with **Apply** or **Discard**.

**Summarize** appears above conversations from three messages on, or with long texts. **Suggest** next to the reply field drafts a
reply. The first time, Mailer shows what is sent and waits for your consent. If a conversation is very long, only the newest
messages are sent.

- If LLM Guardian checks your email, it sees the text first. If the text contains suspicious instructions to the AI, it is not
  passed on.
- The writing assistance cannot send anything, change recipients or read other mail.
- Without a provider, or when Mailer is read-only, these buttons are hidden.

## Search and Commands

The field above the list searches mail and runs commands. Open it with `Ctrl`+`K`, `Ctrl`+`F` or `/`.

- **Search:** type a word and press `Enter`. Mailer searches everything it has already fetched.
- **People:** type a name to see all mail from that person or to write to them.
- **Jump and act:** type the name of a folder or a command, for example "Archive" or "Refresh".
- **Advanced** searches by **From**, **To or Cc**, **Subject** and period. Each filter then stands in the field as a tag, and its
  cross removes it.
- **Search provider:** when an older email is missing, search the chosen account and folder directly at the provider.
  Filters do not work there. When you set one, Mailer searches on your computer again.

## Keyboard Shortcuts

`?` shows this list in Mailer too. The keys do nothing while you type in a field.

| Key | Effect |
|---|---|
| `J` / `K` | Next / previous email |
| `Enter` | Open |
| `E` | Archive |
| `Del` or `#` | Move to trash, in the trash delete permanently |
| `!` | Mark as spam |
| `B` | Snooze |
| `V` | Move |
| `L` | Set a label |
| `S` | Star or unstar |
| `M` | Mark as read or unread |
| `X` | Select |
| `Z` or `Ctrl`+`Z` | Undo |
| `R` / `A` / `F` | Reply / reply to all / forward |
| `C` | New email |
| `Ctrl`+`K` or `/` | Search and commands |
| `Shift`+`D` | Switch between Comfortable and Compact |
| `[` | Collapse or expand the sidebar |
| `Esc` | One step back |
| `Ctrl`+`Enter` | In the compose window: send |
| `Ctrl`+`S` | In the compose window: save the draft |
| `Ctrl`+`K` | In the compose window: set a link |

## Settings

The gear at the bottom of the sidebar opens the settings.

- **Accounts:** for each account you decide whether it is fetched (**Active**), whether you only read (**Read only**) and whether the
  agent may use it (**Agent has access**). The arrow on the right shows signature, folder mapping, connection tests and
  **Disconnect**.
- **Templates** and **Signatures:** the list is on the left, editing with a preview on the right. You choose the signature per
  account.
- **Rules:** a rule reads like a sentence, for example: when the sender contains "Nordbahn", then move to Travel. The preview shows
  which emails it would affect, and you can apply it to them right away. The condition "has attachments" ignores pictures
  embedded in the text.
- **Appearance:** density, what happens after archiving or deleting, and when an email counts as read. These three settings apply to
  this browser only. Colors and type come from the desktop theme.

## Background Sync and Agent Access

While **Fetch email in the background** is on, AuraGo syncs each account whether or not the Mailer window is open. A quiet
mailbox is checked about every five minutes. New mail, an unfinished page, a deletion or an error brings the next check
forward to about one minute. A manual sync and the first check after startup run at once. Open windows update live.

The sidebar foot shows the sync state, for example "Updated just now", "{n} min ago", "Connection problem", "Updating" or
"Sign in again".

**Agent access.** The agent has its own email tools. They work with the accounts in **Config → Communication → Email**
(`email_accounts`) that allow agent access:

- **Agent has access** sets `agent_access` for an account. Accounts created in Mailer start with it off. Older IMAP accounts
  without that entry keep the access they had. In Mailer the switch is offered for email and Google sources only.
- POP3 accounts and accounts that use OAuth or XOAUTH2 never give the agent access, even when the setting is on.
- AgentMail follows its own **Enabled** switch under **Config → Communication → AgentMail**; Mailer does not change it.
- A read-only account lets the agent read mail, but not send it.

**Inbox watcher.** Under **Config → Communication → Email** → "Inbox Watcher", switch on **"Watch enabled"** and set **"Watch Folder"**
(INBOX by default) and **"Interval (seconds)"** (120 by default). The watcher checks IMAP accounts that allow agent
access and tells the agent about new mail, which it can then fetch. Flagged messages are reported separately. In the same
section, **"Account enabled"** switched off disables an account, and **"Allow sending emails"** switched off makes it
read-only.

## On a Phone

On narrow screens you see one area at a time. The menu in the search field opens the sidebar.

- **Swipe right** archives an email, **swipe left** snoozes it.
- **Hold** selects an email. Tap others to add them.
- In an open email the most important actions are in the bar at the bottom. Swipe inwards from the left edge to go back to the list.
- **Compose** floats above the list at the bottom right.

## Good to Know

| Item | Limit |
|---|---|
| Attachment, per file | 25 MiB |
| Attachments, per outgoing message | 25 MiB together |
| Outgoing message, including text | 32 MiB |
| Attachments stored locally, in total | 512 MiB |
| Writing assistant input | 32 KB draft and 32 KB context |
| Classic email accounts in Mailer | 100 |
| GoG accounts in total | 20 |
| IMAP message that can be loaded | 16 MiB |
| AgentMail attachments, sent | `agentmail.max_attachment_mb` in total (10 MiB by default, at most the 25 MiB provider limit) |
| AgentMail attachments, downloaded | 25 MiB (provider limit) |

- **POP3 mail lives on your computer.** Folders and read state are local, and sync never deletes messages on the server.
- **Not in this version:** calendar, PGP and S/MIME, and autonomous mailbox actions by the assistant.

## Privacy and Safety

**What leaves the machine.** Mail traffic goes to the servers you configure: IMAP, POP3 and SMTP, the Gmail API for Google
accounts, Microsoft's servers for Microsoft accounts, and the AgentMail API. Writing assistance sends the displayed draft and
context to your chosen provider, and to the email scanner if LLM Guardian scans emails. Remote images load from the sender's
server; AuraGo does not proxy them, so the sender sees your network address and when you opened the message.

**What is stored where.**

- `data/mailer/mailer.db`: metadata, list previews, POP3 copies, drafts, rules, templates, signatures, outbox jobs and sync
  positions.
- `data/mailer/blobs/` holds private attachments. After a confirmed IMAP Sent copy or a confirmed Gmail API send,
  Mailer frees the space used by those local attachments. An uncertain delivery or failed copy keeps the files.
- New `.ago` backups verify the attachment files. Check older archives for missing files before restoring.
- Before a schema upgrade, Mailer saves a backup beside the database (`mailer.db.pre-v<n>-<timestamp>.bak`, owner-readable
  only).
- Passwords, client secrets and OAuth tokens stay in the Vault: `email_<id>_password`, `email_<id>_smtp_password`,
  `email_<id>_oauth_client_secret` and `oauth_gog_client_<id>`. The configuration keeps only hosts, protocols and references.
- Back up the Mailer directory and the Vault together. POP3 mail and unsent drafts are not a cache.

**Who can use Mailer.** The Mailer API requires an administrator session or a token with the `desktop:admin` scope, and
changes need a same-origin request. Mailer has no audit log of its own in this version.

**What the agent can and cannot do.** The agent reaches only accounts that allow agent access, through its own email
tools, which do not read Mailer's database. The writing assistant cannot send, move or read other mail. Rules never
forward or permanently delete. If a server's certificate fails the check, fix the host name or trust the certificate.

## When Something Goes Wrong

| Message | What helps |
|---|---|
| "Could not load mail" | Click **Retry**. If it keeps failing, test the account under **Settings → Accounts**. |
| "Mailer is read-only. Changes are disabled." | Desktop read-only mode or a read-only account blocks the change. The same text appears when **Fetch email in the background** is off, so check that first. |
| "The action could not be completed" | Check the account status under **Settings → Accounts**, then try again. |
| "Background synchronization paused" | Turn on **Fetch email in the background** under **Settings → Accounts**. |
| "Connection test failed" | Check host, port, security mode, username and password. The message shows an error code; use it to find the cause. |
| "Connection test partly passed" | Receiving or sending works, but not both. Test each direction on its own. |
| "The account was created, but its connection could not be completed." | The account is saved. Fix the settings and connect it again under **Available accounts**. |
| "Sign-in is required or has expired. Authorize this account again." | Click **Re-authorize** under **Settings → Accounts**. |
| "Network access is disabled in AuraGo settings." | An administrator enables **OAuth for Mailer only** in the Desktop settings. |
| "Allow pop-ups to open the authorization window." | Allow pop-ups for AuraGo, then click **Continue in the authorization window**. |
| "Not sent" | The **Outbox** names the reason. Click **Send again** or **Edit** there. |
| "Upload failed. Retry or remove this file before sending." | Retry the upload or remove the attachment. A file may be at most 25 MiB. |
| "This draft changed elsewhere. Reload it before saving again." | Choose **Keep my edits** or **Load the other version**. |
| "Delivery status unknown" | Click **Check Sent** before you choose **Write again**. |
| "Local Mailer storage is full. Free up space before syncing." | Free disk space, or remove old attachments and mail. |

---

**See also:** [Chapter 4: Web UI](./04-webui.md) · [Chapter 8: Integrations](./08-integrations.md) ·
[Chapter 14: Security](./14-security.md) · [Chapter 16: Troubleshooting](./16-troubleshooting.md)

---

**Previous Chapter:** [Chapter 27: Bookshelf](./27-bookshelf.md)
**Next Chapter:** [Chapter 29: Infra](./29-infra.md)
