package radar

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/binary"
	"fmt"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestValidateTargetSubnetAndHost(t *testing.T) {
	t.Parallel()

	cases := []struct {
		name          string
		cidr          string
		mode          ScanMode
		allowLoopback bool
		wantErr       bool
		wantCount     int
	}{
		{"lan /24 quick", "192.168.178.0/24", ScanModeQuick, false, false, 254},
		{"rfc1918 10/24 deep", "10.10.20.0/24", ScanModeDeep, false, false, 254},
		{"tailscale /24", "100.64.1.0/24", ScanModeQuick, false, false, 254},
		{"max quick /20", "192.168.0.0/20", ScanModeQuick, false, false, 4094},
		{"too large quick /19", "192.168.0.0/19", ScanModeQuick, false, true, 0},
		{"max deep /22", "172.16.0.0/22", ScanModeDeep, false, false, 1022},
		{"too large deep /21", "172.16.0.0/21", ScanModeDeep, false, true, 0},
		{"public refused", "8.8.8.0/24", ScanModeQuick, false, true, 0},
		{"loopback refused by default", "127.0.0.0/30", ScanModeQuick, false, true, 0},
		{"loopback allowed in test mode", "127.0.0.0/30", ScanModeQuick, true, false, 2},
		{"ipv6 rejected for sweep", "fe80::/64", ScanModeQuick, false, true, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, addrs, err := ValidateTargetSubnet(tc.cidr, tc.mode, tc.allowLoopback)
			if (err != nil) != tc.wantErr {
				t.Fatalf("err = %v, wantErr = %v", err, tc.wantErr)
			}
			if !tc.wantErr && len(addrs) != tc.wantCount {
				t.Fatalf("len(addrs) = %d, want %d", len(addrs), tc.wantCount)
			}
		})
	}

	if _, err := ValidateTargetHost("1.1.1.1", false); err == nil {
		t.Fatal("expected public host to be rejected")
	}
	if _, err := ValidateTargetHost("127.0.0.1", false); err == nil {
		t.Fatal("expected loopback to be rejected without test flag")
	}
	if addr, err := ValidateTargetHost("192.168.1.42", false); err != nil || addr != netip.MustParseAddr("192.168.1.42") {
		t.Fatalf("unexpected result: %v, %v", addr, err)
	}
}

func TestARPParsers(t *testing.T) {
	t.Parallel()

	procARP := `IP address       HW type     Flags       HW address            Mask     Device
192.168.178.1    0x1         0x2         dc:39:6f:11:22:33     *        eth0
192.168.178.20   0x1         0x0         00:00:00:00:00:00     *        eth0
192.168.178.55   0x1         0x2         b8:27:eb:aa:bb:cc     *        eth0`
	got := ParseProcNetARP(procARP)
	if len(got) != 2 || got[0].MAC != "DC:39:6F:11:22:33" || got[1].IP != "192.168.178.55" {
		t.Fatalf("ParseProcNetARP = %+v", got)
	}

	ipNeigh := []byte(`[
		{"dst":"192.168.178.10","dev":"eth0","lladdr":"e4:5f:01:12:34:56","state":["REACHABLE"]},
		{"dst":"192.168.178.11","dev":"eth0","lladdr":"e4:5f:01:12:34:57","state":["FAILED"]},
		{"dst":"fe80::1234","dev":"eth0","lladdr":"dc:39:6f:11:22:33","state":["STALE"]}
	]`)
	gotJSON := ParseIPNeighJSON(ipNeigh)
	if len(gotJSON) != 2 || !gotJSON[1].IsIPv6 {
		t.Fatalf("ParseIPNeighJSON = %+v", gotJSON)
	}

	winARP := `Interface: 192.168.178.22 --- 0x6
  Internet Address      Physical Address      Type
  192.168.178.1         dc-39-6f-11-22-33     dynamic
  192.168.178.255       ff-ff-ff-ff-ff-ff     static`
	gotWin := ParseArpCommandOutput(winARP)
	if len(gotWin) != 1 || gotWin[0].MAC != "DC:39:6F:11:22:33" {
		t.Fatalf("ParseArpCommandOutput (Windows) = %+v", gotWin)
	}

	macARP := `? (192.168.1.1) at 0:4:e:ab:cd:ef on en0 ifscope [ethernet]`
	gotMac := ParseArpCommandOutput(macARP)
	if len(gotMac) != 1 || gotMac[0].MAC != "00:04:0E:AB:CD:EF" {
		t.Fatalf("ParseArpCommandOutput (macOS) = %+v", gotMac)
	}
}

