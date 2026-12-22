package smbclient

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"sync"
	"time"

	smb2 "github.com/hirochachacha/go-smb2/v2"
	"github.com/hirochachacha/go-smb2/v2/x/protocol"
	"github.com/hirochachacha/go-smb2/v2/x/wire"
)

// statusLogonFailure is NTSTATUS STATUS_LOGON_FAILURE.
const statusLogonFailure uint32 = 0xC000006D

// IsLogonFailure reports whether err is a rejected SMB logon (wrong user or
// password). It checks the protocol status first and falls back to the text.
func IsLogonFailure(err error) bool {
	if err == nil {
		return false
	}
	var respErr *protocol.ResponseError
	if errors.As(err, &respErr) && respErr != nil && respErr.Code == statusLogonFailure {
		return true
	}
	var respVal protocol.ResponseError
	if errors.As(err, &respVal) && respVal.Code == statusLogonFailure {
		return true
	}
	msg := strings.ToUpper(err.Error())
	return strings.Contains(msg, "STATUS_LOGON_FAILURE") || strings.Contains(msg, "C000006D")
}

func parentOf(rel string) string {
	if i := strings.LastIndex(rel, "/"); i >= 0 {
		return rel[:i]
	}
	return ""
}

// Mkdir creates one directory below the share root. The parent must exist and
// must not be reached through a symbolic link.
func (c *Client) Mkdir(ctx context.Context, raw string) error {
	rel, err := cleanPath(raw, false)
	if err != nil {
		return err
	}
	if err := c.rejectSymlinkPath(ctx, parentOf(rel)); err != nil {
		return err
	}
	if err := c.share.Mkdir(ctx, smbPath(rel), 0o755); err != nil {
		return fmt.Errorf("create SMB directory: %w", err)
	}
	return nil
}

// Remove deletes a file or an empty directory without following symbolic links.
func (c *Client) Remove(ctx context.Context, raw string) error {
	rel, err := cleanPath(raw, false)
	if err != nil {
		return err
	}
	if _, err := c.lstatNoFollow(ctx, rel); err != nil {
		return fmt.Errorf("stat SMB path: %w", err)
	}
	if err := c.share.Remove(ctx, smbPath(rel)); err != nil {
		return fmt.Errorf("remove SMB path: %w", err)
	}
	return nil
}

// Rename moves a file or directory inside the share, replacing an existing
// destination file. Neither end may be the share root or reached through a
// symbolic link.
func (c *Client) Rename(ctx context.Context, from, to string) error {
	src, dst, err := c.renameEnds(ctx, from, to)
	if err != nil {
		return err
	}
	if err := c.share.Rename(ctx, smbPath(src), smbPath(dst)); err != nil {
		return fmt.Errorf("rename SMB path: %w", err)
	}
	return nil
}

// RenameNoReplace is Rename, but the server refuses the request with an error
// matching os.ErrExist when the destination exists.
func (c *Client) RenameNoReplace(ctx context.Context, from, to string) error {
	src, dst, err := c.renameEnds(ctx, from, to)
	if err != nil {
		return err
	}
	// go-smb2's Share.Rename always sets ReplaceIfExists, so the same compound
	// request is built here without it.
	req, err := noReplaceRename(c.share.Request(), smbPath(src), smbPath(dst))
	if err != nil {
		return fmt.Errorf("rename SMB path: %w", err)
	}
	res, err := req.Do(ctx)
	if err != nil {
		return fmt.Errorf("rename SMB path: %w", &os.LinkError{Op: "rename", Old: src, New: dst, Err: err})
	}
	res.Close()
	return nil
}

func (c *Client) renameEnds(ctx context.Context, from, to string) (string, string, error) {
	src, err := cleanPath(from, false)
	if err != nil {
		return "", "", err
	}
	dst, err := cleanPath(to, false)
	if err != nil {
		return "", "", err
	}
	if _, err := c.lstatNoFollow(ctx, src); err != nil {
		return "", "", fmt.Errorf("stat SMB path: %w", err)
	}
	if err := c.rejectSymlinkPath(ctx, parentOf(dst)); err != nil {
		return "", "", err
	}
	return src, dst, nil
}

// maxRenameInfo is the smallest MaxTransactSize a server may announce; the
// negotiated value is not exported by the library.
const maxRenameInfo = 64 << 10

