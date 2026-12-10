package host

import (
	"errors"
	"unicode/utf8"
)

// The store of a program (P4b-29, P4c Part 0 section 8.3): SaveData values by
// key and QB text files by name. Its JSON form {"version":1,"data":{...},
// "files":{...}} is what the save route keeps in
// <project>/.wasbas/save/store.json (Part K) and what the runner receives in
// wb:run and posts in wb:store. A name never reaches a file system: a file is
// an entry of Files, and only the save route writes the whole store, to one
// fixed path. ui/js/wasbas/runtime/storage.js mirrors every rule here.
const (
	StoreVersion  = 1       // the "version" of the JSON form
	StoreMaxUnits = 1 << 20 // quota: UTF-16 units over every data key and value, file name and content
	StoreKeyMax   = 64      // longest data key and file name, in UTF-16 units
	StoreFiles    = 255     // QB file numbers are 1..StoreFiles
)

// Store is a program's store. Data keys are any text of 1..StoreKeyMax units;
// Files keys are names in the stored form of StoreFileName.
type Store struct {
	Data  map[string]string `json:"data"`
	Files map[string]string `json:"files"`
}

var (
	errStoreKey   = errors.New("a data key must be text of 1 to 64 UTF-16 units")
	errStoreName  = errors.New("a file name must have 1 to 64 of a-z 0-9 _ - . and must not start with a dot")
	errStoreQuota = errors.New("the store is larger than 1048576 UTF-16 units")
)

// StoreFileName returns the stored form of a QB file name (P4b-30) and true,
// or "" and false for a bad name (error 64). The stored form drops leading and
// trailing spaces (U+0020 only); it has 1..StoreKeyMax units, each one of
// A-Z a-z 0-9 _ - ., does not start with "." and is in lower case. JS:
// fileName in storage.js.
func StoreFileName(name []uint16) (string, bool) {
	i, j := 0, len(name)
	for i < j && name[i] == ' ' {
		i++
	}
	for j > i && name[j-1] == ' ' {
		j--
	}
	if j-i < 1 || j-i > StoreKeyMax || name[i] == '.' {
		return "", false
	}
	b := make([]byte, 0, j-i)
	for _, c := range name[i:j] {
		switch {
		case c >= 'A' && c <= 'Z':
			c += 'a' - 'A'
		case c >= 'a' && c <= 'z', c >= '0' && c <= '9', c == '_', c == '-', c == '.':
		default:
			return "", false
		}
		b = append(b, byte(c))
	}
	return string(b), true
}

// validDataKey reports whether k is a data key of 1..StoreKeyMax units (else
// error 5). Invalid UTF-8 is refused too: it cannot come from JSON, and two
// such keys could turn into the same UTF-16 key.
func validDataKey(k string) bool {
	n := strUnits(k)
	return utf8.ValidString(k) && n >= 1 && n <= StoreKeyMax
}

// strUnits is the UTF-16 length of s, len(UTF16(s)): a rune from U+10000
// counts two units, every other rune (and each invalid byte) one.
func strUnits(s string) int {
	n := 0
	for _, r := range s {
		if r >= 0x10000 {
			n += 2
		} else {
			n++
		}
	}
	return n
}

// Units is the store's size in UTF-16 units: every data key and value plus
// every file name and content (P4b-29).
func (s *Store) Units() int {
	n := 0
	for k, v := range s.Data {
		n += strUnits(k) + strUnits(v)
	}
	for k, v := range s.Files {
		n += strUnits(k) + strUnits(v)
	}
	return n
}

// Check reports whether s is a valid store: every data key passes
// validDataKey, every file name is in stored form and Units() is at most
// StoreMaxUnits. The errors never quote a key, a name or a value.
func (s *Store) Check() error {
	for k := range s.Data {
		if !validDataKey(k) {
			return errStoreKey
		}
	}
	for name := range s.Files {
		if n, ok := StoreFileName(UTF16(name)); !ok || n != name {
			return errStoreName
		}
	}
	if s.Units() > StoreMaxUnits {
		return errStoreQuota
	}
	return nil
}