func TestAvahiParser(t *testing.T) {
	t.Parallel()
	sample := strings.Join([]string{
		"+;eth0;IPv4;pve;_ssh._tcp;local",
		`=;eth0;IPv4;pve\032Server;_http._tcp;local;pve.local;192.168.178.10;8006;"path=/" "model=Proxmox"`,
		`=;eth0;IPv4;Office Printer;_ipp._tcp;local;printer.local;192.168.178.30;631;"ty=Brother HL-L2370DN"`,
	}, "\n")
	res := ParseAvahiBrowseOutput(sample)
	pve := res["192.168.178.10"]
	if pve == nil || pve.Host != "pve.local" || len(pve.Services) != 1 {
		t.Fatalf("unexpected pve entry: %+v", pve)
	}
	if pve.Services[0].Instance != "pve Server" || pve.Services[0].TXT["model"] != "Proxmox" {
		t.Fatalf("unexpected service: %+v", pve.Services[0])
	}
}

func TestOUILookupAndRandomizedMAC(t *testing.T) {
	t.Parallel()
	vendor, randMAC := LookupMAC("dc:39:6f:11:22:33")
	if vendor != "AVM GmbH" || randMAC {
		t.Fatalf("AVM lookup got (%q, %v)", vendor, randMAC)
	}
	vendor2, randMAC2 := LookupMAC("e4:5f:01:aa:bb:cc")
	if vendor2 != "Raspberry Pi Trading" || randMAC2 {
		t.Fatalf("RPi lookup got (%q, %v)", vendor2, randMAC2)
	}
	// Locally administered random MAC (0xA2 has bit 1 set)
	vendor3, randMAC3 := LookupMAC("a2:11:22:33:44:55")
	if vendor3 != "" || !randMAC3 {
		t.Fatalf("random MAC got (%q, %v)", vendor3, randMAC3)
	}
	// Known virtualized locally administered prefix (Docker 02:42:ac)
	vendor4, randMAC4 := LookupMAC("02:42:ac:11:00:02")
	if vendor4 != "Docker Container" || randMAC4 {
		t.Fatalf("Docker MAC got (%q, %v)", vendor4, randMAC4)
	}
}

func TestValidateSafeUPnPLocation(t *testing.T) {
	t.Parallel()
	if ip, ok := validateSafeUPnPLocation(mustURL("http://192.168.178.1:49000/igddesc.xml"), false); !ok || ip != "192.168.178.1" {
		t.Fatalf("expected private LAN UPnP URL allowed, got (%q, %v)", ip, ok)
	}
	for _, bad := range []string{"http://8.8.8.8/desc.xml", "file:///etc/passwd", "http://evil.example/desc.xml", "http://127.0.0.1:8080/x.xml", "http://admin:admin@192.168.178.1/desc.xml", "http://admin@192.168.178.1/desc.xml", "http://[::ffff:127.0.0.1]/x.xml"} {
		if _, ok := validateSafeUPnPLocation(mustURL(bad), false); ok {
			t.Fatalf("expected %q to be rejected", bad)
		}
	}
}

