package diskmanagement

import (
	"os"
	"unsafe"

	"golang.org/x/sys/windows"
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
	name, err := windows.NewNTUnicodeString(oldName)
	if err != nil {
		return err
	}
	var attrs windows.OBJECT_ATTRIBUTES
	attrs.Length = uint32(unsafe.Sizeof(attrs))
	attrs.RootDirectory, attrs.ObjectName = windows.Handle(src.Fd()), name
	attrs.Attributes = windows.OBJ_CASE_INSENSITIVE | windows.OBJ_DONT_REPARSE
	var moved windows.Handle
	var ioStatus windows.IO_STATUS_BLOCK
	err = windows.NtCreateFile(&moved, windows.DELETE|windows.SYNCHRONIZE, &attrs, &ioStatus, nil, 0,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE,
		windows.FILE_OPEN, windows.FILE_OPEN_REPARSE_POINT|windows.FILE_SYNCHRONOUS_IO_NONALERT, 0, 0)
	if err != nil {
		return errno(err)
	}
	defer windows.CloseHandle(moved)
	p, err := windows.UTF16FromString(newName)
	if err != nil || len(p) > 256 {
		return Invalid
	}
	var rename struct {
		ReplaceIfExists uint32
		RootDirectory   windows.Handle
		FileNameLength  uint32
		FileName        [256]uint16
	}
	rename.RootDirectory, rename.FileNameLength = windows.Handle(dst.Fd()), uint32(2*(len(p)-1))
	copy(rename.FileName[:], p)
	err = windows.NtSetInformationFile(moved, &ioStatus, (*byte)(unsafe.Pointer(&rename)),
		uint32(unsafe.Offsetof(rename.FileName))+uint32(len(p)*2), windows.FileRenameInformation)
	return errno(err)
}

func errno(err error) error {
	if status, ok := err.(windows.NTStatus); ok {
		return status.Errno()
	}
	return err
}
