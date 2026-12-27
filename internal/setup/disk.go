package setup

import (
	"bufio"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"

	"aurago/internal/diskmanagement"
	"aurago/internal/fileutil"
	"aurago/internal/security"
	"golang.org/x/term"
)

// Linked by the native builders. Local builds omit the release tag.
var diskServicePins string

const diskLimit = 64 << 20

func diskArtifact() (name, tag, digest string, err error) {
	target := runtime.GOOS + "_" + runtime.GOARCH
	pins := strings.Split(diskServicePins, ",")
	tag = pins[0]
	name = "aurago-disk-service_" + target
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	for _, pin := range pins[1:] {
		if key, value, ok := strings.Cut(pin, "="); ok && key == target {
			digest = value
		}
	}
	if !regexp.MustCompile("^[a-zA-Z0-9._-]{0,96}$").MatchString(tag) || !regexp.MustCompile("^[a-f0-9]{64}$").MatchString(digest) {
		err = errors.New("this AuraGo build has no matching disk service pin; use a native release or rebuild with the installer")
	}
	return
}

func readDiskBinary(r io.Reader, want string) ([]byte, error) {
	b, err := io.ReadAll(io.LimitReader(r, diskLimit+1))
	if err != nil || len(b) == 0 || len(b) > diskLimit || fmt.Sprintf("%x", sha256.Sum256(b)) != want {
		return nil, errors.New("disk service checksum or size check failed")
	}
	return b, nil
}

func diskBinary(ctx context.Context, dir string) ([]byte, error) {
	name, tag, digest, err := diskArtifact()
	if err != nil {
		return nil, err
	}
	// Source installs use a digest-specific name so a rollback keeps its own pin.
	path := filepath.Join(dir, name)
	if tag == "" {
		path = filepath.Join(dir, name+"."+digest)
	} else if tag == "offline" {
		if _, e := os.Lstat(path); os.IsNotExist(e) {
			path = filepath.Join(dir, "..", "deploy", name)
		}
	}
	if info, err := os.Lstat(path); err == nil {
		if !info.Mode().IsRegular() {
			return nil, errors.New("expected a regular disk service executable")
		}
		f, err := os.Open(path)
		if err != nil {
			return nil, err
		}
		defer f.Close()
		return readDiskBinary(f, digest)
	} else if !os.IsNotExist(err) || tag == "" || tag == "offline" {
		return nil, err
	}
	url := "https://github.com/antibyte/AuraGo/releases/download/" + tag + "/" + name
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := security.NewPublicHTTPClient(2 * time.Minute).Do(req)
	if err != nil {
		return nil, errors.New("could not download the matching disk service")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("disk service download returned HTTP %d", resp.StatusCode)
	}
	return readDiskBinary(resp.Body, digest)
}

func diskConsent(mode string, managed, declined bool, input io.Reader, output io.Writer) (install, decline bool) {
	if managed || mode == "enable" {
		return true, false
	}
	if mode != "ask" || declined || input == nil {
		return false, false
	}
	fmt.Fprint(output, "Enable Disk Management for the Virtual Desktop? Installs a privileged host service. Updates will restart AuraGo. No drives will be shared. [y/N]: ")
	line, err := bufio.NewReader(input).ReadString('\n')
	if err != nil {
		return false, false
	}
	switch strings.ToLower(strings.TrimSpace(line)) {
	case "y", "yes", "j", "ja":
		return true, false
	case "", "n", "no", "nein":
		return false, true
	default:
		return false, false
	}
}

// SetupDisks runs only from a local installer, never from server startup.
func SetupDisks(path, mode string) error {
	if mode != "ask" && mode != "enable" && mode != "maintain" {
		return errors.New("invalid disk setup mode")
	}
	if !diskmanagement.Supported() || runningInDocker() {
		if mode == "enable" {
			return diskmanagement.Unsupported
		}
		return nil
	}
	path, err := filepath.Abs(path)
	if err != nil {
		return err
	}
	root, identity := filepath.Dir(path), path
	if runtime.GOOS == "windows" {
		identity = strings.ToLower(identity)
	}
	id := fmt.Sprintf("%x", sha256.Sum256([]byte(identity)))
	managed, occupied, err := diskInstallation(id)
	if errors.Is(err, errors.ErrUnsupported) {
		if mode == "enable" {
			return errors.New("automatic disk service installation requires systemd on Linux")
		}
		return nil
	}
	if err != nil {
		return err
	}
	if occupied && !managed {
		if mode == "enable" {
			return errors.New("existing or manually managed disk service left unchanged")
		}
		return nil
	}
	decision := filepath.Join(root, "data", "disk-management-declined")
	_, err = os.Lstat(decision)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	declined := err == nil
	var tty io.Reader
	if !managed && mode == "ask" && !declined {
		if runtime.GOOS == "linux" {
			if f, e := os.Open("/dev/tty"); e == nil {
				defer f.Close()
				tty = f
			}
		} else if term.IsTerminal(int(os.Stdin.Fd())) {
			tty = os.Stdin
		}
	}
	install, decline := diskConsent(mode, managed, declined, tty, os.Stderr)
	if decline {
		if err := os.MkdirAll(filepath.Dir(decision), 0750); err != nil {
			return err
		}
		return fileutil.WriteFileContext(context.Background(), decision, []byte("declined\n"), 0600)
	}
	if !install {
		return nil
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()
	b, err := diskBinary(ctx, filepath.Dir(exe))
	if err != nil {
		return err
	}
	if err := installDiskService(ctx, exe, path, id, b, managed, mode); err != nil {
		return err
	}
	fmt.Fprintln(os.Stderr, "Disk Management: verified host service and Vault pairing. Drive access stays under your control.")
	return nil
}
