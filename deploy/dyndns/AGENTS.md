# DynDNS deployment

## Purpose

Provide standalone systemd and nginx inputs for the operator of the delegated DNS service.

## Ownership

`aurago-dyndns.service` starts the Go registrar on the primary. `http.conf` exposes the ACME challenge. `https.conf` owns the two public routes, peer address and rate controls. DNS zones, mail configuration and keys remain outside Git.

## Local Contracts

- Serve only the DynDNS hosts, keep the registrar on a private Unix socket, overwrite client-address headers and suppress access logs. Do not redirect credentials over HTTP.
- Give the registrar only the owner secret, restricted update credential, private storage and loopback access. The secondary uses a different transfer key. Never upload secrets to Cloudflare or ship them with AuraGo.
- Install `40-dyndns-privacy.conf` as a drop-in for the dedicated Postfix and OpenDKIM services. Suppress address-bearing log messages before storage. Do not retain bounced codes in a mailbox. Check a fresh disposable address in the journal and mail logs.

## Work Guidance

Follow `../../documentation/dyndns.md`. Preserve the dynamic zone and its journal when reloading. Keep the parent website and game virtual hosts independent.

## Verification

Validate nginx, both authoritative servers, TLS renewal and mail signing before live use. Test publication and withdrawal with a disposable name and no customer data.

## Child DOX Index

None.
