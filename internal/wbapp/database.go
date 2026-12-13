package wbapp

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io/fs"
	"maps"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"modernc.org/sqlite"
	lib "modernc.org/sqlite/lib"
)

type Columns map[string]string
type Schema struct {
	Tables  map[string]map[string]Columns `json:"tables,omitempty"`
	Queries map[string]string             `json:"queries,omitempty"`
}

var ident = regexp.MustCompile("^[A-Za-z][A-Za-z0-9_]{0,62}$")

func ValidID(k string) bool {
	return ident.MatchString(k) && !strings.HasPrefix(strings.ToLower(k), "sqlite_")
}
func quote(k string) string { return "\"" + k + "\"" }
func tableSQL(table string, columns Columns) (string, error) {
	if !ValidID(table) || len(columns) < 1 || len(columns) > 64 {
		return "", denied
	}
	fields := []string{}
	for _, k := range slices.Sorted(maps.Keys(columns)) {
		if !ValidID(k) {
			return "", denied
		}
		t := strings.ToUpper(columns[k])
		switch t {
		case "TEXT", "REAL", "INTEGER", "INTEGER PRIMARY KEY", "TEXT PRIMARY KEY":
		default:
			return "", denied
		}
		fields = append(fields, quote(k)+" "+t)
	}
	return "CREATE TABLE IF NOT EXISTS " + quote(table) + " (" + strings.Join(fields, ",") + ") STRICT", nil
}

// Named SELECTs use a small grammar. Generate fresh SQL from parsed tokens,
// never pass any part of an unrecognized expression through to the driver.
var selectToken = regexp.MustCompile(`^([[:space:]]+|:?[A-Za-z][A-Za-z_0-9]*|!=|<>|<=|>=|[=<>*,()])`)

