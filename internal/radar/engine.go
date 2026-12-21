package radar

import (
	"context"
	"fmt"
	"net"
	"net/netip"
	"slices"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/uid"
)

// RunScan executes a Quick or Deep network scan, emitting ordered live ScanEvents.
// previousRun (optional) enables diff badges (new, changed, offline ghost blips).
// meta (optional) applies persisted user labels, notes, and trusted flags.
func RunScan(
	ctx context.Context,
	req ScanRequest,
	previousRun *ScanRun,
	meta map[string]HostMeta,
	correlator Correlator,
	emit func(ScanEvent),
) (*ScanRun, error) {
	mode := req.Mode
	if mode != ScanModeDeep {
		mode = ScanModeQuick
	}
	speed := req.Speed
	if speed != SpeedPolite && speed != SpeedFast {
		speed = SpeedBalanced
	}
	ports, err := ResolvePortList(mode, req.PortProfile, req.CustomPorts)
	if err != nil {
		return nil, err
	}

	ifaces, _ := ListInterfaces(ctx)
	targetCIDR := strings.TrimSpace(req.Subnet)
	var chosenIface InterfaceInfo
	if targetCIDR == "" {
		if len(ifaces) == 0 {
			return nil, fmt.Errorf("no scannable private LAN interface found")
		}
		chosenIface = ifaces[0]
		targetCIDR = chosenIface.CIDR
	} else {
		if p, err := netip.ParsePrefix(targetCIDR); err == nil {
			for _, iface := range ifaces {
				if ipAddr, err := netip.ParseAddr(iface.IPv4); err == nil && p.Contains(ipAddr) {
					chosenIface = iface
					break
				}
			}
		}
	}

	prefix, addrs, err := ValidateTargetSubnet(targetCIDR, mode, req.AllowLoopbackForTest)
	if err != nil {
		return nil, err
	}

	startedAt := time.Now().UTC()
	scanID := strings.TrimSpace(req.ScanID)
	if scanID == "" {
		scanID = uid.New()
	}
	run := &ScanRun{
		ID:        scanID,
		Mode:      mode,
		Subnet:    prefix.String(),
		Interface: chosenIface.Name,
		Status:    StatusRunning,
		StartedAt: startedAt,
		Progress: ScanProgress{
			Phase:        PhaseARP,
			TotalTargets: len(addrs),
		},
	}

	var hostsMu sync.Mutex
	var seq atomic.Uint64
	send := func(evtType, phase string, hostCopy *HostRecord, summary *ScanSummary, errStr string) {
		if emit == nil {
			return
		}
		hostsMu.Lock()
		progCopy := cloneScanProgress(run.Progress)
		hostsMu.Unlock()
		progCopy.ElapsedMS = time.Since(startedAt).Milliseconds()
		emit(ScanEvent{
			Seq:       seq.Add(1),
			Type:      evtType,
			ScanID:    run.ID,
			Phase:     phase,
			Progress:  &progCopy,
			Host:      hostCopy,
			Summary:   summary,
			Error:     errStr,
			Timestamp: time.Now().UTC(),
		})
	}

	hosts := make(map[string]*HostRecord)
	getOrCreate := func(ipStr string) (*HostRecord, bool) {
		hostsMu.Lock()
		defer hostsMu.Unlock()
		if h, ok := hosts[ipStr]; ok {
			return h, false
		}
		now := time.Now().UTC()
		h := &HostRecord{
			IP:        ipStr,
			HostKey:   hostKeyFor(ipStr, "", false),
			Category:  CategoryUnknown,
			Reachable: true,
			FirstSeen: now,
			LastSeen:  now,
		}
		if chosenIface.IPv4 == ipStr {
			h.IsSelf = true
			h.MAC = chosenIface.MAC
		}
		if chosenIface.Gateway == ipStr {
			h.IsGateway = true
		}
		hosts[ipStr] = h
		return h, true
	}

	applyNeighbor := func(n NeighborEntry) {
		addr, err := netip.ParseAddr(n.IP)
		if err != nil {
			return
		}
		if n.IsIPv6 {
			hostsMu.Lock()
			for _, h := range hosts {
				if h.MAC != "" && h.MAC == n.MAC {
					h.IPv6s = appendUniqueString(h.IPv6s, n.IP)
				}
			}
			hostsMu.Unlock()
			return
		}
		if !prefix.Contains(addr) {
			return
		}
		h, created := getOrCreate(addr.String())
		hostsMu.Lock()
		if h.MAC == "" && n.MAC != "" {
			h.MAC = n.MAC
			h.Vendor, h.MACRandomized = LookupMAC(n.MAC)
			h.HostKey = hostKeyFor(h.IP, h.MAC, h.MACRandomized)
		}
		h.DiscoverySources = appendUniqueString(h.DiscoverySources, "arp")
		run.Progress.HostsFound = len(hosts)
		phase := run.Progress.Phase
		classifyHost(h)
		snapshot := cloneHostRecord(h)
		hostsMu.Unlock()
		if created {
			send("host_discovered", phase, &snapshot, nil, "")
		} else {
			send("host_updated", phase, &snapshot, nil, "")
		}
	}

	// Ensure self host is recorded immediately when scanning its subnet.
	if chosenIface.IPv4 != "" {
		if selfAddr, err := netip.ParseAddr(chosenIface.IPv4); err == nil && prefix.Contains(selfAddr) {
			h, _ := getOrCreate(chosenIface.IPv4)
			hostsMu.Lock()
			h.IsSelf = true
			h.MAC = chosenIface.MAC
			h.Vendor, h.MACRandomized = LookupMAC(h.MAC)
			h.HostKey = hostKeyFor(h.IP, h.MAC, h.MACRandomized)
			h.IPv6s = append(h.IPv6s, chosenIface.IPv6s...)
			h.DiscoverySources = appendUniqueString(h.DiscoverySources, "self")
			classifyHost(h)
			hostsMu.Unlock()
		}
	}

	// Phase 1: ARP / NDP cache harvest.
	hostsMu.Lock()
	run.Progress.Phase = PhaseARP
	run.Progress.Percent = 5
	hostsMu.Unlock()
	send("phase", PhaseARP, nil, nil, "")
	if !req.AllowLoopbackForTest {
		for _, n := range ReadNeighbors(ctx) {
			applyNeighbor(n)
		}
	}
	hostsMu.Lock()
	run.Progress.CompletedPhases = appendUniqueString(run.Progress.CompletedPhases, PhaseARP)
	hostsMu.Unlock()

	// Start passive/broadcast discovery concurrently while ping sweep runs.
	var discWG sync.WaitGroup
	var mdnsFound map[string]*MDNSHostDiscovery
	var upnpFound map[string]*UPnPInfo
	if !req.AllowLoopbackForTest {
		discTimeout := 4 * time.Second
		if mode == ScanModeDeep {
			discTimeout = 6 * time.Second
		}
		discWG.Add(2)
		go func() {
			defer discWG.Done()
			mdnsFound = DiscoverMDNS(ctx, discTimeout, chosenIface.Name)
		}()
		go func() {
			defer discWG.Done()
			upnpFound = DiscoverUPnP(ctx, discTimeout, req.AllowLoopbackForTest)
		}()
	}

	// Phase 2: ICMP + TCP sentinel host sweep.
	hostsMu.Lock()
	run.Progress.Phase = PhasePing
	run.Progress.Percent = 12
	hostsMu.Unlock()
	send("phase", PhasePing, nil, nil, "")
	sweepHosts(ctx, addrs, speed, func(scanned, total int, host string) {
		hostsMu.Lock()
		run.Progress.ScannedTargets = scanned
		run.Progress.TotalTargets = total
		run.Progress.ActiveHost = host
		if total > 0 {
			run.Progress.Percent = 12 + (scanned*38)/total
		}
		hostsMu.Unlock()
		send("progress", PhasePing, nil, nil, "")
	}, func(res livenessResult) {
		h, created := getOrCreate(res.IP)
		hostsMu.Lock()
		h.Reachable = true
		h.DiscoverySources = appendUniqueString(h.DiscoverySources, res.Source)
		if res.RTTMS > 0 && h.RTTAvgMS == 0 {
			h.RTTMinMS = res.RTTMS
			h.RTTAvgMS = res.RTTMS
			h.RTTMaxMS = res.RTTMS
		}
		if res.TTL > 0 && h.TTL == 0 {
			h.TTL = res.TTL
		}
		run.Progress.HostsFound = len(hosts)
		classifyHost(h)
		snapshot := cloneHostRecord(h)
		hostsMu.Unlock()
		if created {
			send("host_discovered", PhasePing, &snapshot, nil, "")
		} else {
			send("host_updated", PhasePing, &snapshot, nil, "")
		}
	})

	if ctx.Err() != nil {
		discWG.Wait()
		return finalizeCancelled(run, hosts, startedAt, send), ctx.Err()
	}

	// Second ARP harvest picks up MAC addresses populated by the ping sweep.
	if !req.AllowLoopbackForTest {
		for _, n := range ReadNeighbors(ctx) {
			applyNeighbor(n)
		}
	}
	hostsMu.Lock()
	run.Progress.CompletedPhases = appendUniqueString(run.Progress.CompletedPhases, PhasePing)
	run.Progress.Phase = PhaseDiscovery
	run.Progress.Percent = 52
	run.Progress.ActiveHost = ""
	run.Progress.ActiveProbe = "mDNS / UPnP / rDNS"
	hostsMu.Unlock()
	send("phase", PhaseDiscovery, nil, nil, "")

	discWG.Wait()
	for ipStr, rec := range mdnsFound {
		addr, err := netip.ParseAddr(ipStr)
		if err != nil {
			continue
		}
		if addr.Is6() {
			// Match IPv6 mDNS record to an existing IPv4 host sharing the same .local hostname.
			hostsMu.Lock()
			for _, h := range hosts {
				for _, hn := range h.Hostnames {
					if rec.Host != "" && strings.EqualFold(hn.Value, rec.Host) {
						h.IPv6s = appendUniqueString(h.IPv6s, addr.String())
					}
				}
			}
			hostsMu.Unlock()
			continue
		}
		if !prefix.Contains(addr) {
			continue
		}
		h, created := getOrCreate(addr.String())
		hostsMu.Lock()
		if rec.Host != "" {
			h.Hostnames = appendHostname(h.Hostnames, rec.Host, "mdns")
		}
		for _, svc := range rec.Services {
			h.MDNSServices = append(h.MDNSServices, svc)
		}
		h.DiscoverySources = appendUniqueString(h.DiscoverySources, "mdns")
		run.Progress.HostsFound = len(hosts)
		classifyHost(h)
		snapshot := cloneHostRecord(h)
		hostsMu.Unlock()
		if created {
			send("host_discovered", PhaseDiscovery, &snapshot, nil, "")
		} else {
			send("host_updated", PhaseDiscovery, &snapshot, nil, "")
		}
	}
	for ipStr, upnp := range upnpFound {
		addr, err := netip.ParseAddr(ipStr)
		if err != nil || !prefix.Contains(addr) {
			continue
		}
		h, created := getOrCreate(addr.String())
		hostsMu.Lock()
		h.UPnP = upnp
		if upnp.FriendlyName != "" {
			h.Hostnames = appendHostname(h.Hostnames, upnp.FriendlyName, "upnp")
		}
		h.DiscoverySources = appendUniqueString(h.DiscoverySources, "upnp")
		classifyHost(h)
		snapshot := cloneHostRecord(h)
		hostsMu.Unlock()
		if created {
			send("host_discovered", PhaseDiscovery, &snapshot, nil, "")
		} else {
			send("host_updated", PhaseDiscovery, &snapshot, nil, "")
		}
	}

	// Reverse DNS lookups in parallel.
	hostsMu.Lock()
	hostList := make([]*HostRecord, 0, len(hosts))
	for _, h := range hosts {
		hostList = append(hostList, h)
	}
	hostsMu.Unlock()

	var rdnsWG sync.WaitGroup
	rdnsSem := make(chan struct{}, 16)
	resolver := net.DefaultResolver
	for _, h := range hostList {
		if ctx.Err() != nil {
			break
		}
		rdnsWG.Add(1)
		go func(hr *HostRecord) {
			defer rdnsWG.Done()
			rdnsSem <- struct{}{}
			defer func() { <-rdnsSem }()
			rctx, cancel := context.WithTimeout(ctx, 800*time.Millisecond)
			defer cancel()
			names, err := resolver.LookupAddr(rctx, hr.IP)
			if err != nil || len(names) == 0 {
				return
			}
			hostsMu.Lock()
			for _, n := range names {
				hr.Hostnames = appendHostname(hr.Hostnames, n, "rdns")
			}
			classifyHost(hr)
			hostsMu.Unlock()
		}(h)
	}
	rdnsWG.Wait()
	hostsMu.Lock()
	run.Progress.CompletedPhases = appendUniqueString(run.Progress.CompletedPhases, PhaseDiscovery)
	hostsMu.Unlock()

	if ctx.Err() != nil {
		return finalizeCancelled(run, hosts, startedAt, send), ctx.Err()
	}

	// Phase 4: TCP Port Scan across discovered hosts.
	hostsMu.Lock()
	run.Progress.Phase = PhasePorts
	run.Progress.Percent = 60
	run.Progress.TotalTargets = len(hostList)
	run.Progress.ScannedTargets = 0
	hostsMu.Unlock()
	send("phase", PhasePorts, nil, nil, "")

	totalPortsFound := 0
	for idx, h := range hostList {
		if ctx.Err() != nil {
			break
		}
		hostsMu.Lock()
		run.Progress.ActiveHost = h.IP
		run.Progress.ActiveProbe = fmt.Sprintf("TCP %d ports", len(ports))
		activeSnap := cloneHostRecord(h)
		hostsMu.Unlock()
		send("probe_active", PhasePorts, &activeSnap, nil, "")

		open := scanHostTCPPorts(ctx, h.IP, ports, speed, mode)
		hostsMu.Lock()
		h.Ports = open
		totalPortsFound += len(open)
		run.Progress.PortsFound = totalPortsFound
		run.Progress.ScannedTargets = idx + 1
		if len(hostList) > 0 {
			span := 30
			if mode == ScanModeDeep {
				span = 18
			}
			run.Progress.Percent = 60 + ((idx+1)*span)/len(hostList)
		}
		classifyHost(h)
		snapshot := cloneHostRecord(h)
		hostsMu.Unlock()
		send("host_updated", PhasePorts, &snapshot, nil, "")
	}
	hostsMu.Lock()
	run.Progress.CompletedPhases = appendUniqueString(run.Progress.CompletedPhases, PhasePorts)
	hostsMu.Unlock()

	if ctx.Err() != nil {
		return finalizeCancelled(run, hosts, startedAt, send), ctx.Err()
	}

	// Phase 5 (Deep only): Fingerprinting, TLS, SMB/NTLM, NetBIOS, WS-Discovery, NTP, optional SNMP, RTT jitter.
	if mode == ScanModeDeep {
		hostsMu.Lock()
		run.Progress.Phase = PhaseDeep
		run.Progress.Percent = 78
		run.Progress.ScannedTargets = 0
		hostsMu.Unlock()
		send("phase", PhaseDeep, nil, nil, "")

		for idx, h := range hostList {
			if ctx.Err() != nil {
				break
			}
			deepEnrichHost(ctx, h, HostProbeOptions{EnableSNMP: req.EnableSNMP, AllowLoopbackForTest: req.AllowLoopbackForTest}, func(probeLabel string) {
				hostsMu.Lock()
				run.Progress.ActiveHost = h.IP
				run.Progress.ActiveProbe = probeLabel
				activeSnap := cloneHostRecord(h)
				hostsMu.Unlock()
				send("probe_active", PhaseDeep, &activeSnap, nil, "")
			})
			hostsMu.Lock()
			run.Progress.ScannedTargets = idx + 1
			if len(hostList) > 0 {
				run.Progress.Percent = 78 + ((idx+1)*18)/len(hostList)
			}
			classifyHost(h)
			snapshot := cloneHostRecord(h)
			hostsMu.Unlock()
			send("host_updated", PhaseDeep, &snapshot, nil, "")
		}
		hostsMu.Lock()
		run.Progress.CompletedPhases = appendUniqueString(run.Progress.CompletedPhases, PhaseDeep)
		hostsMu.Unlock()
	}

	if ctx.Err() != nil {
		return finalizeCancelled(run, hosts, startedAt, send), ctx.Err()
	}

	// Phase 6: Ecosystem correlation, user metadata, passive diffing & final summary.
	hostsMu.Lock()
	run.Progress.Phase = PhaseCorrelate
	run.Progress.Percent = 97
	run.Progress.ActiveHost = ""
	run.Progress.ActiveProbe = ""
	hostsMu.Unlock()
	send("phase", PhaseCorrelate, nil, nil, "")

	if correlator != nil {
		applyCorrelatedDevices(hosts, correlator.CorrelateDevices())
	}

	for _, h := range hosts {
		applyHostMeta(h, meta)
		classifyHost(h)
	}

	finalHosts := computeDiffAndBuildList(hosts, previousRun, meta)
	run.Hosts = finalHosts
	run.Summary = computeSummary(finalHosts)
	hostsMu.Lock()
	run.Progress.CompletedPhases = appendUniqueString(run.Progress.CompletedPhases, PhaseCorrelate)
	run.Progress.Phase = PhaseCompleted
	run.Progress.Percent = 100
	run.Progress.HostsFound = run.Summary.OnlineHosts
	run.Progress.PortsFound = run.Summary.TotalOpenPorts
	hostsMu.Unlock()
	finished := time.Now().UTC()
	run.FinishedAt = &finished
	run.DurationMS = finished.Sub(startedAt).Milliseconds()
	run.Status = StatusCompleted
	send("completed", PhaseCompleted, nil, &run.Summary, "")
	return run, nil
}

