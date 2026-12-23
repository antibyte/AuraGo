package server

import (
	"bytes"
	"encoding/json"
	"reflect"
	"slices"
)

// What a page may ask an adapter for: to start a program of the workspace and to debug that.
// An adapter could also attach to any other process, which stays out of reach.

type codeStudioDAPRefused struct{ code, text string }

var (
	codeStudioDAPAttachRefused = &codeStudioDAPRefused{"debugger_attach_refused", "Code Studio debugs only programs it starts itself."}
	codeStudioDAPUnclearLaunch = &codeStudioDAPRefused{"debugger_launch_invalid", "The launch configuration names a setting twice or in another spelling."}
)

// check returns the request for the adapter, or why it must not get it.
func (l *codeStudioDAPLink) check(m codeStudioDAPMessage) ([]byte, *codeStudioDAPRefused) {
	configuration := m.arguments
	switch m.command {
	case "launch", "attach":
	case "restart": // may bring a new launch configuration along
		if configuration == nil {
			return l.session.paths.toAdapter(m.raw), nil
		}
		fields, ok := codeStudioJSONFields(m.raw, configuration.from, "arguments")
		if !ok {
			return nil, codeStudioDAPUnclearLaunch
		}
		span, given := fields["arguments"]
		if !given {
			return l.session.paths.toAdapter(m.raw), nil
		}
		if l.parent != nil {
			return nil, codeStudioDAPAttachRefused
		}
		configuration = &span
	default:
		return l.session.paths.toAdapter(m.raw), nil
	}
	if l.parent != nil {
		return l.claim(m)
	}
	if m.command == "attach" {
		return nil, codeStudioDAPAttachRefused
	}
	if refused := l.session.checkLaunch(m.raw, configuration); refused != nil {
		return nil, refused
	}
	return l.session.paths.toAdapter(m.raw), nil
}

// checkLaunch looks at the few settings that make more of a launch than the start of a program.
func (s *codeStudioDAPSession) checkLaunch(raw []byte, configuration *codeStudioJSONSpan) *codeStudioDAPRefused {
	if configuration == nil {
		return codeStudioDAPUnclearLaunch
	}
	fields, ok := codeStudioJSONFields(raw, configuration.from, "request", "type", "attachSimplePort", "__pendingTargetId", "mode", "output")
	if !ok {
		return codeStudioDAPUnclearLaunch
	}
	text := func(name string) string {
		if span, given := fields[name]; given {
			return codeStudioJSONString(span.of(raw))
		}
		return ""
	}
	_, named := fields["request"]
	switch {
	case named && text("request") != "launch":
		return codeStudioDAPAttachRefused
	case s.adapter.name == "node":
		// js-debug goes by type and request and not by the command.
		_, simplePort := fields["attachSimplePort"]
		_, target := fields["__pendingTargetId"]
		if !named || simplePort || target {
			return codeStudioDAPAttachRefused
		}
		if text("type") != "pwa-node" {
			return &codeStudioDAPRefused{"debugger_launch_invalid", "The type of the launch configuration must be pwa-node."}
		}
	case s.adapter.name == "go" && slices.Contains([]string{"", "debug", "test"}, text("mode")):
		if text("output") != s.program { // anything else stays behind, in the worst case in the project
			return &codeStudioDAPRefused{"debugger_launch_invalid", "The output of the launch configuration must be " + s.program + "."}
		}
	}
	return nil
}

// sameCodeStudioJSON compares two JSON values regardless of their spelling.
func sameCodeStudioJSON(a, b []byte) bool {
	decode := func(raw []byte) (value any, ok bool) {
		decoder := json.NewDecoder(bytes.NewReader(raw))
		decoder.UseNumber()
		return value, decoder.Decode(&value) == nil
	}
	x, okX := decode(a)
	y, okY := decode(b)
	return okX && okY && reflect.DeepEqual(x, y)
}
