# Fritz Deluxe

Open **Fritz Deluxe** from the AuraGo Desktop start menu. **Direct access** shows the latest voicemail, network shortcuts and TV. Choose **Classic** in the header for a compact index. Both layouts include a traffic monitor. The app remembers your choice in this browser. On narrow windows the menu button opens navigation. This is an independent AuraGo application with original artwork.

With an existing connection, you can use the start page while the router responds. An ellipsis marks a pending value. Each card updates independently, and changing the layout keeps requests in progress. Refresh requests fresh readings. The TV player loads when you open Television.

## Find and inspect

- Search from the header or press **Ctrl+K** (**⌘K** on Mac) while the app has focus. Type a section name or a related setting such as WPS, choose a result with the arrow keys and press Enter. Escape closes the search or the narrow navigation menu. Results open the relevant section, where advanced controls may require FRITZ!OS.
- Point at the traffic graph or focus it and use Left and Right to inspect samples. Home selects the oldest reading. End returns to the latest. The time beside the connection status is the last Internet reading received by the app. Connection duration and router uptime measure different things. **Internet** includes address copy buttons, total traffic counters, peaks for the graph window and utilization relative to the reported capacity in each direction.
- In **Home network**, filter online or offline hosts and search by name, interface, IP or MAC address. Expand Mesh or DHCP information when available. The call list and mailboxes also combine search with filters. These filters operate locally in the current section.

## Connect

1. Make the router reachable from the AuraGo server. In FRITZ!OS, enable application access via TR-064 under Home Network → Network → Network Settings. Menu names vary by firmware. Use a FRITZ!Box account with the rights needed for your tasks.
2. As a Desktop administrator, reuse an existing FRITZ!Box login or enter a host, user and password. Use a hostname or IPv4 address without a URL path. The default TR-064 port is 49000 or 49443 with HTTPS. The web port defaults to 80 or 443. Use HTTPS with a trusted router certificate on a protected network. No remote access or port forwarding is required.
3. Review the speech provider displayed during setup. Clear **Save in Vault** for a temporary session. Saving keeps one shared administrator profile, cable tuning data and voicemail processing state in the encrypted Vault. A saved profile continues processing when the window closes. **System → Disconnect** removes the app profile, local transcripts and running streams. It leaves the router, provider account and agent credentials intact.

Agent integration switches and agent read-only flags have no effect on Fritz Deluxe. Using the app never enables them. Normal Desktop administrator access, global Desktop read-only mode and the actual account permissions still apply. The existing read-only dashboard widget keeps its own policy.

With AuraGo login disabled, each browser must authenticate separately to the configured router. This access expires after 30 minutes. Saved credentials and transcripts are unavailable in this mode. With login enabled, an unsaved administrator connection also expires after 30 minutes. Keep the Desktop private, particularly when login is disabled.

## What opens where

