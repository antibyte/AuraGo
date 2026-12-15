//go:build !windows

package localasr

// ConfigureWorkerCommand sets the library search path before exec.
func restrictLoader(string) error { return nil }
