package radar

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
)

const (
	maxHTTPProbeBytes = 32 * 1024
	maxBannerBytes    = 512
)

var (
	htmlTitleRe = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)
	htmlTagRe   = regexp.MustCompile(`(?s)<[^>]+>`)
)

var httpPortsSet = map[int]bool{
	80: true, 81: true, 82: true, 83: true, 631: true, 3000: true, 3001: true,
	5000: true, 5005: true, 6052: true, 7125: true, 7878: true, 8000: true,
	8001: true, 8008: true, 8060: true, 8080: true, 8081: true, 8082: true,
	8083: true, 8084: true, 8086: true, 8088: true, 8090: true, 8096: true,
	8123: true, 8200: true, 8384: true, 8880: true, 8888: true, 8989: true,
	9000: true, 9090: true, 9091: true, 9117: true, 9200: true, 9696: true,
	10000: true, 11434: true, 15672: true, 18080: true, 19999: true, 32400: true,
}

var tlsPortsSet = map[int]bool{
	443: true, 465: true, 636: true, 853: true, 993: true, 995: true, 1311: true,
	2083: true, 2087: true, 2376: true, 4443: true, 5001: true, 5006: true,
	5061: true, 5986: true, 6443: true, 6514: true, 7443: true, 8006: true,
	8007: true, 8009: true, 8043: true, 8443: true, 8444: true, 8883: true,
	8920: true, 9443: true, 10250: true, 55443: true,
}

// fingerprintPort enriches an open TCP port with safe, read-only protocol metadata
// and returns any passive security notes observed on that port.
func fingerprintPort(ctx context.Context, ipStr string, port *PortRecord) []SecurityNote {
	if port == nil || ctx.Err() != nil {
		return nil
	}
	var notes []SecurityNote
	p := port.Port

	switch {
	case p == 22 || p == 2222:
		if banner := grabPassiveBanner(ctx, ipStr, p, 900*time.Millisecond); banner != "" {
			port.Banner = banner
			port.Product, port.Version = parseSSHBanner(banner)
		}
	case p == 21:
		if banner := grabPassiveBanner(ctx, ipStr, p, 800*time.Millisecond); banner != "" {
			port.Banner = banner
			port.Product = "FTP"
		}
		notes = append(notes, SecurityNote{
			Code: "cleartext_ftp", Severity: "warning", Port: p,
			Title: "Unencrypted FTP service exposed",
			Detail: "FTP transmits credentials and data in cleartext. Prefer SFTP or FTPS.",
		})
	case p == 23:
		if banner := grabPassiveBanner(ctx, ipStr, p, 800*time.Millisecond); banner != "" {
			port.Banner = banner
		}
		notes = append(notes, SecurityNote{
			Code: "cleartext_telnet", Severity: "critical", Port: p,
			Title: "Telnet service exposed",
			Detail: "Telnet is unencrypted and insecure on modern networks. Switch to SSH if supported.",
		})
	case p == 5900 || p == 5901:
		if banner := grabPassiveBanner(ctx, ipStr, p, 800*time.Millisecond); banner != "" {
			port.Banner = banner
			if strings.HasPrefix(banner, "RFB ") {
				port.Product = "VNC/RFB"
				port.Version = strings.TrimPrefix(banner, "RFB ")
			}
		}
	case p == 554 || p == 8554:
		if banner := probeRTSP(ctx, ipStr, p); banner != "" {
			port.Banner = banner
			port.Product = "RTSP"
		}
	case p == 6379:
		if probeRedisNoAuth(ctx, ipStr, p) {
			port.Banner = "+PONG (no authentication)"
			port.Product = "Redis"
			notes = append(notes, SecurityNote{
				Code: "redis_no_auth", Severity: "critical", Port: p,
				Title: "Redis responds without authentication",
				Detail: "TCP/6379 answered PING without a password. Restrict binding or require auth.",
			})
		}
	case p == 1883:
		if probeMQTTAnonymous(ctx, ipStr, p) {
			port.Banner = "CONNACK accepted (anonymous)"
			port.Product = "MQTT"
			notes = append(notes, SecurityNote{
				Code: "mqtt_anonymous", Severity: "warning", Port: p,
				Title: "MQTT broker accepts anonymous connections",
				Detail: "TCP/1883 accepted an anonymous MQTT client handshake.",
			})
		}
	case tlsPortsSet[p]:
		if tlsInfo := probeTLS(ctx, ipStr, p); tlsInfo != nil {
			port.TLS = tlsInfo
			if tlsInfo.Expired {
				notes = append(notes, SecurityNote{
					Code: "tls_expired", Severity: "warning", Port: p,
					Title: "TLS certificate expired",
					Detail: fmt.Sprintf("Certificate CN=%s expired on %s.", tlsInfo.SubjectCN, tlsInfo.NotAfter.Format("2006-01-02")),
				})
			} else if tlsInfo.ExpiringSoon {
				notes = append(notes, SecurityNote{
					Code: "tls_expiring_soon", Severity: "info", Port: p,
					Title: "TLS certificate expiring soon",
					Detail: fmt.Sprintf("Certificate CN=%s expires on %s.", tlsInfo.SubjectCN, tlsInfo.NotAfter.Format("2006-01-02")),
				})
			}
		}
		if httpInfo := probeHTTP(ctx, ipStr, p, "https"); httpInfo != nil {
			port.HTTP = httpInfo
			if httpInfo.AppName != "" {
				port.Product = httpInfo.AppName
			} else if httpInfo.Server != "" {
				port.Product = httpInfo.Server
			}
		}
	case httpPortsSet[p]:
		if httpInfo := probeHTTP(ctx, ipStr, p, "http"); httpInfo != nil {
			port.HTTP = httpInfo
			if httpInfo.AppName != "" {
				port.Product = httpInfo.AppName
			} else if httpInfo.Server != "" {
				port.Product = httpInfo.Server
			}
		}
	default:
		if banner := grabPassiveBanner(ctx, ipStr, p, 450*time.Millisecond); banner != "" {
			port.Banner = banner
		}
	}
	return notes
}

