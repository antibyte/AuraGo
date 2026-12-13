# WasBas application server

## Application gallery

Open **Examples → Apps & servers** or use **Server and data** in the toolbar. Both views use the same ten editable form projects. The gallery starts the form immediately. The first screen uses samples or the current session’s capability list. No button grants access to a service. Keep the relevant integration and operator permissions disabled until you have reviewed the risks.

| Demo | Try it | When connected |
| --- | --- | --- |
| Host Scope | Compare modes and inspect the user, role and capability list. | It displays the current session snapshot without probing providers. |
| Field Notes | Add two observations and read the log. Write and verify a six-byte tag. | Uses `data/fieldnotes/`. Delete only targets a matching tag created during that run. |
| Smart Inventory | Change the sample quantities and find items with three or more units. | **Open SQLite** switches to project stock. Add units to insert or update a product, filter with the named query, export to `data/items.json` or remove the selected row. Saving the JSON replaces its previous contents. |
| AI Assistant | Cycle through local tips. | **Ask model** can send the prompt to a paid provider. **Speak** can send the displayed answer to AuraGo TTS. Use public test text. |
| Decision Lab | Move the temperature slider through 14 °C to see the local rule change. | **Ask Decisions** sends a two-option question. Review the returned fields alongside the local recommendation. Provider charges may apply. |
| Report Studio | Change the order count and check revenue. | Each enabled format creates one DOCX, XLSX or PDF under `data/`. Existing documents are protected. |
| Online Highscores | Stop the meter near 50. | **Submit score** runs `add_score` and displays the best three scores. Scores are shared on the backend. |
| Live Chat | Send a message locally. | Join only with public text. Map room `lobby` to `chat_message` on a server with WebSockets and server functions enabled. Other participants see your account name and message. |
| Weather Dashboard | Cycle through three local readings. | **Live fetch** uses the named HTTPS service `weather`. It expects a JSON object such as `{"city":"Berlin","temperature":21}` in degrees Celsius. |
| Signal Relay | Use the simulated echo. | **Connect + send** sends text to a named WSS echo service called `echo`. Read another reply or close the connection. |

Save a copy **before** creating data you want to keep. Unsaved runs use temporary storage. Saving the project copies source, manifest and modules, leaving the temporary data behind. A saved project uses its real storage. HTML exports retain the local exercises. For network demos, configure only a trusted named target and keep any required key on the server. Review costs and the destination before sending anything.

Use **Server and data** to inspect service availability, edit the manifest and preview actions. Apply changes and save the project to persist them. Client and server modules compile separately.

The [handbook](wasbas-manual/en/45-host-data.md) covers the language, [models](wasbas-manual/en/46-host-ai.md), [documents](wasbas-manual/en/47-host-reports.md), [actions](wasbas-manual/en/48-host-actions.md), [installation](wasbas-manual/en/49-host-release.md) and [operating risks](wasbas-manual/en/50-host-security.md). The IDE shows availability in the current environment. Check `HostCan` at runtime as well. A disabled or missing provider must never trigger installation or automatic use of a different paid service.

## Packaging and trust

1. Choose the backend export and the target OS and architecture. Review the required operations and selected assets. Treat **everything** in client constants and selected files as public. A file extension check cannot detect personal content.
2. Keep the SHA-256 displayed in the trusted IDE separate from the download. Extract the two files into a fresh, private service directory. On Unix allow execution of the server binary. Use an account with no access to unrelated data.
3. Run the server once. Compare the archive digest using `Get-FileHash app.wbpack -Algorithm SHA256` on Windows, `sha256sum app.wbpack` on Linux or `shasum -a 256 app.wbpack` on macOS. Enter the reviewed digest in the freshly generated [configuration](../internal/wbserver/wasbas.yaml). Create a user with `wasbas-server user add NAME`. Use a unique password. Grant only the actions and operations you need, set `setup_complete`, run `wasbas-server --check-config` and start the server.
4. Sign in at the exact configured origin. Never publish the installation directory through a static server. The built-in HTTP server exposes only the client page and fixed endpoints. Keep both the archive and the newly created state private.

The ZIP contains a prebuilt executable and a compressed `app.wbpack`. The latter contains a checksummed manifest, the public HTML player with embedded modules, assets and license notices, and a private application definition with schema, queries and versioned L1 code. Runtime data and configuration live outside this archive. Review each new archive before changing the digest. A new archive can reuse existing operator grants after approval.

The official release builder binds a version and the six binary digests into AuraGo before signing the release checksum manifest. Release downloads are restricted to the matching repository tag and verified on every cache read. An empty pin set disables downloads. For local development only, place a trusted prebuilt binary in `<data_dir>/wasbas-runtimes/<version>/wasbas-server_<os>_<arch>` with `.exe` on Windows and set `WASBAS_RUNTIME_PINS` on the unpinned AuraGo process to `<version>,<os>_<arch>=<trusted lowercase SHA-256>`. This path is cache-only. The target names are windows, darwin and linux with amd64 or arm64.

## Operator checklist

- Keep the default loopback listener until an independent review of the exported program and deployment. Use TLS directly or a trusted local TLS proxy. The proxy must be the only process able to reach the listener. It must enforce the configured host, replace both forwarding headers, supply one client IP, support WebSocket upgrades and limit concurrent connections, message rates and bytes.
- Verify that direct client operations use the current account's private storage. A server action uses **shared** storage. Validate identity, ownership, length and range inside the action. The shape declaration checks types only. Add a specific name to `allowed_actions` or `public_actions`. Webhook and room mappings independently authorize their events. Require a separate secret per signed webhook. Use `channels.broadcast` only for messages every room participant should see.
- The Highscores example requires `services.server_functions`, a grant for `add_score`, and database create, read, insert and named query permissions. For guests, additionally enable anonymous access and list that action under public actions. This demonstration checks a numeric range. Do not use client-submitted scores as proof of achievement.
- Budget model access per account, action, IP and application. The two providers have independent counters. A failed request still consumes quota. Apply hard provider billing caps and monitor unexpected increases. Secrets must be dedicated environment variables. Never put them into BASIC, input JSON or selected assets.
- Limit CPU, memory, process count, disk and egress at the service or container boundary. Workers receive a bounded image and a pipe to the parent. Interpreter fuel, heap and deadline limits do not provide kernel isolation. Run only one server per state directory. Stop it before copying state. Back up the data, configuration, approved digest and application, protect keys separately and rehearse a restore.
- Review [authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [outbound target restrictions](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html), [WebSocket policy](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) and [resource limits](https://owasp.org/API-Security/editions/2023/en/0xa4-unrestricted-resource-consumption/) for the actual deployment. Retest after a proxy, network or provider change.

## Verification

Run the WasBas suites in [the compiler guide](../internal/wasbas/AGENTS.md). Use `CGO_ENABLED=0` with `go test ./internal/wbapp ./internal/wbserver ./cmd/wasbas-server`. Set `WASBAS_NATIVE_TARGET` to the native Go OS/architecture pair to build and execute the real first-start fixture. The release matrix covers all six native targets. The Chrome test `TestWasBasHostBrowser` uses a local binary fixture, extracts and verifies the downloaded pack, loads it in the server and exercises guest access. A live paid model and a public proxy require separate deployment acceptance.
