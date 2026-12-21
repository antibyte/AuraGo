package radar

import (
	"bufio"
	"bytes"
	"context"
	"net"
	"net/netip"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/miekg/dns"
	"golang.org/x/net/ipv4"
)

const (
	mdnsMulticastAddr = "224.0.0.251:5353"
	mdnsServiceEnum   = "_services._dns-sd._udp.local."
)

var commonMDNSServices = []string{
	"_http._tcp.local.",
	"_https._tcp.local.",
	"_ssh._tcp.local.",
	"_sftp-ssh._tcp.local.",
	"_smb._tcp.local.",
	"_afpovertcp._tcp.local.",
	"_airplay._tcp.local.",
	"_raop._tcp.local.",
	"_googlecast._tcp.local.",
	"_hap._tcp.local.",
	"_ipp._tcp.local.",
	"_ipps._tcp.local.",
	"_printer._tcp.local.",
	"_pdl-datastream._tcp.local.",
	"_esphomelib._tcp.local.",
	"_home-assistant._tcp.local.",
	"_mqtt._tcp.local.",
	"_spotify-connect._tcp.local.",
	"_sonos._tcp.local.",
	"_workstation._tcp.local.",
	"_device-info._tcp.local.",
	"_companion-link._tcp.local.",
	"_matter._tcp.local.",
	"_matterc._tcp.local.",
	"_rtsp._tcp.local.",
	"_octoprint._tcp.local.",
	"_rfb._tcp.local.",
	"_rdp._tcp.local.",
	"_nvstream_dbd._tcp.local.",
}

// MDNSHostDiscovery groups resolved mDNS services and addresses keyed by IPv4/IPv6 string.
type MDNSHostDiscovery struct {
	Host     string
	IPs      []string
	Services []MDNSServiceRecord
}

// DiscoverMDNS runs full LAN Avahi/mDNS discovery and returns discovered hosts keyed by IP.
func DiscoverMDNS(ctx context.Context, timeout time.Duration, ifaceName string) map[string]*MDNSHostDiscovery {
	if timeout <= 0 {
		timeout = 3 * time.Second
	}
	cctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	// Prefer avahi-browse on Linux hosts running Avahi to avoid SO_REUSEPORT packet loss.
	if _, err := exec.LookPath("avahi-browse"); err == nil {
		if out, err := runBoundedCommand(cctx, "avahi-browse", "-artp"); err == nil && len(out) > 0 {
			if parsed := ParseAvahiBrowseOutput(string(out)); len(parsed) > 0 {
				return parsed
			}
		}
	}
	return discoverMDNSNative(cctx, ifaceName)
}

// ParseAvahiBrowseOutput parses machine-readable output from `avahi-browse -artp`.
func ParseAvahiBrowseOutput(content string) map[string]*MDNSHostDiscovery {
	byIP := make(map[string]*MDNSHostDiscovery)
	seenSvc := make(map[string]struct{})

	scanner := bufio.NewScanner(bytes.NewBufferString(content))
	scanner.Buffer(make([]byte, 32*1024), 512*1024)
	for scanner.Scan() {
		line := scanner.Text()
		if !strings.HasPrefix(line, "=") {
			continue
		}
		fields := strings.Split(line, ";")
		if len(fields) < 10 {
			continue
		}
		instance := sanitizeText(unescapeAvahi(fields[3]), 128)
		svcType := sanitizeText(fields[4], 96)
		domain := sanitizeText(fields[5], 64)
		host := strings.TrimSuffix(sanitizeText(fields[6], 128), ".")
		ipStr := strings.TrimSpace(fields[7])
		port, _ := strconv.Atoi(fields[8])
		txtMap := parseAvahiTXTMap(fields[9])

		addr, err := netip.ParseAddr(ipStr)
		if err != nil {
			continue
		}
		ipClean := addr.Unmap().WithZone("").String()
		rec, ok := byIP[ipClean]
		if !ok {
			rec = &MDNSHostDiscovery{Host: host}
			byIP[ipClean] = rec
		}
		if rec.Host == "" && host != "" {
			rec.Host = host
		}
		rec.IPs = appendUniqueString(rec.IPs, ipClean)
		key := ipClean + "|" + instance + "|" + svcType + "|" + strconv.Itoa(port)
		if _, dup := seenSvc[key]; !dup {
			seenSvc[key] = struct{}{}
			rec.Services = append(rec.Services, MDNSServiceRecord{
				Instance:    instance,
				ServiceType: svcType,
				Domain:      domain,
				Host:        host,
				Port:        port,
				TXT:         txtMap,
			})
		}
	}
	return byIP
}

