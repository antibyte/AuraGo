# SystemGuard

Open **SystemGuard** from the AuraGo Desktop start menu. The overview shows the scope of the scan, Guardian protection and findings from the last completed scan.

## Guardian events

Filter the event history by source and decision, and return to the full history with **Reset filters**. An event identifies the time, the channel or tool, the type of activity and the reason it was withheld; blocked and quarantined events carry distinct colours. An incomplete or unavailable check has its own reason. History starts when SystemGuard is installed. LLM Guardian counters cover the current server run.

Guardian records contain fixed reason codes and recognized operation names. The original content remains with its existing security boundary.

## System scan

Select **Start system scan** to check local TCP and UDP bindings, firewall status, AuraGo file permissions, locally known updates and the AuraGo configuration (`aurago_config`). Run the scan again after adjusting a setting to compare current findings. The last completed report stays available until the server restarts, including after a cancelled scan. Narrow the findings by severity (**Critical**, **Warning**, **Information**) and the port lists by address, port or service with the filters above them; the overview always shows the finding count per severity and the checks that passed. Every finding carries a report-local ID (`f1`, `f2`, ...).

| Runtime | Evidence available to the scan |
| --- | --- |
| Windows | Local sockets, active Windows Firewall profiles, file access rules and pending updates from the local Windows Update cache |
| Linux | Local network namespace sockets, readable nftables input policies, file modes and pending updates from an existing APT index |
| macOS | Visible local sockets, application firewall state and POSIX file modes |
| Docker | Container-local checks and the published ports reported by AuraGo's already configured local Docker connection |

Use the per-check status to see which sources were available. Linux firewall evidence depends on permissions. On macOS, a nonprivileged scan may see only some processes. Versions and cached updates reflect the available local evidence. Local bindings and Docker mappings describe socket scope. Internet reachability and vulnerability coverage beyond the reported checks remain unverified.

The configured agent prioritizes findings automatically within the existing model budget. The review receives only report-local IDs, rule codes and severity, for at most 60 findings. It selects at most three findings for priority and the recommendations linked to them. If the review is unavailable, the technical findings remain usable.

Administrator access is required. With Web UI authentication disabled, browser access works on a loopback-only installation. Desktop read-only mode allows reviewing existing results and stopping an active scan.
