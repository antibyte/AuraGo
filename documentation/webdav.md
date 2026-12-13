# WebDAV Integration

AuraGo can connect to any WebDAV-compatible cloud storage (Nextcloud, ownCloud, Synology, Box, etc.). This allows the agent to manage files in your cloud storage just like local files.

## Configuration

Add or update the `webdav` section in your `config.yaml`:

```yaml
webdav:
  enabled: true
  readonly: false
  auth_type: "basic" # or "bearer"
  url: "https://your-cloud.example.com/remote.php/dav/files/username/"
  username: "your_username"
  show_in_filemanager: false
  # Store the password/app password in the Vault under webdav_password
```

For Bearer-token based servers:

```yaml
webdav:
  enabled: true
  readonly: false
  auth_type: "bearer"
  url: "https://storage.example.com/webdav/"
  # Store the bearer token in the Vault under webdav_token
```

`auth_type` accepts `basic` (the default) and `bearer`. With `readonly: true`
the agent may only list, read and fetch info; write, mkdir, move and delete are
refused. `show_in_filemanager` decides whether the WebDAV source appears in the
Desktop file manager; it is off by default.

> **Note for Nextcloud/ownCloud:** Use the "WebDAV URL" provided in the web interface (Files → Settings).
> **Secret storage:** WebDAV passwords and bearer tokens are stored in AuraGo's
> Vault under `webdav_password` and `webdav_token`, not persisted in plain text
> config output. The Web UI writes them to the `webdav.password` and
> `webdav.token` paths, which are vault-only and never written to `config.yaml`.

## Available Operations

The agent can perform the following operations via the native `webdav` tool:

- **list**: List files and directories in a given path.
- **read**: Download and read the content of a text-based file.
- **write**: Create, overwrite, or truncate a file. Empty content is valid.
- **mkdir**: Create a new directory.
- **delete**: Permanently remove a file or directory.
- **move**: Rename or move a file or directory.
- **info**: Retrieve metadata (size, type, modification date) for a specific item.

## Security

- **App Passwords**: For services like Nextcloud, it is strongly recommended to generate a dedicated "App Password" rather than using your main account password.
- **Base URL**: The `url` should point to the root folder you want the agent to access. AuraGo validates every source and destination path before sending HTTP requests and rejects `.`, `..`, empty path segments, backslashes, and control characters.
- **TLS/SSL**: Always use `https://` to ensure your credentials and file data are encrypted in transit.

## Technical Details

AuraGo implements its own WebDAV client using standard Go `net/http` primitives. It supports:
- **PROPFIND** (Depth 0 and 1) for listing and metadata.
- **MKCOL** for directory creation.
- **PUT** / **GET** for file transfers.
- **DELETE** for removal.
- **MOVE** for renaming/moving.
- **Basic Authentication**.
- **Bearer Token Authentication**.