func grabPassiveBanner(ctx context.Context, ipStr string, port int, timeout time.Duration) string {
	d := net.Dialer{Timeout: timeout}
	conn, err := d.DialContext(ctx, "tcp", net.JoinHostPort(ipStr, strconv.Itoa(port)))
	if err != nil {
		return ""
	}
	defer conn.Close()
	_ = conn.SetReadDeadline(time.Now().Add(timeout))
	buf := make([]byte, maxBannerBytes)
	n, _ := conn.Read(buf)
	if n <= 0 {
		return ""
	}
	return sanitizeText(string(buf[:n]), 180)
}

func parseSSHBanner(banner string) (product, version string) {
	// Example: "SSH-2.0-OpenSSH_9.6p1 Ubuntu-3ubuntu13"
	parts := strings.SplitN(banner, "-", 3)
	if len(parts) < 3 {
		return "SSH", ""
	}
	sw := parts[2]
	if idx := strings.IndexByte(sw, ' '); idx > 0 {
		sw = sw[:idx]
	}
	if prod, ver, ok := strings.Cut(sw, "_"); ok {
		return sanitizeText(prod, 40), sanitizeText(ver, 40)
	}
	return sanitizeText(sw, 40), ""
}

func probeRTSP(ctx context.Context, ipStr string, port int) string {
	d := net.Dialer{Timeout: 800 * time.Millisecond}
	conn, err := d.DialContext(ctx, "tcp", net.JoinHostPort(ipStr, strconv.Itoa(port)))
	if err != nil {
		return ""
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(900 * time.Millisecond))
	req := fmt.Sprintf("OPTIONS rtsp://%s:%d/ RTSP/1.0\r\nCSeq: 1\r\nUser-Agent: AuraGo-Radar\r\n\r\n", ipStr, port)
	if _, err := conn.Write([]byte(req)); err != nil {
		return ""
	}
	buf := make([]byte, 512)
	n, _ := conn.Read(buf)
	if n <= 0 {
		return ""
	}
	for _, line := range strings.Split(string(buf[:n]), "\n") {
		if strings.HasPrefix(strings.ToLower(strings.TrimSpace(line)), "server:") {
			return sanitizeText(strings.TrimSpace(line[len("server:"):]), 120)
		}
	}
	return sanitizeText(strings.Split(string(buf[:n]), "\n")[0], 120)
}

func probeRedisNoAuth(ctx context.Context, ipStr string, port int) bool {
	d := net.Dialer{Timeout: 700 * time.Millisecond}
	conn, err := d.DialContext(ctx, "tcp", net.JoinHostPort(ipStr, strconv.Itoa(port)))
	if err != nil {
		return false
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(700 * time.Millisecond))
	if _, err := conn.Write([]byte("*1\r\n$4\r\nPING\r\n")); err != nil {
		return false
	}
	buf := make([]byte, 64)
	n, _ := conn.Read(buf)
	return n >= 5 && strings.HasPrefix(string(buf[:n]), "+PONG")
}

