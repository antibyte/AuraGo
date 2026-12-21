package radar

import (
	"bytes"
	"context"
	"encoding/binary"
	"fmt"
	"net"
	"regexp"
	"strconv"
	"strings"
	"time"

	ber "github.com/go-asn1-ber/asn1-ber"
)

// probeNetBIOS sends an RFC 1002 Node Status Request (NBSTAT) to UDP/137.
func probeNetBIOS(ctx context.Context, ipStr string, timeout time.Duration) *NetBIOSInfo {
	if timeout <= 0 {
		timeout = 700 * time.Millisecond
	}
	d := net.Dialer{Timeout: timeout}
	conn, err := d.DialContext(ctx, "udp4", net.JoinHostPort(ipStr, "137"))
	if err != nil {
		return nil
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(timeout))

	// Standard 50-byte NBSTAT wildcard query ("*" encoded in NetBIOS first-level encoding).
	pkt := make([]byte, 50)
	pkt[0], pkt[1] = 0x82, 0x28 // Transaction ID
	pkt[2], pkt[3] = 0x00, 0x00 // Flags
	pkt[4], pkt[5] = 0x00, 0x01 // Questions = 1
	pkt[12] = 0x20              // Name length = 32
	pkt[13], pkt[14] = 'C', 'K' // '*' -> 0x2A -> ('A'+2, 'A'+10) = "CK"
	for i := 15; i < 45; i++ {
		pkt[i] = 'A' // 0x00 padded
	}
	pkt[45] = 0x00
	pkt[46], pkt[47] = 0x00, 0x21 // Type = NBSTAT
	pkt[48], pkt[49] = 0x00, 0x01 // Class = IN

	if _, err := conn.Write(pkt); err != nil {
		return nil
	}
	buf := make([]byte, 2048)
	n, err := conn.Read(buf)
	if err != nil || n < 57 {
		return nil
	}
	return parseNetBIOSResponse(buf[:n])
}

func parseNetBIOSResponse(data []byte) *NetBIOSInfo {
	// Skip 12-byte header, then skip echoed question name + type(2) + class(2) + TTL(4) + rdlen(2)
	idx := 12
	for idx < len(data) {
		l := int(data[idx])
		idx++
		if l == 0 {
			break
		}
		if l&0xc0 == 0xc0 {
			idx++
			break
		}
		idx += l
	}
	idx += 10 // type(2)+class(2)+ttl(4)+rdlen(2)
	if idx >= len(data) {
		return nil
	}
	numNames := int(data[idx])
	idx++
	if numNames <= 0 || numNames > 64 || idx+numNames*18 > len(data) {
		return nil
	}
	info := &NetBIOSInfo{}
	for i := 0; i < numNames; i++ {
		entry := data[idx : idx+18]
		idx += 18
		name := sanitizeText(string(bytes.TrimRight(entry[:15], " \x00")), 32)
		suffix := entry[15]
		flags := binary.BigEndian.Uint16(entry[16:18])
		isGroup := (flags & 0x8000) != 0
		if name == "" {
			continue
		}
		info.Names = appendUniqueString(info.Names, fmt.Sprintf("%s<%02X>", name, suffix))
		if !isGroup && (suffix == 0x00 || suffix == 0x20) && info.Name == "" {
			info.Name = name
		}
		if isGroup && suffix == 0x00 && info.Workgroup == "" {
			info.Workgroup = name
		}
	}
	if idx+6 <= len(data) {
		mac := fmt.Sprintf("%02X:%02X:%02X:%02X:%02X:%02X", data[idx], data[idx+1], data[idx+2], data[idx+3], data[idx+4], data[idx+5])
		info.MAC = normalizeMAC(mac)
	}
	if info.Name == "" && info.Workgroup == "" && info.MAC == "" {
		return nil
	}
	return info
}

// probeNTP queries UDP/123 with a minimal NTPv3 client request to read stratum/version.
func probeNTP(ctx context.Context, ipStr string, timeout time.Duration) *NTPInfo {
	if timeout <= 0 {
		timeout = 600 * time.Millisecond
	}
	d := net.Dialer{Timeout: timeout}
	conn, err := d.DialContext(ctx, "udp4", net.JoinHostPort(ipStr, "123"))
	if err != nil {
		return nil
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(timeout))
	req := make([]byte, 48)
	req[0] = 0x1b // LI=0, VN=3, Mode=3 (client)
	if _, err := conn.Write(req); err != nil {
		return nil
	}
	resp := make([]byte, 64)
	n, err := conn.Read(resp)
	if err != nil || n < 48 {
		return nil
	}
	vn := int((resp[0] >> 3) & 0x07)
	mode := int(resp[0] & 0x07)
	if mode != 4 && mode != 5 {
		return nil
	}
	stratum := int(resp[1])
	refID := ""
	if stratum <= 1 {
		refID = sanitizeText(string(bytes.TrimRight(resp[12:16], "\x00 ")), 8)
	} else {
		refID = net.IP(resp[12:16]).String()
	}
	return &NTPInfo{Stratum: stratum, Version: vn, RefID: refID}
}

