package fileutil

import "strings"

// InGitFolder reports whether a part of path is a name that some file system takes for
// ".git": NTFS leaves out dots and spaces at the end, has a short name and streams, HFS+
// leaves out some characters, and both do not tell upper from lower case. Git refuses the
// same names in a commit (core.protectNTFS, core.protectHFS). On other systems such a name
// is a file like any other, but nobody needs it.
func InGitFolder(path string) bool {
	for part := range strings.FieldsFuncSeq(path, func(char rune) bool { return char == '/' || char == '\\' }) {
		part = strings.Map(func(char rune) rune {
			switch {
			case char >= 0x200c && char <= 0x200f, char >= 0x202a && char <= 0x202e, char >= 0x206a && char <= 0x206f, char == 0xfeff:
				return -1
			}
			return char
		}, part)
		part, _, _ = strings.Cut(part, ":")
		part = strings.TrimRight(part, ". ")
		if strings.EqualFold(part, ".git") {
			return true
		}
		// The first short name is git~1. Another file can have taken it before.
		if len(part) > 4 && strings.EqualFold(part[:4], "git~") && strings.Trim(part[4:], "0123456789") == "" {
			return true
		}
	}
	return false
}