func probeMQTTAnonymous(ctx context.Context, ipStr string, port int) bool {
	d := net.Dialer{Timeout: 800 * time.Millisecond}
	conn, err := d.DialContext(ctx, "tcp", net.JoinHostPort(ipStr, strconv.Itoa(port)))
	if err != nil {
		return false
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(800 * time.Millisecond))
	// Minimal MQTT 3.1.1 CONNECT packet with clean session and short client ID.
	pkt := []byte{
		0x10, 0x10, // CONNECT, remaining len 16
		0x00, 0x04, 'M', 'Q', 'T', 'T',
		0x04,       // Protocol level 4 (3.1.1)
		0x02,       // Clean session, no username/password
		0x00, 0x05, // Keep alive 5s
		0x00, 0x04, 'r', 'd', 'r', '1',
	}
	if _, err := conn.Write(pkt); err != nil {
		return false
	}
	resp := make([]byte, 4)
	n, err := io.ReadFull(conn, resp)
	// CONNACK = 0x20 0x02 <flags> <returnCode>; 0x00 means Connection Accepted.
	return err == nil && n == 4 && resp[0] == 0x20 && resp[1] == 0x02 && resp[3] == 0x00
}

// probeTLS gathers read-only certificate metadata without verifying trust chains.
func probeTLS(ctx context.Context, ipStr string, port int) *TLSInfo {
	dialer := &net.Dialer{Timeout: 1200 * time.Millisecond}
	tlsDialer := &tls.Dialer{
		NetDialer: dialer,
		Config: &tls.Config{
			InsecureSkipVerify: true, // Intentional: read-only LAN certificate metadata inspection.
			MinVersion:         tls.VersionTLS10,
		},
	}
	rawConn, err := tlsDialer.DialContext(ctx, "tcp", net.JoinHostPort(ipStr, strconv.Itoa(port)))
	if err != nil {
		return nil
	}
	conn, ok := rawConn.(*tls.Conn)
	if !ok {
		_ = rawConn.Close()
		return nil
	}
	defer conn.Close()
	if ctx.Err() != nil {
		return nil
	}
	state := conn.ConnectionState()
	info := &TLSInfo{
		Version:     tlsVersionName(state.Version),
		CipherSuite: tls.CipherSuiteName(state.CipherSuite),
	}
	if len(state.PeerCertificates) > 0 {
		cert := state.PeerCertificates[0]
		info.SubjectCN = sanitizeText(cert.Subject.CommonName, 128)
		issuer := cert.Issuer.CommonName
		if issuer == "" && len(cert.Issuer.Organization) > 0 {
			issuer = cert.Issuer.Organization[0]
		}
		info.Issuer = sanitizeText(issuer, 128)
		info.NotBefore = cert.NotBefore.UTC()
		info.NotAfter = cert.NotAfter.UTC()
		info.SelfSigned = cert.Subject.String() == cert.Issuer.String()
		now := time.Now()
		info.Expired = now.After(cert.NotAfter)
		info.ExpiringSoon = !info.Expired && cert.NotAfter.Sub(now) < 30*24*time.Hour
		for _, dnsName := range cert.DNSNames {
			if len(info.SANs) >= 24 {
				break
			}
			info.SANs = appendUniqueString(info.SANs, sanitizeText(dnsName, 128))
		}
		for _, ip := range cert.IPAddresses {
			if len(info.SANs) >= 24 {
				break
			}
			info.SANs = appendUniqueString(info.SANs, ip.String())
		}
	}
	return info
}

func tlsVersionName(v uint16) string {
	switch v {
	case tls.VersionTLS13:
		return "TLS 1.3"
	case tls.VersionTLS12:
		return "TLS 1.2"
	case tls.VersionTLS11:
		return "TLS 1.1"
	case tls.VersionTLS10:
		return "TLS 1.0"
	default:
		return ""
	}
}