// noReplaceRename appends CREATE + SET_INFO(FileRenameInformation,
// ReplaceIfExists=0) + CLOSE for backslash-separated share paths.
func noReplaceRename(req *protocol.Request, src, dst string) (*protocol.Request, error) {
	info := &wire.FileRenameInformationType2Encoder{ReplaceIfExists: 0, FileName: dst}
	if info.Size() > maxRenameInfo {
		return nil, os.ErrInvalid
	}
	return req.WithFollowSymlinks(true).
		Create(src, wire.DELETE, wire.FILE_OPEN, wire.FILE_OPEN_REPARSE_POINT, wire.FILE_ATTRIBUTE_NORMAL).
		SetInfo(wire.SMB2_0_INFO_FILE, wire.FileRenameInformation, 0, info).
		Close(), nil
}

// Ping asks the server about the share root; it proves the session still works.
func (c *Client) Ping(ctx context.Context) error {
	if _, err := c.share.Stat(ctx, "."); err != nil {
		return fmt.Errorf("probe SMB share: %w", err)
	}
	return nil
}

// fileStatuses are NTSTATUS answers about one file that leave the session
// usable, beyond those already matching os.ErrNotExist/ErrExist/ErrPermission.
var fileStatuses = map[uint32]bool{
	0xC0000033: true, // STATUS_OBJECT_NAME_INVALID
	0xC0000043: true, // STATUS_SHARING_VIOLATION
	0xC0000056: true, // STATUS_DELETE_PENDING
	0xC000007F: true, // STATUS_DISK_FULL
	0xC00000BA: true, // STATUS_FILE_IS_A_DIRECTORY
	0xC0000101: true, // STATUS_DIRECTORY_NOT_EMPTY
	0xC0000103: true, // STATUS_NOT_A_DIRECTORY
}

// IsFileStatus reports whether err is an ordinary answer of the server about a
// file, as opposed to a lost session, a timeout or anything unknown.
func IsFileStatus(err error) bool {
	if errors.Is(err, os.ErrNotExist) || errors.Is(err, os.ErrExist) || errors.Is(err, os.ErrPermission) {
		return true
	}
	var respErr *protocol.ResponseError
	if errors.As(err, &respErr) && respErr != nil {
		return fileStatuses[respErr.Code]
	}
	var respVal protocol.ResponseError
	return errors.As(err, &respVal) && fileStatuses[respVal.Code]
}

// WriteFrom creates or truncates a regular file and fills it from r.
func (c *Client) WriteFrom(ctx context.Context, raw string, r io.Reader) (int64, error) {
	rel, err := cleanPath(raw, false)
	if err != nil {
		return 0, err
	}
	if err := c.rejectSymlinkPath(ctx, parentOf(rel)); err != nil {
		return 0, err
	}
	if info, statErr := c.share.Lstat(ctx, smbPath(rel)); statErr == nil {
		if info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return 0, errors.New("SMB path is not a regular file")
		}
	}
	f, err := c.share.Create(ctx, smbPath(rel))
	if err != nil {
		return 0, fmt.Errorf("create SMB file: %w", err)
	}
	n, copyErr := f.ReadFrom(ctx, r)
	closeErr := f.Close(ctx)
	if copyErr != nil {
		return n, fmt.Errorf("write SMB file: %w", copyErr)
	}
	if closeErr != nil {
		return n, fmt.Errorf("close SMB file: %w", closeErr)
	}
	return n, nil
}

// OpenFile opens a regular file for reading and returns its size. Unlike Open,
// closing the reader closes only the file; the Client stays usable.
func (c *Client) OpenFile(ctx context.Context, raw string) (io.ReadCloser, int64, error) {
	rel, err := cleanPath(raw, false)
	if err != nil {
		return nil, 0, err
	}
	info, err := c.lstatNoFollow(ctx, rel)
	if err != nil {
		return nil, 0, fmt.Errorf("stat SMB file: %w", err)
	}
	if info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return nil, 0, errors.New("SMB path is not a regular file")
	}
	f, err := c.share.Open(ctx, smbPath(rel))
	if err != nil {
		return nil, 0, fmt.Errorf("open SMB file: %w", err)
	}
	return &fileReader{ctx: ctx, file: f}, info.Size(), nil
}

type fileReader struct {
	ctx    context.Context
	file   *smb2.File
	closed sync.Once
}

func (r *fileReader) Read(p []byte) (int, error) { return r.file.Read(r.ctx, p) }

func (r *fileReader) Close() error {
	var err error
	r.closed.Do(func() {
		// The request context may already be cancelled; close with a fresh one.
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		err = r.file.Close(ctx)
	})
	return err
}
