# Embedded Tailscale lifecycle

The embedded node is controlled by `tailscale.tsnet.enabled`, not by
`tailscale.enabled`, which belongs to the separate Tailscale API integration.
Its persistent state directory is `tailscale.tsnet.state_dir`; the default is
`data/tsnet` below the AuraGo data directory.

Disabling embedded Tailscale in configuration cancels login, startup and exposure changes, then asynchronously stops all managed listeners and nodes, including Funnel, Homepage, Manifest, Space Agent and Store proxies. The save returns before shutdown finishes so a request arriving through Tailscale can complete. Use the existing Tailscale operation/status view to inspect completion or failure.

Repeated saves while disabled do not start additional shutdown work. Re-enabling `tailscale.tsnet.enabled` permits the existing explicit Start action after shutdown finishes; it does not automatically reconnect. Late results from cancelled operations cannot republish listeners. Configuration keys, state directories and credentials are preserved.
