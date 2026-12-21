package radar

import (
	"context"
	"fmt"
	"net"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const MaxCustomPorts = 4096

// QuickPorts lists high-signal LAN/homelab TCP ports scanned in Quick mode.
var QuickPorts = []int{
	21, 22, 23, 25, 53, 80, 111, 135, 139, 443, 445, 515, 548, 554, 631,
	1883, 3306, 3389, 5000, 5357, 5900, 8006, 8080, 8096, 8123, 8443, 9100, 62078,
}

// Homelab250Ports covers common homelab, virtualization, storage, media, IoT, DB, and network admin TCP ports.
var Homelab250Ports = []int{
	20, 21, 22, 23, 25, 26, 37, 49, 53, 67, 68, 69, 79, 80, 81, 82, 83, 88, 99, 102,
	110, 111, 113, 119, 123, 135, 137, 138, 139, 143, 161, 179, 199, 264, 389, 427, 443, 444, 445, 464,
	465, 500, 502, 512, 513, 514, 515, 543, 544, 548, 554, 587, 593, 623, 631, 636, 646, 853, 873, 902,
	989, 990, 992, 993, 995, 1024, 1025, 1026, 1080, 1194, 1241, 1311, 1433, 1434, 1521, 1720, 1723, 1812, 1880, 1883,
	1884, 1900, 1935, 2000, 2049, 2082, 2083, 2086, 2087, 2121, 2181, 2222, 2375, 2376, 2379, 2380, 2483, 2484, 3000, 3001,
	3128, 3260, 3268, 3306, 3307, 3389, 3478, 3493, 3535, 3689, 3690, 3702, 4000, 4200, 4369, 4443, 4500, 4505, 4506, 4840,
	4899, 5000, 5001, 5005, 5006, 5044, 5060, 5061, 5141, 5222, 5223, 5353, 5355, 5357, 5432, 5433, 5555, 5601, 5671, 5672,
	5800, 5900, 5901, 5902, 5984, 5985, 5986, 6000, 6052, 6053, 6379, 6380, 6443, 6514, 6566, 6667, 6690, 6697, 6789, 6881,
	7000, 7001, 7070, 7100, 7125, 7443, 7474, 7547, 7687, 7878, 8000, 8001, 8005, 8006, 8007, 8008, 8009, 8010, 8020, 8043,
	8060, 8080, 8081, 8082, 8083, 8084, 8086, 8088, 8089, 8090, 8091, 8095, 8096, 8112, 8123, 8126, 8181, 8200, 8222, 8291,
	8333, 8384, 8443, 8444, 8448, 8500, 8554, 8686, 8765, 8800, 8834, 8880, 8883, 8888, 8889, 8920, 8989, 9000, 9001, 9009,
	9042, 9080, 9090, 9091, 9092, 9100, 9117, 9197, 9200, 9300, 9418, 9443, 9696, 9993, 9999, 10000, 10001, 10050, 10051, 10250,
	11211, 11434, 15672, 16000, 18080, 19999, 25565, 27017, 28015, 32400, 32469, 34962, 49152, 49153, 51413, 51820, 55443, 62078,
}

var wellKnownServices = map[int]string{
	20: "FTP-Data", 21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP", 37: "Time",
	49: "TACACS", 53: "DNS", 69: "TFTP", 80: "HTTP", 81: "HTTP-Proxy", 88: "Kerberos",
	102: "S7comm", 110: "POP3", 111: "RPCBind", 119: "NNTP", 123: "NTP", 135: "MSRPC",
	139: "NetBIOS-SSN", 143: "IMAP", 161: "SNMP", 179: "BGP", 389: "LDAP", 427: "SLP",
	443: "HTTPS", 445: "SMB", 465: "SMTPS", 500: "IKE", 502: "Modbus", 514: "Syslog",
	515: "LPD", 548: "AFP", 554: "RTSP", 587: "SMTP-Sub", 623: "IPMI", 631: "IPP",
	636: "LDAPS", 853: "DoT", 873: "Rsync", 902: "VMware", 993: "IMAPS", 995: "POP3S",
	1080: "SOCKS", 1194: "OpenVPN", 1311: "Dell-iDRAC", 1433: "MSSQL", 1521: "Oracle",
	1723: "PPTP", 1880: "Node-RED", 1883: "MQTT", 1900: "SSDP", 1935: "RTMP", 2049: "NFS",
	2222: "SSH-Alt", 2375: "Docker", 2376: "Docker-TLS", 2379: "etcd", 3000: "Grafana/Web",
	3001: "Uptime-Kuma/Web", 3128: "Squid", 3260: "iSCSI", 3268: "LDAP-GC", 3306: "MySQL",
	3389: "RDP", 3493: "NUT-UPS", 3689: "DAAP", 3690: "SVN", 4443: "HTTPS-Alt", 4840: "OPC-UA",
	5000: "DSM/HTTP", 5001: "DSM/HTTPS", 5005: "WebDAV", 5006: "WebDAVS", 5060: "SIP",
	5061: "SIPS", 5355: "LLMNR", 5357: "WSDAPI", 5432: "PostgreSQL", 5555: "ADB",
	5601: "Kibana", 5672: "AMQP", 5900: "VNC", 5901: "VNC-1", 5984: "CouchDB",
	5985: "WinRM", 5986: "WinRM-S", 6052: "ESPHome", 6053: "ESPHome-API", 6379: "Redis",
	6443: "K8s-API", 6514: "Syslog-TLS", 6690: "Synology-Drive", 6789: "UniFi-Speed",
	7000: "AirPlay", 7125: "Moonraker", 7443: "HTTPS-Alt", 7547: "TR-069", 7878: "Radarr",
	8000: "HTTP-Alt", 8006: "Proxmox-VE", 8007: "Proxmox-BS", 8008: "Chromecast",
	8009: "Chromecast-TLS", 8060: "Roku", 8080: "HTTP-Alt", 8081: "HTTP-Alt",
	8086: "InfluxDB", 8088: "HTTP-Alt", 8096: "Jellyfin", 8123: "Home-Assistant",
	8200: "Vault", 8291: "MikroTik-Winbox", 8333: "Bitcoin", 8384: "Syncthing",
	8443: "HTTPS-Alt", 8554: "RTSP-Alt", 8883: "MQTT-TLS", 8888: "HTTP-Alt",
	8920: "Jellyfin-TLS", 8989: "Sonarr", 9000: "Portainer", 9090: "Prometheus/Cockpit",
	9091: "Transmission", 9100: "JetDirect", 9117: "Jackett", 9200: "Elasticsearch",
	9418: "Git", 9443: "HTTPS-Alt", 9696: "Prowlarr", 9993: "ZeroTier", 10000: "Webmin",
	10001: "UniFi-Discovery", 10050: "Zabbix-Agent", 10250: "Kubelet", 11211: "Memcached",
	11434: "Ollama", 15672: "RabbitMQ", 19999: "Netdata", 25565: "Minecraft",
	27017: "MongoDB", 32400: "Plex", 51413: "BitTorrent", 51820: "WireGuard",
	62078: "iOS-Lockdown",
}

// ResolvePortList expands a scan mode and port profile into a deduplicated sorted TCP port list.
func ResolvePortList(mode ScanMode, profile PortProfile, custom string) ([]int, error) {
	if mode == ScanModeQuick {
		out := make([]int, len(QuickPorts))
		copy(out, QuickPorts)
		return out, nil
	}
	switch profile {
	case "", PortProfileHomelab250:
		out := make([]int, len(Homelab250Ports))
		copy(out, Homelab250Ports)
		return out, nil
	case PortProfileTop1000:
		return buildTop1000Ports(), nil
	case PortProfileCustom:
		return ParseCustomPorts(custom)
	default:
		return nil, fmt.Errorf("unknown port profile %q", profile)
	}
}

func buildTop1000Ports() []int {
	seen := make(map[int]struct{}, 1024)
	for _, p := range Homelab250Ports {
		seen[p] = struct{}{}
	}
	for p := 1; p <= 1024 && len(seen) < 1000; p++ {
		seen[p] = struct{}{}
	}
	out := make([]int, 0, len(seen))
	for p := range seen {
		out = append(out, p)
	}
	sort.Ints(out)
	return out
}

// ParseCustomPorts parses comma-separated ports and ranges (e.g. "22,80,8000-8100").
func ParseCustomPorts(spec string) ([]int, error) {
	trimmed := strings.TrimSpace(spec)
	if trimmed == "" {
		out := make([]int, len(Homelab250Ports))
		copy(out, Homelab250Ports)
		return out, nil
	}
	seen := make(map[int]struct{})
	for _, part := range strings.Split(trimmed, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if startStr, endStr, isRange := strings.Cut(part, "-"); isRange {
			start, err := strconv.Atoi(strings.TrimSpace(startStr))
			if err != nil {
				return nil, fmt.Errorf("invalid port range start %q", startStr)
			}
			end, err := strconv.Atoi(strings.TrimSpace(endStr))
			if err != nil {
				return nil, fmt.Errorf("invalid port range end %q", endStr)
			}
			if start < 1 || end > 65535 || start > end {
				return nil, fmt.Errorf("port range out of bounds: %d-%d", start, end)
			}
			for p := start; p <= end; p++ {
				seen[p] = struct{}{}
				if len(seen) > MaxCustomPorts {
					return nil, fmt.Errorf("too many ports requested (maximum %d)", MaxCustomPorts)
				}
			}
		} else {
			p, err := strconv.Atoi(part)
			if err != nil || p < 1 || p > 65535 {
				return nil, fmt.Errorf("invalid port %q", part)
			}
			seen[p] = struct{}{}
			if len(seen) > MaxCustomPorts {
				return nil, fmt.Errorf("too many ports requested (maximum %d)", MaxCustomPorts)
			}
		}
	}
	if len(seen) == 0 {
		return nil, fmt.Errorf("no valid ports specified")
	}
	out := make([]int, 0, len(seen))
	for p := range seen {
		out = append(out, p)
	}
	sort.Ints(out)
	return out, nil
}

func portScanWorkers(speed SpeedProfile) int {
	switch speed {
	case SpeedPolite:
		return 16
	case SpeedFast:
		return 80
	default:
		return 40
	}
}

func portTimeout(speed SpeedProfile, mode ScanMode) time.Duration {
	if mode == ScanModeQuick {
		if speed == SpeedFast {
			return 250 * time.Millisecond
		}
		return 350 * time.Millisecond
	}
	switch speed {
	case SpeedPolite:
		return 800 * time.Millisecond
	case SpeedFast:
		return 350 * time.Millisecond
	default:
		return 550 * time.Millisecond
	}
}

// scanHostTCPPorts concurrently dials TCP ports on ipStr and returns sorted open PortRecords.
func scanHostTCPPorts(ctx context.Context, ipStr string, ports []int, speed SpeedProfile, mode ScanMode) []PortRecord {
	if len(ports) == 0 {
		return nil
	}
	workers := portScanWorkers(speed)
	if workers > len(ports) {
		workers = len(ports)
	}
	timeout := portTimeout(speed, mode)
	dialer := net.Dialer{Timeout: timeout}

	jobs := make(chan int, len(ports))
	for _, p := range ports {
		jobs <- p
	}
	close(jobs)

	var mu sync.Mutex
	var open []PortRecord
	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for port := range jobs {
				if ctx.Err() != nil {
					return
				}
				conn, err := dialer.DialContext(ctx, "tcp", net.JoinHostPort(ipStr, strconv.Itoa(port)))
				if err != nil {
					continue
				}
				conn.Close()
				svc := wellKnownServices[port]
				if svc == "" {
					svc = "TCP/" + strconv.Itoa(port)
				}
				mu.Lock()
				open = append(open, PortRecord{
					Port:     port,
					Protocol: "tcp",
					State:    "open",
					Service:  svc,
				})
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	sort.Slice(open, func(i, j int) bool { return open[i].Port < open[j].Port })
	return open
}