Controls are discovered from [TR-064 services and actions](https://fritz.support/resources/TR-064_First_Steps.pdf). Missing services, ISP restrictions and account permissions affect each operation independently. For advanced settings use **Open in FRITZ!OS** and follow the menu labels beside it. This opens the router home page in a new tab. Your browser needs its own network path and may need a separate login or confirmation at the router. No login or session data is attached to the link.

| Area | In Fritz Deluxe, when supported | Continue in FRITZ!OS |
| --- | --- | --- |
| Internet | Link and traffic samples, WAN addresses, list, add or remove individual TCP/UDP port mappings | ISP credentials, filters, parental controls, VPN, DNS, IPv6, MyFRITZ! |
| Telephony | Calls, phonebook lookup, add, rename or delete local contacts by UID, switch existing call diversions, callbacks and mailbox controls | Numbers, extensions, DECT, new diversion rules, blocks, fax, greetings and schedules |
| Home network | Hosts, connection state, Mesh neighbors, DHCP information, names and Wake-on-LAN | IP assignments, Mesh pairing and advanced network configuration |
| Wi-Fi | Read radios, enable or disable identified radios and guest access, change SSID, select advertised channels | Security, passwords, WPS and schedules |
| Smart Home | Available groups, devices, sensor values, switching, target temperature, brightness, templates and scenes | Pairing, automation rules and advanced device settings |
| Storage | SMB and FTP service state and controls, media service status, open Desktop Files | USB, online storage, FRITZ!NAS, user grants, links and media server setup |
| Television | DVB-C settings, scan, channel import, Internet TV, favorites and TeeVee playback | Provider-specific tuning and tuner diagnostics |
| Diagnostics and system | Event log, available DSL readings, uptime, versions, reboot and disconnection | Energy, accounts, notifications, LEDs, language, wizards, backup, restore, reset and updates |

The Wi-Fi view translates the router's security codes for each band and guest network. For example, `11iandWPA3` appears as **WPA2 + WPA3 (transition mode)**. This describes the modes offered by the network. The mode each device uses can vary.

Only use the Files shortcut for storage already mounted and available to AuraGo. Opening Files does not mount a NAS or enable sharing. Changes to Wi-Fi or DVB-C may disconnect the browser. A DVB-C enablement change restarts the router. If a command has an uncertain outcome, refresh and check the router before repeating it.

## Calls and voicemail

Select a number in the address book, call list or a message. The AuraGo SIP phone opens with the number filled in. Place the call there. The second route asks the router to dial using its configured dial-assistance device after confirmation. The choice can be remembered and changed before every call. The app does not set a different telephone device or auto-dial on opening a page.

The first successful listing of **each** mailbox establishes its history. Subsequent new recordings are transcribed automatically using the configured AuraGo speech provider, even if the total message count stays the same. A cloud provider receives the audio and may charge for it. No separate confirmation appears for each message. Local Nano uses the existing local speech setup. A missing provider or exhausted budget pauses work. Processing runs approximately every 45 seconds when allowed.

Playback and WAV download use an authenticated, bounded recording request. Audio is handled in memory. Starting another recording or hiding the playing message with a filter pauses playback. The copy button places only the selected transcript on the system clipboard. Read status and deletion are explicit. A deleted message is removed from the local transcript list after reconciliation. Unavailable mailboxes keep their existing state. An interrupted or inconclusive submission requires a deliberate retry because the provider may have processed it already. Retrying can incur another charge. A new connection starts a new baseline.

## Television

- The arrows below the player step through the filtered channel list and skip unsupported entries. The current station is highlighted in the list. Switching the start layout while watching leaves the player and tuner running.
- For cable, the AuraGo host needs access to a compatible tuner and FFmpeg. Use the channel list from the box or import its M3U file, from the workspace or this device, under DVB-C settings. Only supported DVB-C tuning fields are read. The stream target is the connected router. Refresh the list after a scan.
- Existing FRITZ!Box lists with alphabetically sorted tuning fields are corrected when playback starts. Keep your saved list and favorites. If a station fails to start, check for a free tuner and try an unencrypted channel.
- The AuraGo host needs an IPv4 route to the box, RTSP and returning RTP/UDP traffic on the LAN. The server resolves the configured router name automatically. Container networking can affect reception.
- HD normally copies video. If the browser cannot decode it, the player releases the tuner and tries that station once with video conversion. Both players remember the choice until the desktop page reloads. SD and **Convert video** use CPU encoding with libx264 from the start. Audio is converted to AAC.
- For cable TV, install FFprobe alongside FFmpeg or on the AuraGo host's PATH. At tune-in, AuraGo checks the broadcast labels and prefers regular sound, then German among equivalent tracks. If the check fails, the first audio track plays. On Internet TV, both players use an alternative to an audio description marked as the default in HLS, preferring the same language. A single available track always stays selected.
- Both players wait up to 15 seconds for the first cable playlist. Stopping, changing channels or closing the player cancels a pending start. If no picture arrives, check reception and the network path from the AuraGo host to the router.
- Internet TV uses TeeVee's public catalog. AuraGo fetches external HLS playlists and media through its stream proxy, so the broadcaster sees the server's network location. Availability depends on the broadcaster, region, browser codecs and network. Internet TV also works with a connected non-cable router.
- Open a channel and choose **Continue in TeeVee**. The cable session transfers to the receiver. Favorites are shared within the same browser. Stop playback or close the window to release the stream. Abandoned streams expire after roughly 35–40 seconds without media requests. Short-lived HLS files are removed on normal termination.

## Compatibility and validation

The reference is the 6591 Cable. Discovery also accepts other Cable, DSL, fiber and mobile router profiles. A service description alone does not establish that the account is allowed to perform an operation.

| Evidence | Coverage | Still requires hardware |
| --- | --- | --- |
| Local router and provider fixtures | Nested services, a nonstandard guest radio, disabled agent, stale writes, temporary access, mailbox replacement, provider failure and restart | Real credentials, firmware, ISP permissions and physical confirmations |
| Browser tests | Direct and Classic layouts, narrow windows, wireless security labels, callback choice, guest controls, Internet TV, conversion retry and playback handoff with local media | Calls on both telephones, actual tuner allocation and external stations |
| FFmpeg test | Copy and transcode local transport stream content into HLS when FFmpeg is installed | Live signal, codecs, sustained performance and audio synchronization |

Before claiming support for a particular model and firmware, compare its actual menus and permissions, verify harmless reads first, and test changes with the operator's approval. Never run automated tests against a production router.

Relevant manufacturer references include [telephony](https://fritz.support/resources/TR-064_Contact_SCPD.pdf), [answering machines](https://fritz.support/resources/TR-064_TAM.pdf), [DVB-C](https://fritz.support/resources/TR-064_Media.pdf), [Wi-Fi](https://fritz.support/resources/TR-064_WLAN_Configuration.pdf), [Smart Home REST](https://fritz.support/resources/SmarthomeRestApiFRITZOS85.html), [AHA](https://fritz.support/resources/AHA-HTTP-Interface.pdf) and [interface and naming guidance](https://fritz.com/pages/schnittstellen).