func TestHTTPAndTLSFingerprintingNoRedirectAndBodyCap(t *testing.T) {
	t.Parallel()

	// HTTP server returning redirect (must not be followed) and app title.
	huge := strings.Repeat("a", 64*1024)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Server", "nginx/1.26")
		w.Header().Set("Location", "http://evil.invalid/redirect")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("<html><title>Proxmox Virtual Environment</title><body>" + huge + "</body></html>"))
	}))
	defer srv.Close()

	u := mustURL(srv.URL)
	port, _ := strconv.Atoi(u.Port())
	info := probeHTTP(t.Context(), u.Hostname(), port, "http")
	if info == nil || info.Title != "Proxmox Virtual Environment" || info.AppName != "Proxmox VE" {
		t.Fatalf("probeHTTP = %+v", info)
	}

	// Self-signed TLS server with expired certificate to trigger security inspection.
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: "lab.local"},
		Issuer:       pkix.Name{CommonName: "lab.local"},
		NotBefore:    time.Now().Add(-48 * time.Hour),
		NotAfter:     time.Now().Add(-2 * time.Hour),
		DNSNames:     []string{"lab.local", "pve.local"},
		IPAddresses:  []net.IP{net.ParseIP("127.0.0.1")},
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	tlsSrv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("<html><title>Home Assistant</title></html>"))
	}))
	tlsSrv.TLS = &tls.Config{Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: key}}}
	tlsSrv.StartTLS()
	defer tlsSrv.Close()

	tu := mustURL(tlsSrv.URL)
	tPort, _ := strconv.Atoi(tu.Port())
	tInfo := probeTLS(t.Context(), tu.Hostname(), tPort)
	if tInfo == nil || tInfo.SubjectCN != "lab.local" || !tInfo.SelfSigned || !tInfo.Expired || !slices.Contains(tInfo.SANs, "pve.local") {
		t.Fatalf("probeTLS = %+v", tInfo)
	}
}

func TestRadarHTTPClientsDoNotFollowRedirects(t *testing.T) {
	t.Parallel()

	var followed atomic.Int32
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		followed.Add(1)
	}))
	defer target.Close()

	headers := make(chan http.Header, 2)
	redirector := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		headers <- r.Header.Clone()
		w.Header().Set("Location", target.URL)
		w.WriteHeader(http.StatusFound)
	}))
	defer redirector.Close()

	u := mustURL(redirector.URL)
	port, _ := strconv.Atoi(u.Port())
	info := probeHTTP(t.Context(), u.Hostname(), port, "http")
	if info == nil || info.StatusCode != http.StatusFound || info.RedirectLocation == "" {
		t.Fatalf("probeHTTP = %+v", info)
	}
	if root := fetchSafeUPnPRoot(t.Context(), newUPnPDescriptionClient(), u); root != nil {
		t.Fatalf("fetchSafeUPnPRoot followed or accepted a redirect: %+v", root)
	}
	if n := followed.Load(); n != 0 {
		t.Fatalf("redirect target was requested %d times", n)
	}
	if len(headers) != 2 {
		t.Fatalf("redirecting server received %d requests, want 2", len(headers))
	}
	for range 2 {
		h := <-headers
		if h.Get("Authorization") != "" || h.Get("Cookie") != "" {
			t.Fatalf("request carried credentials: %v", h)
		}
	}
}

