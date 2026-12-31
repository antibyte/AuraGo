# AuraGo DynDNS

## Set up a name

Open **AuraGo DynDNS** in the Desktop Start menu under Communications. Use an authenticated admin session. An installation with authentication off only accepts a local browser on a loopback-only server.

1. For `home-office.dyn.aurago.org`, enter `home-office` and select **Check availability**. Use 3–32 ASCII letters, digits or single internal hyphens, starting with a letter. Names are case-insensitive. Infrastructure names are reserved. To sign in without choosing a new name, select **Manage existing names**.
2. Request an eight-digit code by email. Enter it in the same browser session within ten minutes. Five incorrect attempts invalidate it. Sign in again after 30 minutes to make further changes.
3. Confirm the prefilled name with **Reserve**. Checking a name does not hold it. If someone else claimed it in the meantime, choose another name while signed in. You can reserve up to three names per verified email address.
4. Pick this AuraGo installation or your router. Select IPv4, IPv6 or both, then activate. A reservation alone publishes no IP address.
5. Refresh the list to see the addresses, publication state and renewal deadline. Updates extend the reservation to four calendar months from the latest update, with unchanged-address renewals coalesced within an hour. Use a periodic update even when the IP rarely changes.

**Email privacy.** The DynDNS account stores only a keyed hash of the normalized email address (HMAC-SHA-256). The service uses the address in memory to send the code and to recognize the same mailbox on a later sign-in. Mail delivery requires the address while the message is queued. The recipient’s mail provider processes the message independently.

An active name publishes the connection's public address in DNS. The updater does not open ports, bypass carrier NAT or grant remote access. The address must be reachable by the clients you intend to use. Check your firewall and service authentication separately. DNS records have a 60-second TTL.

## Pick the updater

**This AuraGo** saves a dedicated per-name key in the local encrypted Vault. The server checks at startup, after activation and every five minutes. It keeps working when the app is closed or signed out. A disabled or read-only Desktop pauses updates. The public IP is that of the AuraGo server's outbound connection, which can differ from the browser's IP or the address on your router.

**Router** shows a password once. In [FRITZ!Box DynDNS settings](https://fritz.com/en/apps/knowledge-base/fritz-box-7590-ax/30_Setting-up-dynamic-DNS-in-the-FRITZ-Box), choose a custom provider when offered. Use the complete name as both domain and username. Enter the generated password in the password field. Use the address-specific URL with the literal `<domain>` placeholder.

| Family | Update URL |
| --- | --- |
| IPv4 | `https://v4.dyn.aurago.org/nic/update?hostname=<domain>` |
| IPv6 | `https://v6.dyn.aurago.org/nic/update?hostname=<domain>` |

For both families the app puts [two URLs separated by one space](https://fritz.support/resources/TR-064_Remote_Access_SCPD.pdf#page=6) in the copy field. Clients must support [HTTPS and HTTP Basic authentication](https://desec.readthedocs.io/en/latest/dyndns/configure.html). Keep the password out of the URL. If the router cannot issue both requests, select one family or use the AuraGo updater. The IPv6 address is the updater's own public address. To publish an individual machine's IPv6 address, update from that machine.

## Change or remove a name

- Activating again replaces the previous key and withdraws its addresses. Use this to replace a lost router password or switch devices. A lost response after a rotation may require activation again.
- **Stop updates** invalidates the key and removes the DNS records while keeping the reservation until it expires.
- **Disconnect locally** removes this installation's saved key. Sign in to withdraw published addresses and invalidate the remote credential.
- **Release name** requires typing the label. Withdrawal also runs on expiry. Reuse waits for DNS acknowledgement and at least one TTL. During DNS trouble, pending changes retry automatically.
- If the code expires, request another. Avoid repeated requests. The limits are one per minute and four per hour per address, eight per hour per network and 120 per day for the service.
- You can check up to 12 names per minute from the same IPv4 address or IPv6 /64. These checks do not count toward the email limits.

## Operating the hosted service

The standalone registrar runs on the primary only. Home installations require no DNS or mail server. See [deployment files](../deploy/dyndns/) and [the service contract](../cmd/aurago-dyndns/AGENTS.md).

1. Delegate only `dyn.aurago.org` to `dyn-ns1.aurago.org` and `dyn-ns2.aurago.org` with DNS-only address records in the parent. Keep the parent website independent. The primary and secondary serve authoritative TCP and UDP port 53 with recursion disabled. Use independent TSIG keys for transfers and updates. Restrict [BIND updates](https://bind9.readthedocs.io/en/stable/reference.html) to host A/AAAA records and deny service records including the apex, `mail`, `v4` and `v6`. Keep the apex dual-stack, `v4` IPv4-only and `v6` IPv6-only. Review the infrastructure exclusions in `http.go` whenever public server addresses change.
2. Run a loopback-only SMTP submission service at `127.0.0.1:25`. The sender is `code@dyn.aurago.org`. Sign with DKIM, publish SPF and DMARC, require TLS for outbound mail and match the sending IP's PTR and the A record for `mail.dyn.aurago.org`. See the [sender guidelines](https://support.google.com/mail/answer/81126).
3. Limit queue retries to less than the ten-minute code lifetime. Install `40-dyndns-privacy.conf` under the dedicated `postfix.service.d` and `opendkim.service.d` drop-in directories, then reload systemd and restart both units. The [systemd filter](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#LogFilterPatterns=) excludes messages containing email addresses before journal storage and forwarding. Keep nginx access logging off. Route delivery reports for the code sender to Postfix's discard transport. Never log request bodies, tokens or passwords.
4. Cross-build with `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -o bin/aurago-dyndns ./cmd/aurago-dyndns`. Install the executable and service unit at the paths in the unit. Provide a dedicated `aurago-dyndns` system user and nginx access to the Unix socket via `www-data`. Generate exactly 32 random bytes once for `/etc/aurago-dyndns/owner`, readable only by root. The separate update key is `/etc/bind/dyn-update.key`. Keep credentials outside the checkout.
5. Install the HTTP challenge location, obtain a certificate for all three web hosts, then enable HTTPS. Only nginx may attest the peer via `X-Real-IP`. Serve the JSON API at `https://dyn.aurago.org/api`. The root path intentionally returns 404. `/nic/update` uses the observed address exclusively. A supplied `myip` must agree with it. Successful responses begin with `good` or `nochg`. A missing credential returns 401 and `badauth`.
6. Back up the owner credential and a consistent copy of `/var/lib/aurago-dyndns/hosts.db` together with restricted access. Use SQLite online backup or stop the service and preserve the WAL. Keep a recoverable copy of the authoritative dynamic zone and its journal and the separate TSIG and signing keys. Restoring a database with a different owner credential fails closed. Do not overwrite an active dynamic zone file.

Validate both nameservers directly and via a recursive resolver, including withdrawal. Test a disposable mailbox on the sender before external delivery. Check the journal, mail logs and SQLite files for that unique address without printing it. Run `nginx -t` and a certificate renewal dry run. Verify published and signed mail separately from mailbox delivery.
