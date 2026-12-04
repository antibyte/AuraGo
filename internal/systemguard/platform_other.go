//go:build !linux && !windows && !darwin

package systemguard

import "context"

func localSockets(context.Context) ([]Socket, bool, error) { return nil, false, errUnavailable }
func localFirewall(context.Context) ([]Firewall, error)    { return nil, errUnavailable }
func localUpdates(context.Context) (*Updates, error)       { return nil, errUnavailable }