func namedSelect(query string, params map[string]any) (string, []any, error) {
	if len(query) > 4096 {
		return "", nil, denied
	}
	var tokens []string
	for query != "" {
		t := selectToken.FindString(query)
		if t == "" || len(tokens) > 256 {
			return "", nil, denied
		}
		if strings.TrimSpace(t) != "" {
			tokens = append(tokens, t)
		}
		query = query[len(t):]
	}
	var out []string
	var args []any
	take := func() string {
		if len(tokens) == 0 {
			return ""
		}
		s := tokens[0]
		tokens = tokens[1:]
		return s
	}
	accept := func(choices ...string) bool {
		if len(tokens) > 0 && slices.Contains(choices, strings.ToUpper(tokens[0])) {
			out = append(out, strings.ToUpper(take()))
			return true
		}
		return false
	}
	column := func() bool {
		k := take()
		if !ValidID(k) {
			return false
		}
		out = append(out, quote(k))
		return true
	}
	if !accept("SELECT") {
		return "", nil, denied
	}
	accept("DISTINCT")
	for {
		if len(tokens) > 1 && tokens[1] == "(" && accept("COUNT", "SUM", "AVG", "MIN", "MAX") {
			if !accept("(") || (!accept("*") && !column()) || !accept(")") {
				return "", nil, denied
			}
		} else if !accept("*") && !column() {
			return "", nil, denied
		}
		if accept("AS") && !column() {
			return "", nil, denied
		}
		if !accept(",") {
			break
		}
	}
	if !accept("FROM") || !column() {
		return "", nil, denied
	}
	if accept("WHERE") {
		for {
			if !column() || !accept("=", "!=", "<>", "<=", ">=", "<", ">", "LIKE") {
				return "", nil, denied
			}
			key, ok := strings.CutPrefix(take(), ":")
			v, exists := params[key]
			if !ok || !ValidID(key) || params != nil && !exists {
				return "", nil, denied
			}
			out = append(out, "?")
			args = append(args, v)
			if !accept("AND", "OR") {
				break
			}
		}
	}
	if accept("GROUP") && (!accept("BY") || !column()) {
		return "", nil, denied
	}
	if accept("ORDER") {
		if !accept("BY") || !column() {
			return "", nil, denied
		}
		accept("ASC", "DESC")
	}
	if len(tokens) > 0 {
		return "", nil, denied
	}
	return strings.Join(out, " "), args, nil
}
func (s Schema) Validate() error {
	for db, tables := range s.Tables {
		if !ValidID(db) || len(tables) > 64 {
			return denied
		}
		for name, cols := range tables {
			if _, e := tableSQL(name, cols); e != nil {
				return e
			}
		}
	}
	for name, q := range s.Queries {
		if !ValidID(name) {
			return denied
		}
		if _, _, e := namedSelect(q, nil); e != nil {
			return e
		}
	}
	return nil
}
func object(raw string) (map[string]any, error) {
	var o map[string]any
	if len(raw) > 1<<20 || json.Unmarshal([]byte(raw), &o) != nil || o == nil || len(o) > 64 {
		return nil, denied
	}
	for k, v := range o {
		if !ValidID(k) {
			return nil, denied
		}
		switch v.(type) {
		case string, float64, bool, nil:
		default:
			return nil, denied
		}
	}
	return o, nil
}
func bindings(o map[string]any, filter bool) ([]string, []any) {
	var cols []string
	var args []any
	for _, k := range slices.Sorted(maps.Keys(o)) {
		op := " = ?"
		if filter {
			op = " IS ?"
		}
		cols = append(cols, quote(k)+op)
		args = append(args, o[k])
	}
	return cols, args
}
func queryRows(ctx context.Context, c *sql.Conn, query string, args []any) Reply {
	rows, e := c.QueryContext(ctx, query+" LIMIT 501", args...)
	if e != nil {
		return Fail("query_failed")
	}
	defer rows.Close()
	names, e := rows.Columns()
	if e != nil {
		return Fail("query_failed")
	}
	result := []json.RawMessage{}
	total := 0
	for rows.Next() {
		values := make([]any, len(names))
		ptr := make([]any, len(names))
		for i := range values {
			ptr[i] = &values[i]
		}
		if e = rows.Scan(ptr...); e != nil {
			return Fail("query_failed")
		}
		row := map[string]any{}
		for i, k := range names {
			row[k] = values[i]
		}
		raw, e := json.Marshal(row)
		total += len(raw) + 1
		if e != nil || total > 1<<20 || len(result) >= 500 {
			return Fail("too_large")
		}
		result = append(result, raw)
	}
	if rows.Err() != nil {
		return Fail("query_failed")
	}
	return JSON(result)
}
func (s Store) execute(ctx context.Context, c *sql.Conn, q Request) Reply {
	a := q.Args
	if q.Op == "db_open" {
		if s.Can("database.create") {
			for k, v := range s.Schema.Tables[a[0]] {
				stmt, err := tableSQL(k, v)
				if err != nil {
					return Fail("invalid_schema")
				}
				if _, err = c.ExecContext(ctx, stmt); err != nil {
					return Fail("invalid_schema")
				}
			}
		}
		return Reply{Value: a[0]}
	}
	if len(a) < 2 || !ValidID(a[1]) {
		return Fail("invalid_name")
	}
	table := quote(a[1])
	var stmt string
	var args []any
	switch q.Op {
	case "db_create_table":
		var cols Columns
		if json.Unmarshal([]byte(a[2]), &cols) != nil {
			return Fail("invalid_schema")
		}
		var err error
		stmt, err = tableSQL(a[1], cols)
		if err != nil {
			return Fail("invalid_schema")
		}
	case "db_query":
		if !s.Can("database.read") {
			return Fail("denied")
		}
		params, e := object(a[2])
		if e != nil {
			return Fail("invalid_params")
		}
		stmt, args, e = namedSelect(s.Schema.Queries[a[1]], params)
		if e != nil {
			return Fail("invalid_query")
		}
		return queryRows(ctx, c, stmt, args)
	case "db_insert":
		o, e := object(a[2])
		if e != nil || len(o) == 0 {
			return Fail("invalid_row")
		}
		var cols, marks []string
		for _, k := range slices.Sorted(maps.Keys(o)) {
			cols = append(cols, quote(k))
			marks = append(marks, "?")
			args = append(args, o[k])
		}
		stmt = "INSERT INTO " + table + " (" + strings.Join(cols, ",") + ") VALUES (" + strings.Join(marks, ",") + ")"
	case "db_select", "db_update", "db_delete":
		o, e := object(a[len(a)-1])
		if e != nil || len(o) == 0 && q.Op != "db_select" {
			return Fail("invalid_filter")
		}
		cols, params := bindings(o, true)
		where := ""
		if len(cols) > 0 {
			where = " WHERE " + strings.Join(cols, " AND ")
		}
		if q.Op == "db_select" {
			return queryRows(ctx, c, "SELECT * FROM "+table+where, params)
		}
		if q.Op == "db_delete" {
			stmt = "DELETE FROM " + table + where
			args = params
		} else {
			changes, e := object(a[2])
			if e != nil || len(changes) == 0 {
				return Fail("invalid_row")
			}
			set, values := bindings(changes, false)
			stmt = "UPDATE " + table + " SET " + strings.Join(set, ",") + where
			args = append(values, params...)
		}
	default:
		return Fail("invalid_request")
	}
	res, err := c.ExecContext(ctx, stmt, args...)
	if err != nil {
		return Fail("write_failed")
	}
	n, _ := res.RowsAffected()
	if q.Op == "db_insert" {
		n, _ = res.LastInsertId()
	}
	return JSON(n)
}

