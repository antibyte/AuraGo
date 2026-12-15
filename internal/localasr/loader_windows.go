//go:build windows

package localasr

import "golang.org/x/sys/windows"

// Restrict dependency lookup to the verified bundle and Windows itself.
// This runs only inside the isolated worker process.
func restrictLoader(dir string) error {
	p, err := windows.UTF16PtrFromString(dir)
	if err != nil {
		return err
	}
	if err = windows.SetDefaultDllDirectories(windows.LOAD_LIBRARY_SEARCH_SYSTEM32 | windows.LOAD_LIBRARY_SEARCH_USER_DIRS); err != nil {
		return err
	}
	_, err = windows.AddDllDirectory(p)
	return err
}
