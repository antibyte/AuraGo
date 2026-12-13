---
id: host-data
title: Project files and databases
summary: Store text, binary data and SQLite rows in a private project area.
---

An ordinary HTML export has browser storage. The existing BASIC file commands and [[SaveData]] continue to use that storage. Use [[HostMode]] to see where the program runs. The new project services operate in AuraGo or on a WasBas server. A preview with no saved project gets temporary storage for that run. Save the project first for persistent data.

## Waiting for a result

Check [[HostCan]] first. A job returns an integer immediately. Yield with [[Sleep]] while it is pending and close the handle once you have read the result. Calling [[HostClose]] on an unfinished operation requests cancellation. A write might already have succeeded. Check before repeating it.

```basic
Dim job As Integer
If HostCan("files.read") Then
    job = FileList("data")
    Do While HostState(job) = "pending"
        Sleep 20
    Loop
    If HostState(job) = "done" Then
        Print HostResult(job)
    Else
        Print HostError(job)
    End If
    HostClose job
End If
```

A handle of zero indicates the job limit. Close finished jobs to free slots. A disabled operation reports `unavailable`. Never parse error text as successful data.

## Paths

Names are relative to `data/`. Paths under `assets/` are read only. Use forward slashes. You cannot browse source, metadata, absolute paths or SQLite files. Avoid dot files and reserved device names. Use [[FileReadBytes]] and [[FileWriteBytes]] for Base64. A text write replaces a file atomically. Keep independent backups, particularly before granting delete access.

## Tables and queries

Open the server panel and edit the backend definition. For example, set its tables and queries like this.

```text
{
  "tables": {"shop":{"customers":{"id":"INTEGER PRIMARY KEY","age":"INTEGER","name":"TEXT"}}},
  "queries": {"adults":"SELECT name FROM customers WHERE age >= :minAge ORDER BY name"}
}
```

Wait for [[DbOpen]] with the name `shop` before inserting a row. Creation permission provisions missing tables. The column types are TEXT, REAL and INTEGER. An INTEGER or TEXT column can be a primary key. Use [[DbInsert]] with a row such as `{"id":1,"name":"Max","age":42}`. Read a JSON array with [[DbSelect]]. Combine equality filters in one JSON object. Empty filters are forbidden for updates and deletes.

Pass `shop`, `adults` and `{"minAge":18}` to [[DbQuery]]. A named query can select columns, aggregate values and compare bound parameters. It cannot attach files, execute arbitrary expressions or change database settings. Query time, output and total storage are bounded. Each successful mutation publishes a complete SQLite snapshot. Use a single running server per data directory.
