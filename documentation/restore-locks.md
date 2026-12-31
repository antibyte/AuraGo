# Restore startup and directory locks

System backups use fixed logical names for SQLite files outside the standard
archive layout. Import looks up these files in the active local configuration,
retains the corresponding locations in the staged config and records the
approved targets. If a target changes between staging and restart, create a new
restore from the backup so AuraGo can validate and lock the new destination.

AuraGo acquires its installation lock (`aurago.lock` in the installation
directory) and then `aurago-data.lock` in each configured SQLite directory
before applying a pending system restore. It also locks the restore state
directory, the base folders of the mapped restore destinations (database
destinations get their own folder) and any destinations retained in a
sealed rollback journal. Canonical directory aliases share one lock: every
directory is resolved through its symlinks before the lock file is created, and
directories that point to the same file are deduplicated, so one lock covers
them all. This prevents separate installations from restoring over the same
open database.

The order is fixed: the installation lock is taken before the pending restore
is prepared, and the restore state directory is locked before the restore is
applied.

Configuration and restore destinations are resolved without writing files. If a
required lock is occupied, startup stops before changing the pending restore or
database/WAL/SHM contents. Stop the other installation and restart; the pending
restore remains available. Do not delete a lock file while its process is running.

After restoring `config.yaml`, AuraGo locks any additional configured database
directories before opening databases. If that fails, startup stops with the
restored configuration already in place; rollback copies remain available. All
locks acquired so far stay held until process exit. The
`--restore-flows-purge-backup` command uses the same directory-lock implementation.

Desktop files of a backup are restored in the same start. AuraGo first extracts them next to the live files
(in `.aurago-restore/<id>/` of each folder) and checks the free space, then replaces the databases, and only then
swaps the files by renaming. Replaced files stay in `.aurago-restore/<id>/old` until the next successful restore.
A crash is completed or rolled back at the next start. These user folders get no lock file; the CYD Creator and
Game Maker data folders are locked. If the desktop folders differ from those the restore started with, AuraGo
puts the previous files back, reloads the previous configuration and applies the restore once more. If that fails
too, the restore stays pending.

Normal restore validation and rollback continue to apply. A malformed restored
configuration rolls back without creating a diagnostic `.corrupted.*` copy during
preflight. Ordinary configuration loading retains its existing diagnostic behavior.
