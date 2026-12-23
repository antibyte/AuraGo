package smbclient

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/hirochachacha/go-smb2/v2/x/protocol"
	"github.com/hirochachacha/go-smb2/v2/x/wire"
)

// There is no SMB server in the tests: this checks the request that would be
// sent, not the server's answer to it.
func TestNoReplaceRenameRequest(t *testing.T) {
	req, err := noReplaceRename((*protocol.Tree)(nil).Request(), `dir\a.txt`, `dir\b.txt`)
	if err != nil {
		t.Fatal(err)
	}
	create, ok := req.Get(0).(*wire.CreateRequest)
	if !ok || create.Name != `dir\a.txt` || create.DesiredAccess != wire.DELETE ||
		create.CreateDisposition != wire.FILE_OPEN || create.CreateOptions != wire.FILE_OPEN_REPARSE_POINT {
		t.Fatalf("create = %+v", req.Get(0))
	}
	set, ok := req.Get(1).(*wire.SetInfoRequest)
	if !ok || set.InfoType != wire.SMB2_0_INFO_FILE || set.FileInfoClass != wire.FileRenameInformation {
		t.Fatalf("set info = %+v", req.Get(1))
	}
	info, ok := set.Input.(*wire.FileRenameInformationType2Encoder)
	if !ok || info.ReplaceIfExists != 0 || info.FileName != `dir\b.txt` {
		t.Fatalf("rename info = %+v", set.Input)
	}
	encoded := make([]byte, info.Size())
	info.Encode(encoded)
	if encoded[0] != 0 {
		t.Fatal("ReplaceIfExists is set on the wire")
	}
	if _, ok := req.Get(2).(*wire.CloseRequest); !ok || req.Get(3) != nil {
		t.Fatalf("close = %+v", req.Get(2))
	}
	if _, err := noReplaceRename((*protocol.Tree)(nil).Request(), "a", strings.Repeat("x", maxRenameInfo)); !errors.Is(err, os.ErrInvalid) {
		t.Fatalf("oversized name: %v", err)
	}
}

func TestFileStatusClassification(t *testing.T) {
	status := func(code uint32) error {
		return fmt.Errorf("op: %w", &os.LinkError{Op: "rename", Err: &protocol.ResponseError{Code: code}})
	}
	if !errors.Is(status(0xC0000035), os.ErrExist) { // STATUS_OBJECT_NAME_COLLISION
		t.Fatal("name collision does not match os.ErrExist")
	}
	for code, want := range map[uint32]bool{
		0xC0000035: true,  // OBJECT_NAME_COLLISION
		0xC0000034: true,  // OBJECT_NAME_NOT_FOUND
		0xC0000022: true,  // ACCESS_DENIED
		0xC0000101: true,  // DIRECTORY_NOT_EMPTY
		0xC0000203: false, // USER_SESSION_DELETED
		0xC000035C: false, // NETWORK_SESSION_EXPIRED
		0xC00000C9: false, // NETWORK_NAME_DELETED
	} {
		if got := IsFileStatus(status(code)); got != want {
			t.Errorf("IsFileStatus(%#x) = %v", code, got)
		}
	}
	if IsFileStatus(errors.New("broken pipe")) {
		t.Fatal("unknown error counted as a file status")
	}
}
