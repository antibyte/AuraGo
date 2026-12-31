package desktoprestore

import (
	"bufio"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
)

// mountTable holds the mount points, which also covers bind mounts of the same
// device.
type mountTable map[string]bool

func loadMounts() mountTable {
	t := mountTable{}
	f, err := os.Open("/proc/self/mountinfo")
	if err != nil {
		return t
	}
	defer f.Close()
	lines := bufio.NewScanner(f)
	lines.Buffer(make([]byte, 64<<10), 1<<20)
	for lines.Scan() {
		if fields := strings.Fields(lines.Text()); len(fields) > 4 {
			t[unescapeMount(fields[4])] = true
		}
	}
	return t
}

// unescapeMount decodes the octal escapes of mountinfo.
func unescapeMount(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+3 < len(s) {
			if n, err := strconv.ParseUint(s[i+1:i+4], 8, 8); err == nil {
				b.WriteByte(byte(n))
				i += 3
				continue
			}
		}
		b.WriteByte(s[i])
	}
	return b.String()
}

func (t mountTable) isMount(root, abs string, info fs.FileInfo) bool {
	return t[filepath.Clean(abs)] || device(info) != deviceOf(root)
}

func device(info fs.FileInfo) uint64 {
	if st, ok := info.Sys().(*syscall.Stat_t); ok {
		return uint64(st.Dev)
	}
	return 0
}

func deviceOf(path string) uint64 {
	info, err := os.Stat(path)
	if err != nil {
		return 0
	}
	return device(info)
}

// volumeKey groups folders that share free space.
func volumeKey(path string) string { return strconv.FormatUint(deviceOf(existing(path)), 10) }
