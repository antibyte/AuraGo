package unkernel

import (
	"bytes"
	"encoding/hex"
	"testing"
)

// The byte layouts follow unkernel's client (js/core/net-wisp.ts): little-endian stream ids and ports, a CONNECT
// host without a length.
func TestWispPacketsMatchTheClientsByteLayout(t *testing.T) {
	raw, err := hex.DecodeString("012a00000001bb01" + hex.EncodeToString([]byte("example.com")))
	if err != nil {
		t.Fatal(err)
	}
	p, err := parseWispPacket(raw)
	if err != nil || p.Type != wispConnect || p.Stream != 42 {
		t.Fatalf("packet = %+v, %v", p, err)
	}
	info, ok := parseWispConnect(p.Payload)
	if !ok || info.StreamType != wispStreamTCP || info.Port != 443 || info.Host != "example.com" {
		t.Fatalf("connect = %+v, %v", info, ok)
	}
	if got := hex.EncodeToString(wispContinuePacket(0, 32)); got != "030000000020000000" {
		t.Errorf("CONTINUE = %s", got)
	}
	if got := hex.EncodeToString(wispClosePacket(7, wispCloseBlocked)); got != "040700000048" {
		t.Errorf("CLOSE = %s", got)
	}
	if got := encodeWispPacket(wispData, 1, []byte("hi")); !bytes.Equal(got, []byte{wispData, 1, 0, 0, 0, 'h', 'i'}) {
		t.Errorf("DATA = %x", got)
	}
	if _, err := parseWispPacket([]byte{wispData, 1, 0, 0}); err == nil {
		t.Error("a 4-byte packet parsed")
	}
	if _, ok := parseWispConnect([]byte{wispStreamTCP, 80, 0}); ok {
		t.Error("a CONNECT without a host parsed")
	}
}