// ProbeHost performs an on-demand Deep Scan for a single validated LAN host.
func ProbeHost(
	ctx context.Context,
	ipStr string,
	opts HostProbeOptions,
	existing *HostRecord,
	meta map[string]HostMeta,
	correlator Correlator,
	onProbe func(string),
) (*HostRecord, error) {
	addr, err := ValidateTargetHost(ipStr, opts.AllowLoopbackForTest)
	if err != nil {
		return nil, err
	}
	ports, err := ResolvePortList(ScanModeDeep, opts.PortProfile, opts.CustomPorts)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	h := &HostRecord{
		IP:        addr.String(),
		HostKey:   hostKeyFor(addr.String(), "", false),
		Category:  CategoryUnknown,
		Reachable: true,
		FirstSeen: now,
		LastSeen:  now,
	}
	if existing != nil {
		*h = *existing
		h.IP = addr.String()
		h.LastSeen = now
	}
	if onProbe != nil {
		onProbe("Ping / ARP")
	}
	if !opts.AllowLoopbackForTest {
		for _, n := range ReadNeighbors(ctx) {
			if n.IP == h.IP && h.MAC == "" {
				h.MAC = n.MAC
				h.Vendor, h.MACRandomized = LookupMAC(n.MAC)
				h.HostKey = hostKeyFor(h.IP, h.MAC, h.MACRandomized)
				h.DiscoverySources = appendUniqueString(h.DiscoverySources, "arp")
			} else if n.IsIPv6 && h.MAC != "" && n.MAC == h.MAC {
				h.IPv6s = appendUniqueString(h.IPv6s, n.IP)
			}
		}
	}
	if onProbe != nil {
		onProbe(fmt.Sprintf("TCP %d ports", len(ports)))
	}
	speed := opts.Speed
	if speed == "" {
		speed = SpeedBalanced
	}
	h.Ports = scanHostTCPPorts(ctx, h.IP, ports, speed, ScanModeDeep)
	if len(h.Ports) > 0 {
		h.Reachable = true
	}

	deepEnrichHost(ctx, h, opts, onProbe)

	if correlator != nil {
		applyCorrelatedDevices(map[string]*HostRecord{h.IP: h}, correlator.CorrelateDevices())
	}
	applyHostMeta(h, meta)
	classifyHost(h)
	return h, nil
}

