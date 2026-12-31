# Fritz Deluxe

## Purpose

Manage a FRITZ!Box, listen to voicemail and watch live TV.

## Ownership

- Files in `ui/js/desktop/apps/`: `fritz-deluxe.js`, `fritz-tv.js`. Styles in `ui/css/`: `desktop-app-fritz-deluxe.css`.
- Related guides: `internal/fritzbox/AGENTS.md`.

## Local Contracts

- On a connected session, paint both start layouts before waiting for router discovery. Fill overview fields independently, preserve focus and ignore stale results after navigation. Layout changes reuse the current data and in-flight requests. Keep summary data separate from editable detail views.
- Both layouts share the same traffic samples. Keep chart inspection keyboard accessible and distinguish unavailable data, offline status and the time of the last reading. Section search and list filters are local. Test visible results in both themes and narrow windows. TV stepping follows the filtered catalog and changing the layout must keep the active player.
- `fritz-deluxe.js` owns the router window. Default to Direct access, keep Classic selectable and retain visible FRITZ!OS menu guidance. Open only the router origin in a separate tab. Escape all device, contact, transcript and station data. Confirm consequential changes and keep both callback paths explicit.
- Display TR-064 wireless security modes as familiar Wi-Fi names on all radios, including guest access. Keep the original value for unknown modes. Distinguish cable reception errors from public stream failures in both players.
- `fritz-tv.js` shares station identities, browser favorites and a short-lived handoff with `teevee.js`. Transfer ownership of the current cable lease on successful playback. Keep the original player usable on failure. Never persist a stream URL or pass LAN streams to the public IPTV proxy. Release decoders, listeners and leases on disposal.

## Work Guidance

## Verification

- Verify `TestDesktopFritzDeluxeBrowser` and `TestDesktopFritzDeluxeShellBrowser` with the TeeVee browser and SIP phone tests. See `documentation/fritz-deluxe.md` for setup and device limitations.

## Child DOX Index

None.
