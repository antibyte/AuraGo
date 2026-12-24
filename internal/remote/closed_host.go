//go:build !remote_minimal

package remote

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"slices"
	"strings"

	"golang.org/x/crypto/ssh/knownhosts"
)

// ClosedHost is a machine whose files only another tool may use. While a context carries
// one, no SSH transfer and no command to a remote device may reach that machine, whatever it
// is called there. It travels with the context, because the same tools work for other chats.
// The dispatcher of the agent asks CheckClosedAddress and CheckClosedDevice before a call.
type ClosedHost struct {
	// Address is host:port of its SSH server.
	Address func(context.Context) (string, error)
	// Name is what the machine calls itself.
	Name func(context.Context) (string, error)
	// Answer tells the caller what to use instead.
	Answer string
}

type closedHostKey struct{}

func WithClosedHost(ctx context.Context, host ClosedHost) context.Context {
	return context.WithValue(ctx, closedHostKey{}, host)
}

// HasClosedHost reports whether the checks below can refuse anything.
func HasClosedHost(ctx context.Context) bool {
	_, ok := ctx.Value(closedHostKey{}).(ClosedHost)
	return ok
}

// CheckClosedAddress refuses the closed host of ctx as the SSH server at address.
func CheckClosedAddress(ctx context.Context, address string) error {
	return checkClosedHost(ctx, func(host ClosedHost) (bool, error) {
		own, err := host.Address(ctx)
		if err != nil {
			return false, err
		}
		return sameSSHServer(ctx, own, address)
	})
}

// CheckClosedDevice refuses the closed host of ctx as a remote device. A device has no
// address that says which machine it is, so the names count that the machines give
// themselves. Two machines with one name are both refused.
func CheckClosedDevice(ctx context.Context, device DeviceRecord) error {
	return checkClosedHost(ctx, func(host ClosedHost) (bool, error) {
		name, err := host.Name(ctx)
		if err != nil {
			return false, err
		}
		closed, own := shortHostName(name), shortHostName(device.Hostname)
		if closed == "" || own == "" {
			return false, errors.New("a host name is missing")
		}
		return closed == own, nil
	})
}

func checkClosedHost(ctx context.Context, same func(ClosedHost) (bool, error)) error {
	host, ok := ctx.Value(closedHostKey{}).(ClosedHost)
	if !ok {
		return nil
	}
	closed, err := same(host)
	if err != nil {
		return fmt.Errorf("it could not be checked whether this is the host of the open workspace, so nothing was sent: %w", err)
	}
	if closed {
		return errors.New(host.Answer)
	}
	return nil
}

// shortHostName leaves the domain out, which one system reports and the other does not.
func shortHostName(name string) string {
	name, _, _ = strings.Cut(strings.ToLower(strings.TrimSpace(name)), ".")
	return name
}

// sameSSHServer reports whether two addresses lead to one machine: to the same port of the
// same IP address, or to servers for which known_hosts has the same key. A machine can have
// several names, addresses and ports.
func sameSSHServer(ctx context.Context, a, b string) (bool, error) {
	one, err := resolveSSHServer(ctx, a)
	if err != nil {
		return false, err
	}
	other, err := resolveSSHServer(ctx, b)
	if err != nil {
		return false, err
	}
	if slices.ContainsFunc(one, func(at netip.AddrPort) bool { return slices.Contains(other, at) }) {
		return true, nil
	}
	check, err := getKnownHostsCallback()
	if err != nil {
		if InsecureHostKey {
			return false, nil // nobody has compared a key
		}
		return false, err
	}
	keys, _ := knownHostKeys(check, a)
	others, _ := knownHostKeys(check, b)
	files := map[string][]string{}
	return slices.ContainsFunc(keys, func(key knownhosts.KnownKey) bool {
		return !isCertAuthorityLine(files, key) && slices.ContainsFunc(others, func(k knownhosts.KnownKey) bool {
			return bytes.Equal(k.Key.Marshal(), key.Key.Marshal())
		})
	}), nil
}

func resolveSSHServer(ctx context.Context, address string) ([]netip.AddrPort, error) {
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		return nil, err
	}
	number, err := net.DefaultResolver.LookupPort(ctx, "tcp", port)
	if err != nil {
		return nil, err
	}
	ips, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
	if err != nil {
		return nil, err
	}
	places := make([]netip.AddrPort, len(ips))
	for i, ip := range ips {
		places[i] = netip.AddrPortFrom(ip.Unmap(), uint16(number))
	}
	return places, nil
}