// probeHTTP fetches at most 32 KiB from the single target LAN IP without following redirects.
func probeHTTP(ctx context.Context, ipStr string, port int, scheme string) *HTTPInfo {
	cctx, cancel := context.WithTimeout(ctx, 1800*time.Millisecond)
	defer cancel()

	client := &http.Client{
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		},
		Transport: &http.Transport{
			DialContext: (&net.Dialer{Timeout: 1000 * time.Millisecond}).DialContext,
			TLSClientConfig: &tls.Config{
				InsecureSkipVerify: true, // Read-only LAN web banner inspection.
			},
			DisableKeepAlives: true,
		},
	}
	urlStr := fmt.Sprintf("%s://%s/", scheme, net.JoinHostPort(ipStr, strconv.Itoa(port)))
	req, err := http.NewRequestWithContext(cctx, http.MethodGet, urlStr, nil)
	if err != nil {
		return nil
	}
	req.Header.Set("User-Agent", "AuraGo-Radar/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()

	bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, maxHTTPProbeBytes))
	body := string(bodyBytes)

	info := &HTTPInfo{
		Scheme:           scheme,
		StatusCode:       resp.StatusCode,
		Server:           sanitizeText(resp.Header.Get("Server"), 96),
		PoweredBy:        sanitizeText(resp.Header.Get("X-Powered-By"), 64),
		RedirectLocation: sanitizeText(resp.Header.Get("Location"), 160),
	}
	if m := htmlTitleRe.FindStringSubmatch(body); len(m) == 2 {
		stripped := htmlTagRe.ReplaceAllString(m[1], " ")
		info.Title = sanitizeText(stripped, 128)
	}
	info.AppName = matchHTTPAppFingerprint(port, info, strings.ToLower(body))
	return info
}

func matchHTTPAppFingerprint(port int, info *HTTPInfo, bodyLower string) string {
	haystack := strings.ToLower(info.Title + " " + info.Server + " " + info.RedirectLocation)
	switch {
	case port == 8006 || strings.Contains(haystack, "proxmox virtual environment"):
		return "Proxmox VE"
	case port == 8007 || strings.Contains(haystack, "proxmox backup server"):
		return "Proxmox BS"
	case port == 8123 || strings.Contains(haystack, "home assistant"):
		return "Home Assistant"
	case strings.Contains(haystack, "synology") || strings.Contains(bodyLower, "synology"):
		return "Synology DSM"
	case strings.Contains(haystack, "truenas"):
		return "TrueNAS"
	case strings.Contains(haystack, "portainer") || port == 9000 && strings.Contains(bodyLower, "portainer"):
		return "Portainer"
	case strings.Contains(haystack, "pi-hole") || strings.Contains(haystack, "pihole"):
		return "Pi-hole"
	case strings.Contains(haystack, "adguard home"):
		return "AdGuard Home"
	case strings.Contains(haystack, "opnsense"):
		return "OPNsense"
	case strings.Contains(haystack, "pfsense"):
		return "pfSense"
	case strings.Contains(haystack, "fritz!box") || strings.Contains(bodyLower, "fritz!box"):
		return "FRITZ!OS"
	case strings.Contains(haystack, "unifi"):
		return "UniFi Network"
	case strings.Contains(haystack, "grafana"):
		return "Grafana"
	case strings.Contains(haystack, "jellyfin") || port == 8096:
		return "Jellyfin"
	case strings.Contains(haystack, "plex") || port == 32400:
		return "Plex"
	case strings.Contains(haystack, "emby"):
		return "Emby"
	case strings.Contains(haystack, "octoprint"):
		return "OctoPrint"
	case strings.Contains(haystack, "mainsail"):
		return "Mainsail"
	case strings.Contains(haystack, "fluidd"):
		return "Fluidd"
	case strings.Contains(haystack, "esphome"):
		return "ESPHome"
	case strings.Contains(haystack, "tasmota"):
		return "Tasmota"
	case strings.Contains(haystack, "shelly"):
		return "Shelly"
	case strings.Contains(haystack, "openwrt") || strings.Contains(haystack, "luci"):
		return "OpenWrt"
	case strings.Contains(haystack, "cups") || port == 631:
		return "CUPS"
	case strings.Contains(haystack, "cockpit"):
		return "Cockpit"
	case strings.Contains(haystack, "aurago"):
		return "AuraGo"
	case strings.Contains(haystack, "traefik"):
		return "Traefik"
	case strings.Contains(haystack, "caddy"):
		return "Caddy"
	case strings.Contains(haystack, "qnap"):
		return "QNAP QTS"
	case strings.Contains(haystack, "mikrotik") || strings.Contains(haystack, "routeros"):
		return "MikroTik RouterOS"
	case strings.Contains(haystack, "uptime kuma"):
		return "Uptime Kuma"
	case strings.Contains(haystack, "nextcloud"):
		return "Nextcloud"
	case strings.Contains(haystack, "gitea"):
		return "Gitea"
	case strings.Contains(haystack, "immich"):
		return "Immich"
	case strings.Contains(haystack, "ollama"):
		return "Ollama"
	}
	return ""
}

