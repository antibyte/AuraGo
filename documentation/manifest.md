# Manifest.build Integration

AuraGo can use Manifest.build as an OpenAI-compatible LLM gateway. The integration supports two modes:

- **Managed:** AuraGo starts a Manifest container plus a private PostgreSQL container through Docker.
- **External:** AuraGo connects to an existing hosted or self-hosted Manifest endpoint.

## Managed Mode

Managed mode uses:

- Manifest image: `manifestdotbuild/manifest:5`
- PostgreSQL image: `postgres:15-alpine`
- Manifest port: `2099`
- Postgres volume: `aurago_manifest_pgdata`
- Internal Docker network: `aurago_manifest`

Only the Manifest dashboard/API port is published. PostgreSQL is kept on the private Docker network and is not published to the host.

For managed sidecars, AuraGo publishes the Manifest host port on the configured
bind host. The default `manifest.host` is `127.0.0.1`, so the dashboard/API port
stays on loopback; AuraGo never widens a loopback bind host to all host
interfaces. An empty host or `localhost` is published as `127.0.0.1`, every other
host is published unchanged. Set `manifest.host` explicitly (for example
`0.0.0.0`) if the dashboard must be reachable from another machine. Existing
managed containers whose published binding or Docker network no longer match the
configuration are recreated automatically; the PostgreSQL data volume is
retained.

Required runtime secrets are stored only in the AuraGo vault:

- Manifest API key, usually starting with `mnfst_`
- PostgreSQL password
- Better Auth secret

These three values are vault-only. The shipped template lists them as
commented-out vault fields, and a configuration that still carries them in
plaintext is migrated into the vault. The vault entries are
`manifest.api_key`, `manifest.postgres_password` and
`manifest.better_auth_secret`. Do not place these values in `config.yaml`.

## First Admin And API Key

Manifest requires the first admin account to be created in its own UI.

1. Enable Manifest in AuraGo config.
2. Save a PostgreSQL password and Better Auth secret in the vault.
3. Start the managed sidecars.
4. Open the Manifest dashboard URL from the status panel.
5. Create the first admin account.
6. Create or copy an API key from Manifest.
7. Save the `mnfst_...` API key in AuraGo's vault.
8. Add or select a provider with `type: manifest`.

AuraGo does not automate first-admin creation because that would depend on Manifest internals rather than the documented self-hosting contract.

## Provider Example

```yaml
providers:
  - id: manifest
    type: manifest
    name: "Manifest Gateway"
    model: "manifest/auto"

llm:
  provider: manifest
```

The API key belongs in the vault, not in YAML.
Manifest providers without their own provider API key automatically use the
vault-backed `manifest.api_key` value, so a single Manifest key can be managed
from the Manifest config section.

## Routing Hints

AuraGo can optionally send safe routing headers to Manifest-provider requests:

```yaml
manifest:
  routing:
    enabled: true
    specificity_mode: fixed
    specificity: coding
    headers:
      x-aurago-task: coding
```

Use `specificity_mode: off` for the default no-header behavior. `fixed` sends `x-manifest-specificity` for a valid Manifest category, while `auto` only sends a header when AuraGo sees an unambiguous tool-prefix category. Custom headers can be used with Manifest header tiers; configure the matching tier rules in Manifest itself.

Both routing headers are off by default. The shipped configuration sets
`manifest.routing.enabled: false` and `specificity_mode: off`, so a request
carries neither `x-manifest-specificity` nor `x-aurago-task` until routing is
enabled. `x-manifest-specificity` is reserved for AuraGo's own specificity
handling and is ignored when it is set as a custom header.

## External Mode

Use external mode when Manifest is already running somewhere else.

Set `manifest.external_base_url` to the OpenAI-compatible `/v1` URL, for example:

```yaml
manifest:
  enabled: true
  mode: external
  external_base_url: "https://manifest.example.com/v1"
```

## Tailscale Exposure

If tsnet is enabled, AuraGo can expose the managed Manifest dashboard/API through the embedded Tailscale node. This is optional and should be enabled only for trusted tailnets.

Do not expose Manifest publicly without authentication and HTTPS.

## Backup

Managed Manifest data lives in the PostgreSQL Docker volume. A simple backup can be created with:

```bash
docker exec aurago_manifest_postgres pg_dump -U manifest manifest > manifest-backup.sql
```

Restore and upgrade workflows should be tested before changing the major Manifest image tag.

## Upgrades

The default image is pinned to `manifestdotbuild/manifest:5`. Keep the major version pinned unless you intentionally want to test a major upgrade. Before upgrading:

- Back up the Postgres volume.
- Read Manifest release notes.
- Restart the managed sidecars after changing the image.

## Troubleshooting

Use `/api/manifest/status` or the Config UI status panel.

Common statuses:

- `disabled`: integration is off.
- `setup_required`: vault secrets or API key setup are missing.
- `stopped`: containers are not running.
- `starting`: Docker reports the container is starting or health is not confirmed yet.
- `running`: Manifest is reachable.
- `unknown`: the state cannot be determined — external mode, or Docker returned no usable answer.
- `error`: the status check itself failed; the message field carries the reason.