var (
	wsdTypesRe  = regexp.MustCompile(`(?is)<[^>]*Types[^>]*>([^<]+)</`)
	wsdXAddrsRe = regexp.MustCompile(`(?is)<[^>]*XAddrs[^>]*>([^<]+)</`)
)

// probeWSDiscoveryUnicast sends a SOAP WS-Discovery Probe to UDP/3702 (ONVIF/WSD).
func probeWSDiscoveryUnicast(ctx context.Context, ipStr string, timeout time.Duration) *WSDInfo {
	if timeout <= 0 {
		timeout = 700 * time.Millisecond
	}
	d := net.Dialer{Timeout: timeout}
	conn, err := d.DialContext(ctx, "udp4", net.JoinHostPort(ipStr, "3702"))
	if err != nil {
		return nil
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(timeout))

	probe := `<?xml version="1.0" encoding="utf-8"?><e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope" xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery"><e:Header><w:MessageID>uuid:84ede3de-7dec-11d0-c360-f01234567890</w:MessageID><w:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To><w:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action></e:Header><e:Body><d:Probe/></e:Body></e:Envelope>`
	if _, err := conn.Write([]byte(probe)); err != nil {
		return nil
	}
	buf := make([]byte, 8192)
	n, err := conn.Read(buf)
	if err != nil || n == 0 {
		return nil
	}
	body := string(buf[:n])
	info := &WSDInfo{}
	if m := wsdTypesRe.FindStringSubmatch(body); len(m) == 2 {
		for _, tok := range strings.Fields(m[1]) {
			if len(info.Types) < 12 {
				info.Types = appendUniqueString(info.Types, sanitizeText(tok, 80))
			}
		}
	}
	if m := wsdXAddrsRe.FindStringSubmatch(body); len(m) == 2 {
		for _, tok := range strings.Fields(m[1]) {
			if len(info.XAddrs) < 8 {
				info.XAddrs = appendUniqueString(info.XAddrs, sanitizeText(tok, 160))
			}
		}
	}
	if len(info.Types) == 0 && len(info.XAddrs) == 0 {
		return nil
	}
	return info
}

// probeSNMP sends an opt-in read-only SNMPv2c GET for MIB-II system scalars using community "public".
func probeSNMP(ctx context.Context, ipStr string, timeout time.Duration) *SNMPInfo {
	if timeout <= 0 {
		timeout = 900 * time.Millisecond
	}
	pkt := buildSNMPv2GetPacket("public", [][]int{
		{1, 3, 6, 1, 2, 1, 1, 1, 0}, // sysDescr
		{1, 3, 6, 1, 2, 1, 1, 2, 0}, // sysObjectID
		{1, 3, 6, 1, 2, 1, 1, 3, 0}, // sysUpTime
		{1, 3, 6, 1, 2, 1, 1, 5, 0}, // sysName
	})
	d := net.Dialer{Timeout: timeout}
	conn, err := d.DialContext(ctx, "udp4", net.JoinHostPort(ipStr, "161"))
	if err != nil {
		return nil
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(timeout))
	if _, err := conn.Write(pkt); err != nil {
		return nil
	}
	buf := make([]byte, 4096)
	n, err := conn.Read(buf)
	if err != nil || n == 0 {
		return nil
	}
	return parseSNMPResponse(buf[:n])
}