func TestRadarHTTPBodyCaps(t *testing.T) {
	t.Parallel()

	const desc = `<root xmlns="urn:schemas-upnp-org:device-1-0"><device><friendlyName>Test Box</friendlyName></device></root>`
	padded := strings.Replace(desc, "<device>", "<!--"+strings.Repeat("a", maxUPnPDescBytes)+"--><device>", 1)
	lateTitle := strings.Repeat("a", maxHTTPProbeBytes) + "<title>Too Late</title>"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/small.xml":
			_, _ = w.Write([]byte(desc))
		case "/huge.xml":
			_, _ = w.Write([]byte(padded))
		default:
			_, _ = w.Write([]byte(lateTitle))
		}
	}))
	defer srv.Close()

	u := mustURL(srv.URL)
	port, _ := strconv.Atoi(u.Port())
	info := probeHTTP(t.Context(), u.Hostname(), port, "http")
	if info == nil || info.Title != "" {
		t.Fatalf("probeHTTP read past the body cap: %+v", info)
	}

	client := newUPnPDescriptionClient()
	root := fetchSafeUPnPRoot(t.Context(), client, mustURL(srv.URL+"/small.xml"))
	if root == nil || root.Device.FriendlyName != "Test Box" {
		t.Fatalf("fetchSafeUPnPRoot small = %+v", root)
	}
	if big := fetchSafeUPnPRoot(t.Context(), client, mustURL(srv.URL+"/huge.xml")); big != nil {
		t.Fatalf("fetchSafeUPnPRoot read past the body cap: %+v", big)
	}
}

func TestClassifyAndSanitize(t *testing.T) {
	t.Parallel()
	h := &HostRecord{
		IP:     "192.168.178.10",
		MAC:    "00:11:32:aa:bb:cc",
		Vendor: "Synology Inc.",
		Ports:  []PortRecord{{Port: 5001, Protocol: "tcp", HTTP: &HTTPInfo{AppName: "Synology DSM"}}},
	}
	classifyHost(h)
	if h.Category != CategoryNAS || h.Confidence < 80 {
		t.Fatalf("classifyHost = (%s, %d)", h.Category, h.Confidence)
	}
	clean := sanitizeText("Bad\x00\x1b[31mTitle\n\t  Here", 64)
	if strings.ContainsAny(clean, "\x00\x1b\n\t") || clean != "Bad[31mTitle Here" {
		t.Fatalf("sanitizeText = %q", clean)
	}
}

func TestStoreSavePruneDiffAndMeta(t *testing.T) {
	t.Parallel()
	dbPath := filepath.Join(t.TempDir(), "radar.db")
	store, err := Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()

	for i := 0; i < 55; i++ {
		now := time.Now().UTC().Add(time.Duration(i) * time.Second)
		run := &ScanRun{
			ID:        fmt.Sprintf("scan-%03d", i),
			Mode:      ScanModeQuick,
			Subnet:    "192.168.178.0/24",
			Status:    StatusCompleted,
			StartedAt: now,
			Hosts: []HostRecord{{
				HostKey:   "mac:dc396f112233",
				IP:        "192.168.178.1",
				MAC:       "DC:39:6F:11:22:33",
				Category:  CategoryRouter,
				Reachable: true,
			}},
		}
		if err := store.SaveScan(run); err != nil {
			t.Fatal(err)
		}
	}
	list, err := store.ListScans(100)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != maxRetainedScans {
		t.Fatalf("ListScans len = %d, want %d", len(list), maxRetainedScans)
	}

	if _, err := store.UpsertHostMeta("mac:dc396f112233", "DC:39:6F:11:22:33", "192.168.178.1", "Mein Router", "Wohnzimmer", true); err != nil {
		t.Fatal(err)
	}
	meta, err := store.GetAllHostMeta()
	if err != nil || meta["mac:dc396f112233"].CustomLabel != "Mein Router" || !meta["mac:dc396f112233"].Trusted {
		t.Fatalf("GetAllHostMeta = %+v, err=%v", meta, err)
	}

	// Verify diff detection: one changed host, one new host, one offline ghost.
	prev := &ScanRun{Hosts: []HostRecord{
		{HostKey: "mac:111111111111", IP: "192.168.178.10", Ports: []PortRecord{{Port: 22}}},
		{HostKey: "mac:222222222222", IP: "192.168.178.20"},
	}}
	curr := map[string]*HostRecord{
		"192.168.178.10": {HostKey: "mac:111111111111", IP: "192.168.178.10", Reachable: true, Ports: []PortRecord{{Port: 22}, {Port: 443}}},
		"192.168.178.30": {HostKey: "mac:333333333333", IP: "192.168.178.30", Reachable: true},
	}
	diffed := computeDiffAndBuildList(curr, prev, meta)
	sum := computeSummary(diffed)
	if sum.NewHosts != 1 || sum.ChangedHosts != 1 || sum.OfflineHosts != 1 || sum.OnlineHosts != 2 {
		t.Fatalf("unexpected diff summary: %+v", sum)
	}
}