func deepEnrichHost(ctx context.Context, h *HostRecord, opts HostProbeOptions, onProbe func(string)) {
	var secNotes []SecurityNote

	// RTT jitter & loss profile (4 samples).
	if onProbe != nil {
		onProbe("RTT")
	}
	minMS, avgMS, maxMS, jitterMS, loss, ttl, _ := measureRTTProfile(ctx, h.IP, 4)
	if loss < 100 {
		h.Reachable = true
		h.RTTMinMS, h.RTTAvgMS, h.RTTMaxMS, h.RTTJitterMS, h.PacketLoss = minMS, avgMS, maxMS, jitterMS, loss
		if ttl > 0 {
			h.TTL = ttl
		}
	}

	// Port-level protocol fingerprinting (HTTP, TLS, SSH, RTSP, Redis, MQTT, etc.).
	for i := range h.Ports {
		if ctx.Err() != nil {
			break
		}
		p := &h.Ports[i]
		if onProbe != nil {
			onProbe(fmt.Sprintf(":%d %s", p.Port, p.Service))
		}
		secNotes = append(secNotes, fingerprintPort(ctx, h.IP, p)...)
	}

	// SMB2/NTLM metadata if port 445 is open.
	if hasOpenPort(h.Ports, 445) && ctx.Err() == nil {
		if onProbe != nil {
			onProbe("SMB/NTLM")
		}
		if smb := probeSMBNTLM(ctx, h.IP, 1200*time.Millisecond); smb != nil {
			h.SMB = smb
			if smb.DNSComputer != "" {
				h.Hostnames = appendHostname(h.Hostnames, smb.DNSComputer, "smb")
			} else if smb.ComputerName != "" {
				h.Hostnames = appendHostname(h.Hostnames, smb.ComputerName, "smb")
			}
		}
	}

	// UDP probes (NetBIOS, WS-Discovery, NTP, optional SNMP) run concurrently per host.
	if ctx.Err() == nil {
		if onProbe != nil {
			onProbe("UDP discovery")
		}
		var nb *NetBIOSInfo
		var wsd *WSDInfo
		var ntp *NTPInfo
		var snmp *SNMPInfo
		var udpWG sync.WaitGroup
		udpWG.Add(3)
		go func() {
			defer udpWG.Done()
			nb = probeNetBIOS(ctx, h.IP, 600*time.Millisecond)
		}()
		go func() {
			defer udpWG.Done()
			wsd = probeWSDiscoveryUnicast(ctx, h.IP, 600*time.Millisecond)
		}()
		go func() {
			defer udpWG.Done()
			ntp = probeNTP(ctx, h.IP, 500*time.Millisecond)
		}()
		if opts.EnableSNMP {
			udpWG.Add(1)
			go func() {
				defer udpWG.Done()
				snmp = probeSNMP(ctx, h.IP, 800*time.Millisecond)
			}()
		}
		udpWG.Wait()
		if nb != nil {
			h.NetBIOS = nb
			if nb.Name != "" {
				h.Hostnames = appendHostname(h.Hostnames, nb.Name, "netbios")
			}
			if h.MAC == "" && nb.MAC != "" {
				h.MAC = nb.MAC
				h.Vendor, h.MACRandomized = LookupMAC(nb.MAC)
				h.HostKey = hostKeyFor(h.IP, h.MAC, h.MACRandomized)
			}
			h.DiscoverySources = appendUniqueString(h.DiscoverySources, "netbios")
		}
		if wsd != nil {
			h.WSD = wsd
			h.DiscoverySources = appendUniqueString(h.DiscoverySources, "wsd")
		}
		if ntp != nil {
			h.NTP = ntp
		}
		if snmp != nil {
			h.SNMP = snmp
			if snmp.SysName != "" {
				h.Hostnames = appendHostname(h.Hostnames, snmp.SysName, "snmp")
			}
		}
	}

	// Passive security note for randomized MAC on unknown device.
	if h.MACRandomized && h.Category == CategoryUnknown {
		secNotes = append(secNotes, SecurityNote{
			Code: "randomized_mac", Severity: "info",
			Title:  "Randomized private MAC address",
			Detail: "This device uses a locally administered MAC address (typical for modern phones/laptops).",
		})
	}
	h.SecurityNotes = secNotes
}

