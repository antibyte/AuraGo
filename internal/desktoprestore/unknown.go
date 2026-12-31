package desktoprestore

import (
	"database/sql"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"

	_ "modernc.org/sqlite"

	"aurago/internal/desktopbackup"
)

// UnknownProjects lists the slugs of live project folders that the restored
// databases do not know. The databases are the staged copies: they are read without creating
// WAL files. An empty path skips that kind.
func UnknownProjects(r desktopbackup.Roots, cydDB, gameDB string) ([]string, error) {
	var unknown []string
	for _, kind := range []struct{ db, root, folder, prefix, query string }{
		{cydDB, r.Workspace, "CYD", "", "SELECT slug FROM cc_projects"},
		{gameDB, r.Games, "Games", "Games/", "SELECT project_key FROM gm_projects"},
	} {
		if kind.db == "" || kind.root == "" {
			continue
		}
		known, err := projectNames(kind.db, kind.query)
		if err != nil {
			return unknown, fmt.Errorf("read restored projects of %s: %w", kind.folder, err)
		}
		entries, err := os.ReadDir(filepath.Join(kind.root, kind.folder))
		if err != nil {
			continue
		}
		for _, e := range entries {
			// Backups and staging folders of the apps carry a dot.
			if e.Type()&fs.ModeDir == 0 || strings.Contains(e.Name(), ".") {
				continue
			}
			if !slices.ContainsFunc(known, func(k string) bool { return strings.EqualFold(k, kind.prefix+e.Name()) }) {
				unknown = append(unknown, e.Name())
			}
		}
	}
	return unknown, nil
}

func projectNames(file, query string) ([]string, error) {
	abs, err := filepath.Abs(file)
	if err != nil {
		return nil, err
	}
	uri := url.URL{Scheme: "file", Path: "/" + strings.TrimPrefix(filepath.ToSlash(abs), "/"), RawQuery: "mode=ro&immutable=1"}
	db, err := sql.Open("sqlite", uri.String())
	if err != nil {
		return nil, err
	}
	defer db.Close()
	rows, err := db.Query(query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var names []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		names = append(names, name)
	}
	return names, rows.Err()
}
