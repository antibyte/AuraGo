package diskmanagement

import (
	"os"

	"golang.org/x/sys/unix"
)

func renameNoReplace(from *os.Root, oldName string, to *os.Root, newName string) error {
	src, err := from.Open(".")
	if err != nil {
		return err
	}
	defer src.Close()
	dst, err := to.Open(".")
	if err != nil {
		return err
	}
	defer dst.Close()
	return unix.Renameat2(int(src.Fd()), oldName, int(dst.Fd()), newName, unix.RENAME_NOREPLACE)
}