func hasOpenPort(ports []PortRecord, target int) bool {
	for _, p := range ports {
		if p.Port == target {
			return true
		}
	}
	return false
}

func applyHostMeta(h *HostRecord, meta map[string]HostMeta) {
	if meta == nil {
		return
	}
	m, ok := meta[h.HostKey]
	if !ok {
		return
	}
	h.CustomLabel = m.CustomLabel
	h.Notes = m.Notes
	h.Trusted = m.Trusted
	if !m.FirstSeen.IsZero() {
		h.FirstSeen = m.FirstSeen
	}
}

// ApplyHostMetaToRun overlays persisted user metadata onto every host in run and
// refreshes DisplayName (restoring the discovered name when a custom label is cleared).
func ApplyHostMetaToRun(run *ScanRun, meta map[string]HostMeta) {
	if run == nil || len(run.Hosts) == 0 || len(meta) == 0 {
		return
	}
	for i := range run.Hosts {
		h := &run.Hosts[i]
		if _, ok := meta[h.HostKey]; !ok {
			continue
		}
		applyHostMeta(h, meta)
		h.DisplayName = cleanHostDisplayName(h)
	}
}

func cloneScanProgress(p ScanProgress) ScanProgress {
	out := p
	if len(p.CompletedPhases) > 0 {
		out.CompletedPhases = append([]string(nil), p.CompletedPhases...)
	}
	return out
}

