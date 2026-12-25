# virtual_desktop_files

Manage files in AuraGo's virtual desktop workspace.

Use this for normal workspace file reads, writes, patches, searches, deletes, and exports. Route Writer documents to `office_document` and spreadsheets to `office_workbook`.

Workspace paths are relative; never supply a host path. Desktop readonly blocks
mutations and agent runs. Existing Notes and their protected Trash/Notes copies
remain unavailable to native agent mutation. File-manager trash/restore preserves
Notes subfolders. HTTP/SDK clients must retain each read ETag, use If-Match when
saving, and use If-None-Match: * for a new destination. On a conflict, ask the user
to replace the observed version, keep a distinct copy, or cancel; never silently
overwrite. These HTTP preconditions do not add arguments to this native tool.

Nothing in a `.git` folder can be written, moved, copied or deleted with this tool, and a
folder that contains one cannot be moved, copied or deleted. Run the `git` command for it in
the terminal, for which the user is asked.

During a chat turn of Code Studio, files that can hold credentials (`.env`, private
keys, logins of tools) are not shown, searched or exported, and an existing one is not
overwritten or patched. The answer names the variables of a `KEY=value` file without
their values. Creating a new one works. `delete` refuses such a file and a folder with one
in it, because the local history has no copy; folders such as `node_modules` can go. Only
the user can delete the others. Ask the user to paste the part you need, or show
the lines to edit; do not print such a file with a shell command.

During such a turn `filesystem`, `file_editor`, `file_search`, `archive` and other file
tools refuse paths in the desktop. Use this tool with the path that the refusal names.

Code Studio SSH workspaces (a Code Studio `workspace_id` other than `local`) are remote folders, not this workspace: use `code_studio_workspace` for them.
