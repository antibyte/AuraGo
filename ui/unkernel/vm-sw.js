// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// AuraGo: the guest preview is off (AuraGo design §12): a page a guest serves would run on AuraGo's origin, as
// AuraGo itself. This worker only removes a registration that an older build made at scope /unkernel/vm/, and
// answers what it still sees with 404.
"use strict";
self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => { event.waitUntil(self.registration.unregister()); });
self.addEventListener("fetch", (event) => {
	event.respondWith(new Response("The guest preview is switched off in AuraGo.\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } }));
});