func buildSNMPv2GetPacket(community string, oids [][]int) []byte {
	msg := ber.Encode(ber.ClassUniversal, ber.TypeConstructed, ber.TagSequence, nil, "SNMPMessage")
	msg.AppendChild(ber.NewInteger(ber.ClassUniversal, ber.TypePrimitive, ber.TagInteger, int64(1), "version")) // v2c
	msg.AppendChild(ber.NewString(ber.ClassUniversal, ber.TypePrimitive, ber.TagOctetString, community, "community"))

	pdu := ber.Encode(ber.ClassContext, ber.TypeConstructed, 0, nil, "GetRequest")
	pdu.AppendChild(ber.NewInteger(ber.ClassUniversal, ber.TypePrimitive, ber.TagInteger, int64(1), "request-id"))
	pdu.AppendChild(ber.NewInteger(ber.ClassUniversal, ber.TypePrimitive, ber.TagInteger, int64(0), "error-status"))
	pdu.AppendChild(ber.NewInteger(ber.ClassUniversal, ber.TypePrimitive, ber.TagInteger, int64(0), "error-index"))

	vbList := ber.Encode(ber.ClassUniversal, ber.TypeConstructed, ber.TagSequence, nil, "varbinds")
	for _, oid := range oids {
		vb := ber.Encode(ber.ClassUniversal, ber.TypeConstructed, ber.TagSequence, nil, "varbind")
		oidPkt := ber.Encode(ber.ClassUniversal, ber.TypePrimitive, ber.TagObjectIdentifier, nil, "oid")
		oidPkt.Data.Write(encodeOIDBytes(oid))
		vb.AppendChild(oidPkt)
		vb.AppendChild(ber.Encode(ber.ClassUniversal, ber.TypePrimitive, ber.TagNULL, nil, "null"))
		vbList.AppendChild(vb)
	}
	pdu.AppendChild(vbList)
	msg.AppendChild(pdu)
	return msg.Bytes()
}

func encodeOIDBytes(oid []int) []byte {
	if len(oid) < 2 {
		return nil
	}
	var out bytes.Buffer
	out.WriteByte(byte(oid[0]*40 + oid[1]))
	for _, sub := range oid[2:] {
		if sub < 128 {
			out.WriteByte(byte(sub))
			continue
		}
		var tmp [8]byte
		pos := len(tmp)
		for v := sub; v > 0; v >>= 7 {
			pos--
			tmp[pos] = byte(v & 0x7f)
			if pos < len(tmp)-1 {
				tmp[pos] |= 0x80
			}
		}
		out.Write(tmp[pos:])
	}
	return out.Bytes()
}

func parseSNMPResponse(raw []byte) *SNMPInfo {
	pkt, err := ber.DecodePacketErr(raw)
	if err != nil || len(pkt.Children) < 3 {
		return nil
	}
	pdu := pkt.Children[2]
	if len(pdu.Children) < 4 {
		return nil
	}
	vbList := pdu.Children[3]
	info := &SNMPInfo{}
	for _, vb := range vbList.Children {
		if len(vb.Children) < 2 {
			continue
		}
		oid := decodeOIDString(vb.Children[0].ByteValue)
		valPkt := vb.Children[1]
		switch oid {
		case "1.3.6.1.2.1.1.1.0":
			info.SysDescr = sanitizeText(string(valPkt.ByteValue), 240)
		case "1.3.6.1.2.1.1.2.0":
			info.SysObjectID = decodeOIDString(valPkt.ByteValue)
		case "1.3.6.1.2.1.1.3.0":
			var ticks uint64
			var ok bool
			if v, isInt := valPkt.Value.(int64); isInt && v > 0 {
				ticks, ok = uint64(v), true
			} else if v, isUint := valPkt.Value.(uint64); isUint && v > 0 {
				ticks, ok = v, true
			} else {
				// SNMP TimeTicks is ClassApplication Tag 3; asn1-ber exposes raw big-endian bytes.
				rawTicks := valPkt.ByteValue
				if len(rawTicks) == 0 && valPkt.Data != nil {
					rawTicks = valPkt.Data.Bytes()
				}
				if len(rawTicks) > 0 && len(rawTicks) <= 8 {
					for _, b := range rawTicks {
						ticks = (ticks << 8) | uint64(b)
					}
					ok = ticks > 0
				}
			}
			if ok {
				info.SysUpTime = (time.Duration(ticks) * 10 * time.Millisecond).String()
			}
		case "1.3.6.1.2.1.1.5.0":
			info.SysName = sanitizeText(string(valPkt.ByteValue), 128)
		}
	}
	if info.SysDescr == "" && info.SysName == "" && info.SysObjectID == "" && info.SysUpTime == "" {
		return nil
	}
	return info
}

func decodeOIDString(b []byte) string {
	if len(b) == 0 {
		return ""
	}
	first := int(b[0])
	parts := []string{strconv.Itoa(first / 40), strconv.Itoa(first % 40)}
	var cur int
	for _, v := range b[1:] {
		cur = (cur << 7) | int(v&0x7f)
		if v&0x80 == 0 {
			parts = append(parts, strconv.Itoa(cur))
			cur = 0
		}
	}
	return strings.Join(parts, ".")
}