func TestParseCustomPortsAndSNMPPacket(t *testing.T) {
	t.Parallel()
	ports, err := ParseCustomPorts("443, 22, 8000-8002, 22")
	if err != nil {
		t.Fatal(err)
	}
	want := []int{22, 443, 8000, 8001, 8002}
	if !slices.Equal(ports, want) {
		t.Fatalf("ParseCustomPorts = %v, want %v", ports, want)
	}
	if _, err := ParseCustomPorts("1-5000"); err == nil {
		t.Fatal("expected oversized custom port range to fail")
	}

	pkt := buildSNMPv2GetPacket("public", [][]int{{1, 3, 6, 1, 2, 1, 1, 1, 0}})
	if len(pkt) < 20 || pkt[0] != 0x30 {
		t.Fatalf("unexpected SNMP packet len=%d", len(pkt))
	}
}

func TestEngineScanAndCancelOnLoopback(t *testing.T) {
	t.Parallel()
	// Verify ParseProcNetRouteGateway helper too.
	gw := parseProcNetRouteGateway("Iface\tDestination\tGateway\tFlags\neth0\t00000000\t01B2A8C0\t0003\n")
	if gw != netip.MustParseAddr("192.168.178.1") {
		t.Fatalf("parseProcNetRouteGateway = %v", gw)
	}

	// Verify NetBIOS parser handles synthetic NBSTAT record safely.
	nb := make([]byte, 12+1+1+10+1+18+6)
	pos := 12
	nb[pos] = 0 // root label
	pos++
	pos += 10
	nb[pos] = 1 // 1 name
	pos++
	copy(nb[pos:pos+15], []byte("HOMESERVER     "))
	nb[pos+15] = 0x20
	binary.BigEndian.PutUint16(nb[pos+16:pos+18], 0x0400)
	pos += 18
	copy(nb[pos:pos+6], []byte{0xde, 0xad, 0xbe, 0xef, 0x00, 0x01})
	parsed := parseNetBIOSResponse(nb)
	if parsed == nil || parsed.Name != "HOMESERVER" {
		t.Fatalf("parseNetBIOSResponse = %+v", parsed)
	}

	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	var events []string
	run, err := RunScan(ctx, ScanRequest{
		Mode:                 ScanModeQuick,
		Subnet:               "127.0.0.1/32",
		Speed:                SpeedFast,
		AllowLoopbackForTest: true,
	}, nil, nil, nil, func(ev ScanEvent) {
		events = append(events, ev.Type)
	})
	if err != nil {
		t.Fatalf("RunScan loopback failed: %v", err)
	}
	if run.Status != StatusCompleted || !slices.Contains(events, "completed") {
		t.Fatalf("unexpected run status=%s events=%v", run.Status, events)
	}
}