func unescapeAvahi(s string) string {
	if !strings.ContainsRune(s, '\\') {
		return s
	}
	var b strings.Builder
	b.Grow(len(s))
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+3 < len(s) && isDigit(s[i+1]) && isDigit(s[i+2]) && isDigit(s[i+3]) {
			val, err := strconv.Atoi(s[i+1 : i+4])
			if err == nil && val >= 0 && val <= 255 {
				b.WriteByte(byte(val))
				i += 3
				continue
			}
		}
		b.WriteByte(s[i])
	}
	return b.String()
}

func isDigit(b byte) bool { return b >= '0' && b <= '9' }

func parseAvahiTXTMap(raw string) map[string]string {
	var parts []string
	var cur strings.Builder
	inQuote := false
	for i := 0; i < len(raw); i++ {
		c := raw[i]
		switch {
		case c == '"' && !inQuote:
			inQuote = true
		case c == '"' && inQuote:
			inQuote = false
			parts = append(parts, cur.String())
			cur.Reset()
		case inQuote:
			cur.WriteByte(c)
		}
	}
	if len(parts) == 0 {
		return nil
	}
	return txtSliceToMap(parts)
}

func txtSliceToMap(parts []string) map[string]string {
	out := make(map[string]string)
	for _, item := range parts {
		if len(out) >= 24 {
			break
		}
		item = sanitizeText(item, 160)
		if item == "" {
			continue
		}
		k, v, ok := strings.Cut(item, "=")
		if !ok {
			out[sanitizeText(item, 48)] = ""
			continue
		}
		k = sanitizeText(k, 48)
		if k != "" {
			out[k] = sanitizeText(v, 128)
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func discoverMDNSNative(ctx context.Context, ifaceName string) map[string]*MDNSHostDiscovery {
	var iface *net.Interface
	if ifaceName != "" {
		if found, err := net.InterfaceByName(ifaceName); err == nil {
			iface = found
		}
	}
	group, err := net.ResolveUDPAddr("udp4", mdnsMulticastAddr)
	if err != nil {
		return nil
	}
	mcastConn, err := net.ListenMulticastUDP("udp4", iface, group)
	if err != nil && iface != nil {
		mcastConn, err = net.ListenMulticastUDP("udp4", nil, group)
	}
	if err != nil {
		return nil
	}
	defer mcastConn.Close()

	pConn := ipv4.NewPacketConn(mcastConn)
	if iface != nil {
		_ = pConn.SetMulticastInterface(iface)
	}
	_ = pConn.SetMulticastTTL(255)
	_ = pConn.SetMulticastLoopback(false)

	ucastConn, _ := net.ListenPacket("udp4", ":0")
	if ucastConn != nil {
		defer ucastConn.Close()
		up := ipv4.NewPacketConn(ucastConn)
		if iface != nil {
			_ = up.SetMulticastInterface(iface)
		}
		_ = up.SetMulticastTTL(255)
	}

	deadline, ok := ctx.Deadline()
	if !ok {
		deadline = time.Now().Add(3 * time.Second)
	}
	_ = mcastConn.SetDeadline(deadline)
	if ucastConn != nil {
		_ = ucastConn.SetDeadline(deadline)
	}
	stop := context.AfterFunc(ctx, func() {
		_ = mcastConn.Close()
		if ucastConn != nil {
			_ = ucastConn.Close()
		}
	})
	defer stop()

	var wg sync.WaitGroup
	// Build queries: DNS-SD service enumeration plus curated homelab service types.
	queryTypes := append([]string{mdnsServiceEnum}, commonMDNSServices...)
	wg.Add(1)
	go func() {
		defer wg.Done()
		for _, svc := range queryTypes {
			if ctx.Err() != nil {
				return
			}
			msg := new(dns.Msg)
			msg.SetQuestion(dns.Fqdn(svc), dns.TypePTR)
			msg.RecursionDesired = false
			raw, err := msg.Pack()
			if err != nil {
				continue
			}
			_, _ = mcastConn.WriteTo(raw, group)
			if ucastConn != nil {
				_, _ = ucastConn.WriteTo(raw, group)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(25 * time.Millisecond):
			}
		}
	}()

	type rawInstance struct {
		name    string
		svcType string
		host    string
		port    int
		txts    []string
	}
	var mu sync.Mutex
	instances := make(map[string]*rawInstance)
	hostIPs := make(map[string][]string)

	handlePacket := func(data []byte, peer net.Addr) {
		var msg dns.Msg
		if err := msg.Unpack(data); err != nil {
			return
		}
		peerIP := ""
		if ua, ok := peer.(*net.UDPAddr); ok && ua.IP != nil {
			if a, ok := netip.AddrFromSlice(ua.IP); ok {
				peerIP = a.Unmap().String()
			}
		}
		mu.Lock()
		defer mu.Unlock()
		all := append(append([]dns.RR(nil), msg.Answer...), msg.Extra...)
		for _, rr := range all {
			switch r := rr.(type) {
			case *dns.PTR:
				if strings.EqualFold(r.Hdr.Name, mdnsServiceEnum) {
					continue
				}
				inst := strings.TrimSuffix(r.Ptr, ".")
				if inst == "" {
					continue
				}
				ri, ok := instances[inst]
				if !ok {
					ri = &rawInstance{
						name:    inst,
						svcType: strings.TrimSuffix(strings.TrimSuffix(strings.TrimSuffix(r.Hdr.Name, "."), ".local"), "."),
					}
					instances[inst] = ri
				}
			case *dns.SRV:
				inst := strings.TrimSuffix(r.Hdr.Name, ".")
				ri, ok := instances[inst]
				if !ok {
					ri = &rawInstance{name: inst}
					instances[inst] = ri
				}
				ri.host = strings.TrimSuffix(r.Target, ".")
				ri.port = int(r.Port)
				if peerIP != "" && ri.host != "" {
					hostIPs[strings.ToLower(ri.host)] = appendUniqueString(hostIPs[strings.ToLower(ri.host)], peerIP)
				}
			case *dns.TXT:
				inst := strings.TrimSuffix(r.Hdr.Name, ".")
				ri, ok := instances[inst]
				if !ok {
					ri = &rawInstance{name: inst}
					instances[inst] = ri
				}
				ri.txts = r.Txt
			case *dns.A:
				h := strings.ToLower(strings.TrimSuffix(r.Hdr.Name, "."))
				if h != "" && r.A != nil {
					hostIPs[h] = appendUniqueString(hostIPs[h], r.A.String())
				}
			case *dns.AAAA:
				h := strings.ToLower(strings.TrimSuffix(r.Hdr.Name, "."))
				if h != "" && r.AAAA != nil {
					hostIPs[h] = appendUniqueString(hostIPs[h], r.AAAA.String())
				}
			}
		}
	}

	readLoop := func(conn net.PacketConn) {
		defer wg.Done()
		buf := make([]byte, 65535)
		for {
			n, peer, readErr := conn.ReadFrom(buf)
			if readErr != nil {
				return
			}
			handlePacket(buf[:n], peer)
		}
	}
	wg.Add(1)
	go readLoop(mcastConn)
	if ucastConn != nil {
		wg.Add(1)
		go readLoop(ucastConn)
	}
	wg.Wait()

	mu.Lock()
	defer mu.Unlock()

	byIP := make(map[string]*MDNSHostDiscovery)
	seenSvc := make(map[string]struct{})
	for _, ri := range instances {
		hKey := strings.ToLower(ri.host)
		ips := hostIPs[hKey]
		if len(ips) == 0 {
			continue
		}
		instanceLabel := ri.name
		if ri.svcType != "" {
			suffix := "." + ri.svcType + ".local"
			if idx := strings.Index(strings.ToLower(instanceLabel), strings.ToLower(suffix)); idx > 0 {
				instanceLabel = instanceLabel[:idx]
			}
		}
		svcRec := MDNSServiceRecord{
			Instance:    sanitizeText(instanceLabel, 128),
			ServiceType: sanitizeText(ri.svcType, 96),
			Domain:      "local",
			Host:        sanitizeText(ri.host, 128),
			Port:        ri.port,
			TXT:         txtSliceToMap(ri.txts),
		}
		for _, ip := range ips {
			rec, ok := byIP[ip]
			if !ok {
				rec = &MDNSHostDiscovery{Host: svcRec.Host}
				byIP[ip] = rec
			}
			if rec.Host == "" {
				rec.Host = svcRec.Host
			}
			rec.IPs = appendUniqueString(rec.IPs, ip)
			key := ip + "|" + svcRec.Instance + "|" + svcRec.ServiceType + "|" + strconv.Itoa(svcRec.Port)
			if _, dup := seenSvc[key]; !dup {
				seenSvc[key] = struct{}{}
				rec.Services = append(rec.Services, svcRec)
			}
		}
	}
	return byIP
}
