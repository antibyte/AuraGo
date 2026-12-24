package agent

import (
	"reflect"
	"strings"

	"aurago/internal/config"
	"aurago/internal/prompts"
)

// Index only type metadata. A key may occur both at the root and under tools.
// Authorization always reads the current snapshot, including overlapping keys.
var readOnlyFields = func() map[string][][]int {
	root := reflect.TypeFor[config.Config]()
	tools, _ := root.FieldByName("Tools")
	index := make(map[string][][]int)
	for _, parent := range []reflect.StructField{{Type: root}, tools} {
		for i := 0; i < parent.Type.NumField(); i++ {
			section := parent.Type.Field(i)
			key, _, _ := strings.Cut(section.Tag.Get("yaml"), ",")
			if key == "" || key == "-" || section.Type.Kind() != reflect.Struct {
				continue
			}
			for _, name := range []string{"ReadOnly", "Readonly"} {
				if f, ok := section.Type.FieldByName(name); ok && f.Type.Kind() == reflect.Bool {
					path := append(append([]int(nil), parent.Index...), i)
					index[key] = append(index[key], append(path, f.Index...))
				}
			}
		}
	}
	return index
}()

// Read-only metadata comes from existing integration settings. Runtime handlers
// remain responsible for their exact operation policy.
func catalogReadOnly(cfg *config.Config, entry *ToolCatalogEntry) bool {
	if cfg == nil {
		return false
	}
	name := prompts.ToolManualID(entry.Name)
	if entry.Name == "sql_query" || entry.Name == "manage_sql_connections" {
		name = "sql_connections"
	}
	root := reflect.ValueOf(cfg).Elem()
	enabled := func(key string) bool {
		for _, path := range readOnlyFields[key] {
			if v, err := root.FieldByIndexErr(path); err == nil && v.Bool() {
				return true
			}
		}
		return false
	}
	if enabled(name) || (name != entry.Name && enabled(entry.Name)) {
		return true
	}
	for i := range entry.Name {
		if entry.Name[i] == '_' && enabled(entry.Name[:i]) {
			return true
		}
	}
	return false
}

func toolCatalogOperationField(entry *ToolCatalogEntry, field string) []string {
	props, _ := schemaParameters(entry.Schema)["properties"].(map[string]interface{})
	op, _ := props[field].(map[string]interface{})
	var result []string
	switch values := op["enum"].(type) {
	case []string:
		return values
	case []interface{}:
		for _, v := range values {
			if s, ok := v.(string); ok {
				result = append(result, s)
			}
		}
	}
	return result
}
