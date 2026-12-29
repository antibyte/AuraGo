# Desktop Disk Management

Disk Management lists the physical disks and partitions of a native Linux or
Windows AuraGo server. It mounts already formatted data volumes and releases
access paths it created. On Windows, removing an AuraGo access path uses the
volume mount manager. Use the operating system's eject function before removing
a USB device.

The app starts disabled. The [native installer](#automatic-setup) can install
and pair the optional host service for you. In **Configuration → Virtual
Desktop**, use **Check connection** to test it again.
The check reports whether the service is unreachable, needs a key or rejects
the saved key. Enable Desktop administration and use an authenticated session
for remote access.

## What you can do

- Search by disk, volume name, device, filesystem, path or assignment name.
  In a narrow window, use **Drives** to switch between the list and details.
  The usage bar estimates occupied space from volume capacity and available
  space. It appears only when the host reports both values.
- A mounted assignment shows the file access currently granted by the
  service. Confirm the selected path before unmounting or removing a saved
  assignment. Removing an assignment keeps the files on the volume.
- Select a data volume and add a mount point. Use a single folder name under
  the dedicated host mount root. On Windows, you can also select a configured
  free drive letter for a volume that has no letter.
- Turn on **Show in File Manager** to browse the mounted volume. Choose
  **Allow file changes** to enable writes where the filesystem and OS account
  permit them. On Linux this choice also sets the mode of the next native
  mount. Files can be copied to and from the Desktop workspace. Confirmed
  deletes on a volume are permanent.
- To share an existing mount, add its exact access path to `published_paths`
  in the host policy. Select **Share in File Manager** beside that path. The
  operating system continues to own that mount.
- Enable **Mount when AuraGo starts** for a saved assignment whose disk has
  a stable identity. AuraGo attempts each available assignment once in the
  background. Connect an absent drive, refresh and mount it manually.
  Windows saves access paths in its mount manager. AuraGo restores a missing
  access path at startup when this setting is enabled.
- A busy volume requires finishing its file operations first. If a native
  operation times out and the app reports **Check required**, verify the
  access path locally. Remove an uncertain path using the OS if appropriate,
  refresh, then use the saved assignment again.

V1 supports Linux ext4, XFS, FAT, exFAT and NTFS with the corresponding kernel
drivers, and Windows NTFS, exFAT and FAT on basic disks. Linux data paths need
normal access for the AuraGo OS user. Windows folder mount points need an
NTFS directory. System, boot, recovery, swap and complex or ambiguous
volumes are displayed with their effective availability.

## Automatic setup

On a native Linux server with systemd, answer **yes** to the Disk Management
question in `install.sh`, `scripts/install_service_linux.sh` or the next
interactive `./update.sh`. A **no** or Enter saves your choice in
`data/disk-management-declined`. To opt in later, run
`./update.sh --disk-management` from the installation directory. This works
even when the version is current. The first activation restarts a running
`aurago.service` to load its new permissions. Restart a directly launched
AuraGo yourself. `--no-restart` defers disk setup.

If AuraGo reports a missing disk service pin, the installed binary cannot
verify the service. Run `./update.sh --rebuild --disk-management` during a
maintenance window. This rebuilds or reinstalls AuraGo even when the checkout
is current. A source build takes AuraGo offline while it compiles.

For the standalone native installer, run the signed AuraGo binary with
`--setup`. On Windows use an administrator terminal under the account that
runs AuraGo. To add the service later, run
`./aurago_windows_amd64.exe --disk-management --config ./config.yaml`
from the installation directory, substituting the name of your binary.
Restart AuraGo after adding the service. Run the same command with the
new binary to update the service on Windows. Automatic setup is unavailable
in containers and on macOS.

The installer checks the service binary against the SHA-256 digest embedded
in AuraGo. Native releases use the adjacent matching asset or retrieve it
from the exact release. Linux source installs build it locally. Installation
requires administrator rights, an enabled Virtual Desktop and access to
the existing Vault. Setup protects the installation, data and workspace
paths and creates the mount directory described below. It creates a private
pairing key in the Vault if one is missing. Only its digest goes into the
host policy. An authenticated inventory check must succeed before setup
enables `virtual_desktop.disk_management_enabled`. No drive is shared or
made writable by setup.

Unattended Linux updates (`--yes`) can maintain an existing installer-managed
service when non-interactive administrator access is available. They never
opt in on your behalf. Updates keep the pairing key, host policy, mount
assignments and Desktop toggle. A failed service upgrade restores the
previous executable. If first-time pairing fails, a newly saved key stays in
the Vault for the next attempt. A separately installed service stays under operator
control. If setup reports a conflict, inspect the existing files or service
before retrying. Keep the existing Vault and policy together.

## Host setup

Use the following manual procedure for a custom service. In
**Configuration → Virtual Desktop**, turn on **Disk Management** and save.
Enter the **Host service pairing key** and choose **Save key to Vault**.
AuraGo clears the field and tests the connection.

Download `aurago-disk-service_linux_amd64`,
`aurago-disk-service_linux_arm64`, `aurago-disk-service_windows_amd64.exe`
or `aurago-disk-service_windows_arm64.exe` from the same signed release as
AuraGo. Verify the signed manifest and the exact binary hash with the
[manual release verification procedure](release-signatures.md). Installation
requires an OS administrator. Keep the executable, configuration and saved
assignments under OS administrator ownership.

Generate a random 32-byte value and encode it as 64 hex characters. The
**Save key to Vault** action stores that value under
`desktop_disk_service_token`. Put the SHA-256 of that exact 64-character
string, with no newline, in the host service configuration. Keep the token
out of configuration exports, shell history and agent inputs.

### Linux (systemd)

Use the UID of the account running AuraGo, obtainable with `id -u <account>`.
Place the verified executable at `/usr/local/libexec/aurago-disk-service`.
Create `/etc/aurago-disk-service` and `/var/lib/aurago-disk-service` as
root-owned mode 0700 directories, and `/mnt/aurago` as a root-owned 0755
directory. Save `/etc/aurago-disk-service/config.json` as root with mode
0600. Replace the sample paths and UID with your installation's values.

```json
{
  "client_identity": "1000",
  "token_sha256": "<64 hex characters>",
  "mount_root": "/mnt/aurago",
  "published_paths": [],
  "protected_paths": ["/opt/aurago", "/var/lib/aurago", "/etc/aurago"]
}
```

Include AuraGo's actual install, configuration, data, Vault and workspace
locations in `protected_paths`. For a service installed under a user's home,
include the actual install path under that home.

Save the following unit at `/etc/systemd/system/aurago-disk-service.service`.

```ini
[Unit]
Description=AuraGo Desktop disk service
Before=aurago.service

[Service]
ExecStart=/usr/local/libexec/aurago-disk-service --config /etc/aurago-disk-service/config.json --state /var/lib/aurago-disk-service/mounts.json
RuntimeDirectory=aurago-disk-service
RuntimeDirectoryMode=0755
NoNewPrivileges=true
UMask=0077
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Run `sudo systemctl daemon-reload` and
`sudo systemctl enable --now aurago-disk-service.service`. This unit performs
mounts in the host namespace. If the **AuraGo** unit uses `ProtectSystem=strict`
and needs write access, give it a drop-in with
`ReadWritePaths=/mnt/aurago` under `[Service]`. Add any additional explicitly
published writable paths to that same setting.

### Windows

Find the SID of the account running AuraGo with
`[Security.Principal.WindowsIdentity]::GetCurrent().User.Value` in that
account's PowerShell. From an administrative terminal create
`C:\ProgramData\AuraGoDiskService` and `C:\AuraGoMounts`. Remove inherited
ACLs on these new directories. Grant SYSTEM and Administrators full access
on both, and grant the AuraGo SID read and execute access on
`C:\AuraGoMounts`. Set Administrators as the owner of the mount root
(`icacls C:\AuraGoMounts /setowner '*S-1-5-32-544'`). The mount root must
be on NTFS. Put the verified binary
and `config.json` in the service directory. Use the real SID and protected
paths for this AuraGo installation.

```json
{
  "client_identity": "S-1-5-21-…",
  "token_sha256": "<64 hex characters>",
  "mount_root": "C:\\AuraGoMounts",
  "drive_letters": "XYZ",
  "published_paths": [],
  "protected_paths": ["C:\\AuraGo", "C:\\ProgramData\\AuraGo"]
}
```

Run the following commands in the administrative terminal.

```powershell
New-Service -Name AuraGoDiskService -DisplayName 'AuraGo Desktop Disk Service' -StartupType Automatic -BinaryPathName '"C:\ProgramData\AuraGoDiskService\aurago-disk-service.exe" --config "C:\ProgramData\AuraGoDiskService\config.json" --state "C:\ProgramData\AuraGoDiskService\mounts.json"'
Start-Service -Name AuraGoDiskService
```

The service uses a local named pipe with the configured account SID and
validates pairing independently of Desktop sign-in. AuraGo checks the pipe
server's registered service PID before sending its credential.

## Verification

Run `go test ./internal/diskmanagement`,
`go test ./internal/setup ./cmd/aurago-disk-service ./internal/audit -run TestDiskSetup`, the focused Desktop disk and
storage tests in `internal/server`, and `TestDesktopDiskManagementBrowser`
with `AURAGO_RUN_BROWSER_SMOKE=1`. The tests use fake disks or bounded file
fixtures. Native mount acceptance uses disposable secondary media on Linux
and Windows before enabling the feature on production drives.