func cloneHostRecord(h *HostRecord) HostRecord {
	if h == nil {
		return HostRecord{}
	}
	out := *h
	if len(h.IPv6s) > 0 {
		out.IPv6s = append([]string(nil), h.IPv6s...)
	}
	if len(h.Hostnames) > 0 {
		out.Hostnames = append([]HostnameEntry(nil), h.Hostnames...)
	}
	if len(h.Evidence) > 0 {
		out.Evidence = append([]string(nil), h.Evidence...)
	}
	if len(h.DiscoverySources) > 0 {
		out.DiscoverySources = append([]string(nil), h.DiscoverySources...)
	}
	if len(h.DiffDetails) > 0 {
		out.DiffDetails = append([]string(nil), h.DiffDetails...)
	}
	if len(h.SecurityNotes) > 0 {
		out.SecurityNotes = append([]SecurityNote(nil), h.SecurityNotes...)
	}
	if len(h.Ports) > 0 {
		out.Ports = make([]PortRecord, len(h.Ports))
		for i, p := range h.Ports {
			pc := p
			if p.HTTP != nil {
				hc := *p.HTTP
				pc.HTTP = &hc
			}
			if p.TLS != nil {
				tc := *p.TLS
				if len(p.TLS.SANs) > 0 {
					tc.SANs = append([]string(nil), p.TLS.SANs...)
				}
				pc.TLS = &tc
			}
			out.Ports[i] = pc
		}
	}
	if len(h.MDNSServices) > 0 {
		out.MDNSServices = make([]MDNSServiceRecord, len(h.MDNSServices))
		for i, m := range h.MDNSServices {
			mc := m
			if len(m.TXT) > 0 {
				mc.TXT = make(map[string]string, len(m.TXT))
				for k, v := range m.TXT {
					mc.TXT[k] = v
				}
			}
			out.MDNSServices[i] = mc
		}
	}
	if h.UPnP != nil {
		uc := *h.UPnP
		if len(h.UPnP.Services) > 0 {
			uc.Services = append([]string(nil), h.UPnP.Services...)
		}
		out.UPnP = &uc
	}
	if h.SMB != nil {
		sc := *h.SMB
		out.SMB = &sc
	}
	if h.NetBIOS != nil {
		nc := *h.NetBIOS
		if len(h.NetBIOS.Names) > 0 {
			nc.Names = append([]string(nil), h.NetBIOS.Names...)
		}
		out.NetBIOS = &nc
	}
	if h.WSD != nil {
		wc := *h.WSD
		if len(h.WSD.Types) > 0 {
			wc.Types = append([]string(nil), h.WSD.Types...)
		}
		if len(h.WSD.XAddrs) > 0 {
			wc.XAddrs = append([]string(nil), h.WSD.XAddrs...)
		}
		out.WSD = &wc
	}
	if h.NTP != nil {
		ntpc := *h.NTP
		out.NTP = &ntpc
	}
	if h.SNMP != nil {
		snmpc := *h.SNMP
		out.SNMP = &snmpc
	}
	return out
}