// probeSMBNTLM performs an unauthenticated SMB2 Negotiate + anonymous NTLMSSP Type-1
// handshake on TCP/445 to read TargetInfo AV pairs (computer name, domain, OS version).
func probeSMBNTLM(ctx context.Context, ipStr string, timeout time.Duration) *SMBInfo {
	if timeout <= 0 {
		timeout = 1500 * time.Millisecond
	}
	d := net.Dialer{Timeout: timeout}
	conn, err := d.DialContext(ctx, "tcp", net.JoinHostPort(ipStr, "445"))
	if err != nil {
		return nil
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(timeout))

	// Step 1: SMB2 NEGOTIATE request (dialects 2.0.2, 2.1, 3.0, 3.1.1).
	negBody := make([]byte, 36+8)
	binary.LittleEndian.PutUint16(negBody[0:2], 36) // StructureSize
	binary.LittleEndian.PutUint16(negBody[2:4], 4)  // DialectCount
	binary.LittleEndian.PutUint16(negBody[4:6], 1)  // SecurityMode: signing enabled
	binary.LittleEndian.PutUint16(negBody[36:38], 0x0202)
	binary.LittleEndian.PutUint16(negBody[38:40], 0x0210)
	binary.LittleEndian.PutUint16(negBody[40:42], 0x0300)
	binary.LittleEndian.PutUint16(negBody[42:44], 0x0311)

	if err := writeSMB2Frame(conn, 0x0000, 0, negBody); err != nil {
		return nil
	}
	negResp, err := readSMB2Frame(conn)
	if err != nil || len(negResp) < 64+8 {
		return nil
	}
	dialect := binary.LittleEndian.Uint16(negResp[64+4 : 64+6])
	dialectStr := fmt.Sprintf("SMB %d.%d", dialect>>8, (dialect>>4)&0x0f)

	// Step 2: SMB2 SESSION_SETUP with minimal SPNEGO-wrapped NTLMSSP_NEGOTIATE (Type 1).
	ntlmType1 := []byte{
		'N', 'T', 'L', 'M', 'S', 'S', 'P', 0x00,
		0x01, 0x00, 0x00, 0x00, // MessageType = 1
		0x97, 0x82, 0x08, 0xe2, // NegotiateFlags
		0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // Domain
		0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // Workstation
	}
	spnego := wrapNTLMSPNEGO(ntlmType1)
	setupBody := make([]byte, 24+len(spnego))
	binary.LittleEndian.PutUint16(setupBody[0:2], 25) // StructureSize
	binary.LittleEndian.PutUint16(setupBody[4:6], 1)  // SecurityMode
	binary.LittleEndian.PutUint16(setupBody[12:14], uint16(64+24))
	binary.LittleEndian.PutUint16(setupBody[14:16], uint16(len(spnego)))
	copy(setupBody[24:], spnego)

	if err := writeSMB2Frame(conn, 0x0001, 1, setupBody); err != nil {
		return &SMBInfo{Dialect: dialectStr}
	}
	setupResp, err := readSMB2Frame(conn)
	if err != nil {
		return &SMBInfo{Dialect: dialectStr}
	}
	info := parseNTLMType2(setupResp)
	if info == nil {
		info = &SMBInfo{}
	}
	info.Dialect = dialectStr
	return info
}

func writeSMB2Frame(w io.Writer, command uint16, msgID uint64, body []byte) error {
	hdr := make([]byte, 64)
	copy(hdr[0:4], []byte{0xfe, 'S', 'M', 'B'})
	binary.LittleEndian.PutUint16(hdr[4:6], 64)
	binary.LittleEndian.PutUint16(hdr[12:14], command)
	binary.LittleEndian.PutUint16(hdr[14:16], 1) // Credits
	binary.LittleEndian.PutUint64(hdr[24:32], msgID)
	payloadLen := len(hdr) + len(body)
	frame := make([]byte, 4+payloadLen)
	frame[1] = byte(payloadLen >> 16)
	frame[2] = byte(payloadLen >> 8)
	frame[3] = byte(payloadLen)
	copy(frame[4:], hdr)
	copy(frame[4+64:], body)
	_, err := w.Write(frame)
	return err
}

