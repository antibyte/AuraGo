package lower

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLanguageValueCases(t *testing.T) {
	var cases []runCase
	for _, name := range []string{"fn_bound_event", "fn_bound_instance", "fn_named_delegate", "num_exact_scalars", "type_value_records", "fn_iterator", "exc_using"} {
		read := func(ext string) string {
			b, err := os.ReadFile(filepath.Join("..", "testdata", "conformance", name+ext))
			if err != nil {
				t.Fatal(err)
			}
			return string(b)
		}
		cases = append(cases, runCase{name: name, src: read(".bas"), out: read(".out")})
	}
	runCases(t, cases)
}
