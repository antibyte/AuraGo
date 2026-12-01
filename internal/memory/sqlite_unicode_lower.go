package memory

import (
	"database/sql/driver"
	"strings"

	"modernc.org/sqlite"
)

// kgLowerFunc is a Unicode-aware lower-casing SQL function. SQLite's built-in
// LOWER folds ASCII only (no ICU), so "Ü" would never match a Go-lowercased
// "ü" in the knowledge graph LIKE searches.
const kgLowerFunc = "aurago_lower"

func init() {
	// Registered once at package load, before any memory DB connection opens.
	_ = sqlite.RegisterDeterministicScalarFunction(kgLowerFunc, 1, func(_ *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
		switch v := args[0].(type) {
		case nil:
			return nil, nil
		case string:
			return strings.ToLower(v), nil
		case []byte:
			return strings.ToLower(string(v)), nil
		default:
			return v, nil
		}
	})
}
