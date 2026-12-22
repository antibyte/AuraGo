package server

import (
	"errors"
	"testing"

	"aurago/internal/remote"
)

func TestCodeStudioReportsUnusableSSHKey(t *testing.T) {
	var got *codeStudioRemoteError
	if err := codeStudioClassifyDialError(remote.ErrSSHKeyUnusable, codeStudioSSHTarget{}); !errors.As(err, &got) || got.Code != remote.CodeSSHKeyUnusable {
		t.Fatalf("classified as %v", err)
	}
}