func readSMB2Frame(r io.Reader) ([]byte, error) {
	var lenBuf [4]byte
	if _, err := io.ReadFull(r, lenBuf[:]); err != nil {
		return nil, err
	}
	n := int(lenBuf[1])<<16 | int(lenBuf[2])<<8 | int(lenBuf[3])
	if n < 64 || n > 16384 {
		return nil, errors.New("invalid SMB2 frame length")
	}
	buf := make([]byte, n)
	if _, err := io.ReadFull(r, buf); err != nil {
		return nil, err
	}
	if !bytes.Equal(buf[0:4], []byte{0xfe, 'S', 'M', 'B'}) {
		return nil, errors.New("not an SMB2 response")
	}
	return buf, nil
}

func wrapNTLMSPNEGO(ntlm []byte) []byte {
	// Minimal ASN.1 SPNEGO NegTokenInit carrying the NTLMSSP OID 1.3.6.1.4.1.311.2.2.10.
	oid := []byte{0x06, 0x0a, 0x2b, 0x06, 0x01, 0x04, 0x01, 0x82, 0x37, 0x02, 0x02, 0x0a}
	mechTypes := asn1Wrap(0xa0, asn1Wrap(0x30, oid))
	mechToken := asn1Wrap(0xa2, asn1Wrap(0x04, ntlm))
	negInit := asn1Wrap(0xa0, asn1Wrap(0x30, append(mechTypes, mechToken...)))
	spnegoOID := []byte{0x06, 0x06, 0x2b, 0x06, 0x01, 0x05, 0x05, 0x02}
	return asn1Wrap(0x60, append(spnegoOID, negInit...))
}

func asn1Wrap(tag byte, content []byte) []byte {
	var lenBytes []byte
	l := len(content)
	switch {
	case l < 128:
		lenBytes = []byte{byte(l)}
	case l < 256:
		lenBytes = []byte{0x81, byte(l)}
	default:
		lenBytes = []byte{0x82, byte(l >> 8), byte(l)}
	}
	out := make([]byte, 0, 1+len(lenBytes)+l)
	out = append(out, tag)
	out = append(out, lenBytes...)
	out = append(out, content...)
	return out
}

func parseNTLMType2(data []byte) *SMBInfo {
	sig := []byte{'N', 'T', 'L', 'M', 'S', 'S', 'P', 0x00, 0x02, 0x00, 0x00, 0x00}
	idx := bytes.Index(data, sig)
	if idx < 0 {
		return nil
	}
	msg := data[idx:]
	if len(msg) < 48 {
		return nil
	}
	targetInfoLen := int(binary.LittleEndian.Uint16(msg[40:42]))
	targetInfoOff := int(binary.LittleEndian.Uint32(msg[44:48]))
	info := &SMBInfo{}
	if len(msg) >= 56 && targetInfoOff >= 56 {
		major := msg[48]
		minor := msg[49]
		build := binary.LittleEndian.Uint16(msg[50:52])
		if major > 0 {
			info.OSVersion = fmt.Sprintf("Windows %d.%d (Build %d)", major, minor, build)
		}
	}
	if targetInfoOff <= len(msg) && targetInfoLen > 0 && targetInfoOff+targetInfoLen <= len(msg) {
		av := msg[targetInfoOff : targetInfoOff+targetInfoLen]
		pos := 0
		for pos+4 <= len(av) {
			avID := binary.LittleEndian.Uint16(av[pos : pos+2])
			avLen := int(binary.LittleEndian.Uint16(av[pos+2 : pos+4]))
			pos += 4
			if avID == 0 || pos+avLen > len(av) {
				break
			}
			val := decodeUTF16LE(av[pos : pos+avLen])
			pos += avLen
			switch avID {
			case 1:
				info.ComputerName = sanitizeText(val, 96)
			case 2:
				info.DomainName = sanitizeText(val, 96)
			case 3:
				info.DNSComputer = sanitizeText(val, 128)
			case 4:
				info.DNSDomain = sanitizeText(val, 128)
			}
		}
	}
	if info.ComputerName == "" && info.DNSComputer == "" && info.DomainName == "" && info.OSVersion == "" {
		return nil
	}
	return info
}

func decodeUTF16LE(b []byte) string {
	if len(b) < 2 {
		return ""
	}
	u16 := make([]uint16, len(b)/2)
	for i := range u16 {
		u16[i] = binary.LittleEndian.Uint16(b[i*2 : i*2+2])
	}
	return string(utf16.Decode(u16))
}