// Every operation owns one private connection. Only fully committed images are
// published, through the same rooted write gate used for ordinary project data.
func (s Store) database(ctx context.Context, root *os.Root, q Request) Reply {
	if !ValidID(q.Args[0]) {
		return Fail("invalid_name")
	}
	if q.Op == "db_close" {
		return JSON(true)
	}
	create := q.Op == "db_open" && s.Can("database.create")
	r, err := descend(root, ".wasbas/db", create)
	if err != nil {
		return Fail("not_found")
	}
	defer r.Close()
	name := q.Args[0] + ".sqlite"
	b, err := read(r, name, s.MaxDB)
	fresh := errors.Is(err, fs.ErrNotExist)
	if err != nil && (!fresh || !create) {
		return Fail("not_found")
	}
	if !fresh && (len(b) < 100 || string(b[:16]) != "SQLite format 3\x00" || b[18] != 1 || b[19] != 1) {
		return Fail("invalid_database")
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	db, err := sql.Open("sqlite", ":memory:?_defensive=1&_dqs=0")
	if err != nil {
		return Fail("database_failed")
	}
	defer db.Close()
	c, err := db.Conn(ctx)
	if err != nil {
		return Fail("database_failed")
	}
	defer c.Close()
	if !fresh {
		if c.Raw(func(v any) error { return v.(interface{ Deserialize([]byte) error }).Deserialize(b) }) != nil {
			return Fail("invalid_database")
		}
	}
	for k, n := range map[int]int{lib.SQLITE_LIMIT_LENGTH: 1 << 20, lib.SQLITE_LIMIT_COLUMN: 128, lib.SQLITE_LIMIT_ATTACHED: 0, lib.SQLITE_LIMIT_SQL_LENGTH: 16384, lib.SQLITE_LIMIT_VARIABLE_NUMBER: 128} {
		if _, e := sqlite.Limit(c, k, n); e != nil {
			return Fail("database_failed")
		}
	}
	for _, p := range []string{"trusted_schema=OFF", "temp_store=MEMORY", "foreign_keys=ON", "max_page_count=" + strconv.FormatInt(s.MaxDB/4096, 10)} {
		if _, err = c.ExecContext(ctx, "PRAGMA "+p); err != nil {
			return Fail("database_failed")
		}
	}
	if fresh {
		if _, err = c.ExecContext(ctx, "PRAGMA user_version=1"); err != nil {
			return Fail("database_failed")
		}
	} else {
		var unsafe int
		if c.QueryRowContext(ctx, "SELECT count(*) FROM sqlite_schema WHERE type IN ('trigger','view') OR upper(sql) LIKE '%VIRTUAL TABLE%'").Scan(&unsafe) != nil || unsafe != 0 {
			return Fail("invalid_database")
		}
	}
	out := s.execute(ctx, c, q)
	if out.Error != "" || q.Op == "db_select" || q.Op == "db_query" || q.Op == "db_open" && !create {
		return out
	}
	var data []byte
	err = c.Raw(func(v any) error {
		var e error
		data, e = v.(interface{ Serialize() ([]byte, error) }).Serialize()
		return e
	})
	if err != nil || len(data) == 0 || int64(len(data)) > s.MaxDB {
		return Fail("quota")
	}
	if result := s.write(ctx, root, r, name, data, false); result.Error != "" {
		return result
	}
	return out
}