func computeDiffAndBuildList(hosts map[string]*HostRecord, prev *ScanRun, meta map[string]HostMeta) []HostRecord {
	prevByKey := make(map[string]HostRecord)
	if prev != nil {
		for _, ph := range prev.Hosts {
			if ph.DiffStatus == DiffOffline {
				continue
			}
			prevByKey[ph.HostKey] = ph
		}
	}
	seenKeys := make(map[string]struct{}, len(hosts))
	out := make([]HostRecord, 0, len(hosts))
	for _, h := range hosts {
		seenKeys[h.HostKey] = struct{}{}
		if prev != nil {
			old, existed := prevByKey[h.HostKey]
			if !existed {
				h.DiffStatus = DiffNew
				h.DiffDetails = []string{"first_seen_in_scan"}
			} else {
				var diffs []string
				if old.IP != h.IP {
					diffs = append(diffs, fmt.Sprintf("ip:%s->%s", old.IP, h.IP))
				}
				oldPorts := portNumberSet(old.Ports)
				newPorts := portNumberSet(h.Ports)
				for p := range newPorts {
					if _, ok := oldPorts[p]; !ok {
						diffs = append(diffs, fmt.Sprintf("+port:%d", p))
					}
				}
				for p := range oldPorts {
					if _, ok := newPorts[p]; !ok {
						diffs = append(diffs, fmt.Sprintf("-port:%d", p))
					}
				}
				if len(diffs) > 0 {
					h.DiffStatus = DiffChanged
					h.DiffDetails = diffs
				}
			}
		}
		out = append(out, *h)
	}

	// Include offline ghost entries from previous scan.
	if prev != nil {
		for key, old := range prevByKey {
			if _, stillHere := seenKeys[key]; stillHere {
				continue
			}
			ghost := old
			ghost.Reachable = false
			ghost.DiffStatus = DiffOffline
			ghost.DiffDetails = []string{"offline_since_last_scan"}
			applyHostMeta(&ghost, meta)
			out = append(out, ghost)
		}
	}

	sort.Slice(out, func(i, j int) bool {
		if out[i].DiffStatus == DiffOffline && out[j].DiffStatus != DiffOffline {
			return false
		}
		if out[i].DiffStatus != DiffOffline && out[j].DiffStatus == DiffOffline {
			return true
		}
		ai, erri := netip.ParseAddr(out[i].IP)
		aj, errj := netip.ParseAddr(out[j].IP)
		if erri == nil && errj == nil {
			return ai.Compare(aj) < 0
		}
		return out[i].IP < out[j].IP
	})
	return out
}

