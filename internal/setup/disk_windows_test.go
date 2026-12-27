package setup

import (
	"testing"
	"unsafe"

	"golang.org/x/sys/windows"
)

func TestDiskSetupWindowsPermissions(t *testing.T) {
	const user = "S-1-5-21-1-2-3-1001"
	for _, sid := range []string{"", user} {
		sd, err := diskFolderSecurity(sid)
		if err != nil {
			t.Fatal(err)
		}
		owner, _, err := sd.Owner()
		if err != nil || !owner.IsWellKnown(windows.WinBuiltinAdministratorsSid) {
			t.Fatal("administrator owner required")
		}
		acl, _, err := sd.DACL()
		if err != nil || acl == nil {
			t.Fatal("missing ACL")
		}
		want := uint16(2)
		if sid != "" {
			want++
		}
		if acl.AceCount != want {
			t.Fatal("unexpected service directory permissions")
		}
		for i := uint32(0); i < uint32(want); i++ {
			var entry *windows.ACCESS_ALLOWED_ACE
			if err := windows.GetAce(acl, i, &entry); err != nil {
				t.Fatal(err)
			}
			account := (*windows.SID)(unsafe.Pointer(&entry.SidStart))
			if i < 2 {
				if !account.IsWellKnown(windows.WinLocalSystemSid) && !account.IsWellKnown(windows.WinBuiltinAdministratorsSid) {
					t.Fatal("unexpected administrative grant")
				}
			} else if account.String() != user || entry.Mask != windows.FILE_GENERIC_READ|windows.FILE_GENERIC_EXECUTE {
				t.Fatal("mount root requires read and execute only for the AuraGo account")
			}
		}
	}
}