func TestWindowsGatewaySNMPTimeTicksMetaAndClone(t *testing.T) {
	t.Parallel()

	// Windows `route print 0.0.0.0` includes leading whitespace.
	winRoute := "IPv4 Route Table\nActive Routes:\nNetwork Destination        Netmask          Gateway       Interface  Metric\n          0.0.0.0          0.0.0.0      192.168.6.1    192.168.6.127     25\n"
	if gw := parseWindowsRouteGateway(winRoute); gw != netip.MustParseAddr("192.168.6.1") {
		t.Fatalf("parseWindowsRouteGateway = %v, want 192.168.6.1", gw)
	}

	// BER-encoded SNMPv2c Response carrying TimeTicks (ClassApplication Tag 3 = 0x43) = 12345 ticks (123.45s).
	// OID 1.3.6.1.2.1.1.3.0 = 2b 06 01 02 01 01 03 00
	oidBytes := []byte{0x06, 0x08, 0x2b, 0x06, 0x01, 0x02, 0x01, 0x01, 0x03, 0x00}
	ticksVal := []byte{0x43, 0x02, 0x30, 0x39} // 0x3039 = 12345
	vb := append([]byte{0x30, byte(len(oidBytes) + len(ticksVal))}, append(oidBytes, ticksVal...)...)
	vbList := append([]byte{0x30, byte(len(vb))}, vb...)
	pduInner := append([]byte{0x02, 0x01, 0x01, 0x02, 0x01, 0x00, 0x02, 0x01, 0x00}, vbList...)
	pdu := append([]byte{0xa2, byte(len(pduInner))}, pduInner...)
	msgInner := append([]byte{0x02, 0x01, 0x01, 0x04, 0x06, 'p', 'u', 'b', 'l', 'i', 'c'}, pdu...)
	msg := append([]byte{0x30, byte(len(msgInner))}, msgInner...)
	snmp := parseSNMPResponse(msg)
	if snmp == nil || snmp.SysUpTime != (12345*10*time.Millisecond).String() {
		t.Fatalf("parseSNMPResponse TimeTicks = %+v, want %s", snmp, (12345 * 10 * time.Millisecond).String())
	}

	// ApplyHostMetaToRun sets custom label and restores fallback DisplayName when cleared.
	run := &ScanRun{Hosts: []HostRecord{{
		HostKey:   "mac:aa1122334455",
		IP:        "192.168.178.5",
		Vendor:    "Synology",
		Hostnames: []HostnameEntry{{Value: "nas.local", Source: "mdns"}},
	}}}
	ApplyHostMetaToRun(run, map[string]HostMeta{
		"mac:aa1122334455": {HostKey: "mac:aa1122334455", CustomLabel: "Cellar NAS", Trusted: true},
	})
	if run.Hosts[0].DisplayName != "Cellar NAS" || !run.Hosts[0].Trusted {
		t.Fatalf("ApplyHostMetaToRun set = %+v", run.Hosts[0])
	}
	ApplyHostMetaToRun(run, map[string]HostMeta{
		"mac:aa1122334455": {HostKey: "mac:aa1122334455", CustomLabel: "", Trusted: false},
	})
	if run.Hosts[0].DisplayName != "nas.local" || run.Hosts[0].Trusted {
		t.Fatalf("ApplyHostMetaToRun clear = %+v", run.Hosts[0])
	}

	// cloneHostRecord deep-copies slices, maps, and nested pointers.
	orig := &HostRecord{
		IP:           "192.168.178.9",
		IPv6s:        []string{"fe80::1"},
		Ports:        []PortRecord{{Port: 443, TLS: &TLSInfo{SANs: []string{"a.local"}}}},
		MDNSServices: []MDNSServiceRecord{{Instance: "svc", TXT: map[string]string{"k": "v"}}},
		UPnP:         &UPnPInfo{FriendlyName: "Box", Services: []string{"WANIPConnection"}},
	}
	cp := cloneHostRecord(orig)
	orig.IPv6s[0] = "changed"
	orig.Ports[0].TLS.SANs[0] = "evil"
	orig.MDNSServices[0].TXT["k"] = "mut"
	orig.UPnP.Services[0] = "mut"
	if cp.IPv6s[0] != "fe80::1" || cp.Ports[0].TLS.SANs[0] != "a.local" || cp.MDNSServices[0].TXT["k"] != "v" || cp.UPnP.Services[0] != "WANIPConnection" {
		t.Fatalf("cloneHostRecord leaked mutation: %+v", cp)
	}
}

func mustURL(raw string) *url.URL {
	u, err := url.Parse(raw)
	if err != nil {
		panic(err)
	}
	return u
}
