package unkernel

import (
	"encoding/binary"
	"errors"
)

// Wisp v1 (MercuryWorkshop wisp-protocol) as unkernel's client speaks it (js/core/net-wisp.ts): every WebSocket
// binary message is one packet of type (u8), stream id (u32, little-endian) and payload. The client sends CONNECT,
// DATA and CLOSE, reads CONTINUE and CLOSE, and speaks no v2 INFO packet.
const (
	wispConnect  byte = 0x01
	wispData     byte = 0x02
	wispContinue byte = 0x03
	wispClose    byte = 0x04

	wispStreamTCP byte = 0x01

	wispCloseVoluntary   byte = 0x02 // the destination closed
	wispCloseNetwork     byte = 0x03
	wispCloseInvalid     byte = 0x41 // a bad CONNECT, UDP included
	wispCloseUnreachable byte = 0x42
	wispCloseTimeout     byte = 0x43
	wispCloseRefused     byte = 0x44
	wispCloseTransfer    byte = 0x47 // no progress, or idle too long
	wispCloseBlocked     byte = 0x48
	wispCloseThrottled   byte = 0x49

	wispHeaderLen = 5
)

var errWispShortPacket = errors.New("wisp packet shorter than its header")

type wispPacket struct {
	Type    byte
	Stream  uint32
	Payload []byte
}

// parseWispPacket splits one WebSocket message; the payload shares msg's memory.
func parseWispPacket(msg []byte) (wispPacket, error) {
	if len(msg) < wispHeaderLen {
		return wispPacket{}, errWispShortPacket
	}
	return wispPacket{Type: msg[0], Stream: binary.LittleEndian.Uint32(msg[1:5]), Payload: msg[wispHeaderLen:]}, nil
}

func encodeWispPacket(typ byte, stream uint32, payload []byte) []byte {
	out := make([]byte, wispHeaderLen+len(payload))
	out[0] = typ
	binary.LittleEndian.PutUint32(out[1:5], stream)
	copy(out[wispHeaderLen:], payload)
	return out
}

func wispContinuePacket(stream, credit uint32) []byte {
	var p [4]byte
	binary.LittleEndian.PutUint32(p[:], credit)
	return encodeWispPacket(wispContinue, stream, p[:])
}

func wispClosePacket(stream uint32, reason byte) []byte {
	return encodeWispPacket(wispClose, stream, []byte{reason})
}

// wispConnectInfo is a CONNECT payload: stream type (u8), port (u16, little-endian), then the host name without a
// length.
type wispConnectInfo struct {
	StreamType byte
	Port       uint16
	Host       string
}

func parseWispConnect(payload []byte) (wispConnectInfo, bool) {
	if len(payload) < 4 {
		return wispConnectInfo{}, false
	}
	return wispConnectInfo{StreamType: payload[0], Port: binary.LittleEndian.Uint16(payload[1:3]), Host: string(payload[3:])}, true
}