func portNumberSet(ports []PortRecord) map[int]struct{} {
	s := make(map[int]struct{}, len(ports))
	for _, p := range ports {
		s[p.Port] = struct{}{}
	}
	return s
}

func computeSummary(hosts []HostRecord) ScanSummary {
	sum := ScanSummary{Categories: make(map[string]int)}
	for _, h := range hosts {
		sum.TotalHosts++
		if h.DiffStatus == DiffOffline {
			sum.OfflineHosts++
			continue
		}
		sum.OnlineHosts++
		if h.DiffStatus == DiffNew {
			sum.NewHosts++
		}
		if h.DiffStatus == DiffChanged {
			sum.ChangedHosts++
		}
		sum.TotalOpenPorts += len(h.Ports)
		for _, n := range h.SecurityNotes {
			if n.Severity == "warning" || n.Severity == "critical" {
				sum.SecurityWarnings++
			}
		}
		cat := h.Category
		if cat == "" {
			cat = CategoryUnknown
		}
		sum.Categories[cat]++
	}
	if len(sum.Categories) == 0 {
		sum.Categories = nil
	}
	return sum
}

func finalizeCancelled(run *ScanRun, hosts map[string]*HostRecord, startedAt time.Time, send func(string, string, *HostRecord, *ScanSummary, string)) *ScanRun {
	list := make([]HostRecord, 0, len(hosts))
	for _, h := range hosts {
		list = append(list, *h)
	}
	slices.SortFunc(list, func(a, b HostRecord) int { return strings.Compare(a.IP, b.IP) })
	run.Hosts = list
	run.Summary = computeSummary(list)
	run.Status = StatusCancelled
	run.Progress.Phase = PhaseCancelled
	finished := time.Now().UTC()
	run.FinishedAt = &finished
	run.DurationMS = finished.Sub(startedAt).Milliseconds()
	send("cancelled", PhaseCancelled, nil, &run.Summary, "")
	return run
}
