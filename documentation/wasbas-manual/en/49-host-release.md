---
id: host-release
title: Deployment
summary: Choose an offline player or a two-file backend and verify the server's first start.
---

For offline use, choose Standalone HTML or Desktop or Android app. Both formats include selected assets and use browser storage. The latter opens in the system WebView. Host jobs without a provider fail cleanly. The separate browser network permission remains in force.

For an application with a backend select Windows, Linux or macOS and AMD64 or ARM64. AuraGo verifies the release binary against the digest built into the signed release. A missing verified binary stops export. Review every selected asset. Anything embedded in client code or assets can be read by a user, including string constants.

A backend application that uses AI models can carry them in its package. When you choose **Include in the app**, the export packs each model as `models/<name>.cact` in the package, and the server of the app serves it at `/wb/models/<name>` to a session of the app only, so the app asks no question. A package may hold at most three models, and the server of the app refuses to load a package that is larger than 232 MiB. When you choose **Download from huggingface.co on first start**, the package holds no model, and the page of the app downloads the model from huggingface.co after the player agrees. Chapter [[ai-models]] describes both modes.

## First start

1. Extract the executable and `app.wbpack` into their own private directory. Keep both out of any web root. On Unix make the server executable if needed.
2. Run the server as an unprivileged user. The first run writes `wasbas.yaml` and exits without listening.
3. Compare the SHA-256 of the archive with the digest shown by the exporting IDE through a trusted channel. Review the project before entering that digest in `package_sha256`.
4. Read the warnings. Leave unused capabilities disabled. Set `setup_complete` to true. Use `wasbas-server user add alice` with a unique password. Use `user password alice` to change it or `user remove alice` to revoke access.
5. Run `wasbas-server --check-config`. Start the server and open the exact configured origin. The local default is `http://127.0.0.1:8080`.

Treat an upgrade as a new authorization decision. Stop the old process, back up the state, review the new code and compare the new digest before changing the pin. The server never replaces your configuration.
