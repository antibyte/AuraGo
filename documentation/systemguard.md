# SystemGuard

Open **SystemGuard** from the AuraGo Desktop start menu. The overview shows the scope of the scan, Guardian protection and findings from the last completed scan.

## Guardian events

Filter the event history by source and decision, and return to the full history with **Reset filters**. An event identifies the time, the channel or tool, the type of activity and the reason it was withheld; blocked and quarantined events carry distinct colours. An incomplete or unavailable check has its own reason. History starts when SystemGuard is installed. LLM Guardian counters cover the current server run.

Guardian records contain fixed reason codes and recognized operation names. The original content remains with its existing security boundary.

## System scan

Select **Start system scan** for a full report. It stays available until the server restarts, including after a cancelled scan. Filter by severity or search the port lists. The overview counts only fully checked sources without findings as passed. Each finding gets a report-local ID (`f1`, `f2`, ...).

- Check local TCP and UDP bindings, firewall status, cached updates and AuraGo configuration. Password-only fallback considers both TOTP and WebAuthn. Active Invasion nests using Docker over plaintext HTTP trigger a warning from stored metadata without contacting the nest.
- Check access to the config, Vault, `.env`, `tokens.json`, local TLS key and write access to the data directory. POSIX modes and broad Windows access rules are indicators. Confirm the effective permissions before changing them.
- Review enabled, unexpired tokens with no expiry, administrative or unrestricted remote access, or at least 90 days of inactivity. For unused tokens the age starts at creation. Use the token manager to inspect individual grants. Only counts appear in SystemGuard.
- Check the local certificate for validity, expiry within 30 days and changes. The configured certificate, self-signed fallback or local ACME cache may differ from the certificate served by an external proxy.
- Review Guardian availability, recent errors, lost events and the allow-on-error policy. Three failed administrator verifications within ten minutes, a lockout and a subsequent successful login are distinct observations. Recent counters reset on server restart. Verify unexpected activity before acting.

| Runtime | Evidence available to the scan |
| --- | --- |
| Windows | Local sockets, active Windows Firewall profiles, file access rules and pending updates from the local Windows Update cache |
| Linux | Local network namespace sockets, readable nftables input policies, file modes and pending updates from an existing APT index |
| macOS | Visible local sockets, application firewall state and POSIX file modes |
| Docker | Container-local checks and the published ports reported by AuraGo's already configured local Docker connection |

Use the per-check status to see which sources were available. Linux firewall evidence depends on permissions. On macOS, a nonprivileged scan may see only some processes. Versions and cached updates reflect the available local evidence. Local bindings and Docker mappings describe socket scope. Internet reachability and vulnerability coverage beyond the reported checks remain unverified.

The configured agent prioritizes findings automatically within the existing model budget. The review receives only report-local IDs, rule codes and severity, for at most 60 findings. It selects at most three findings for priority and the recommendations linked to them. If the review is unavailable, the technical findings remain usable.

Administrator access is required. With Web UI authentication disabled, browser access works on a loopback-only installation. Desktop read-only mode allows reviewing existing results and stopping an active scan.

## Monitoring

Choose **Monitoring → Enable monitoring** to establish a local comparison point. Monitoring is off by default. It runs on the server even after closing the window. Read-only mode or a disabled Desktop suspends it. **Stop monitoring** keeps existing observations and stops scheduled work. A manual scan remains independent.

| Trigger | Work |
| --- | --- |
| First activation or full scan due | Full report and budgeted agent review. Automatic full scans wait 24 hours after the last automatic attempt or completed full scan, whichever is later. This includes interruptions and restarts. |
| Restart | Refresh local evidence. Use the existing comparison data. |
| Configuration publication or login alert | Recheck settings, Guardian, admin activity and token metadata. |
| Every 5 minutes | Refresh those same local checks. |
| Every 30 minutes | Also inspect ports, Docker mappings and firewall. |

Short checks run locally without model calls. All runs share a single slot. Only full scans replace the full report. SystemGuard never applies changes automatically.

The monitor compares complete observations for each source. A new listening port or broader binding, changed Docker mapping, newly granted capability or removed protection can appear immediately in **Open**. A partial observation cannot prove a previous risk has disappeared. Process IDs can change without raising an alert. The Desktop notification center receives a count of new warnings and critical findings. Open the admin app to review evidence.

Accept an individual risk for seven days or indefinitely, or reopen it. The next complete observation after expiry can alert again. A higher severity or recurrence after resolution requires a fresh decision. The local `systemguard.json` in the active data directory stores settings, comparison keys, active alerts, timestamps and the 64 most recent resolutions. It excludes login identities, token values, raw socket lists, Guardian payloads and model responses. If storage is unavailable, restore access before relying on monitoring.
