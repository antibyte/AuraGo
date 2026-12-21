package radar

import "time"

// ScanMode selects the scan depth.
type ScanMode string

const (
	ScanModeQuick ScanMode = "quick"
	ScanModeDeep  ScanMode = "deep"
)

// PortProfile selects which TCP port set a deep scan probes.
type PortProfile string

const (
	PortProfileHomelab250 PortProfile = "homelab_250"
	PortProfileTop1000    PortProfile = "top_1000"
	PortProfileCustom     PortProfile = "custom"
)

// SpeedProfile controls probe concurrency and timeouts.
type SpeedProfile string

const (
	SpeedPolite   SpeedProfile = "polite"
	SpeedBalanced SpeedProfile = "balanced"
	SpeedFast     SpeedProfile = "fast"
)

// Scan statuses.
const (
	StatusRunning    = "running"
	StatusCancelling = "cancelling"
	StatusCompleted  = "completed"
	StatusCancelled  = "cancelled"
	StatusFailed     = "failed"
)

// Scan phases.
const (
	PhaseInit       = "init"
	PhaseARP        = "arp"
	PhasePing       = "ping"
	PhaseDiscovery  = "discovery"
	PhasePorts      = "ports"
	PhaseDeep       = "deep"
	PhaseCorrelate  = "correlate"
	PhaseCompleted  = "completed"
	PhaseCancelled  = "cancelled"
	PhaseFailed     = "failed"
)

// Diff statuses.
const (
	DiffNew     = "new"
	DiffChanged = "changed"
	DiffOffline = "offline"
)

// Device categories.
const (
	CategoryRouter        = "router"
	CategoryServer        = "server"
	CategoryNAS           = "nas"
	CategoryWorkstation   = "workstation"
	CategoryLaptop        = "laptop"
	CategoryPhone         = "phone"
	CategoryTablet        = "tablet"
	CategorySmartTV       = "smart_tv"
	CategorySpeaker       = "speaker"
	CategoryPrinter       = "printer"
	CategoryCamera        = "camera"
	CategoryIoT           = "iot"
	CategorySmartHome     = "smarthome"
	CategoryConsole       = "console"
	CategoryNetworkSwitch = "network_switch"
	CategoryVMContainer   = "vm_container"
	CategoryUnknown       = "unknown"
)

// InterfaceInfo describes a local network interface suitable for scanning.
type InterfaceInfo struct {
	Name        string   `json:"name"`
	IPv4        string   `json:"ipv4"`
	CIDR        string   `json:"cidr"`
	IPv6s       []string `json:"ipv6s,omitempty"`
	MAC         string   `json:"mac,omitempty"`
	Gateway     string   `json:"gateway,omitempty"`
	MTU         int      `json:"mtu,omitempty"`
	IsDefault   bool     `json:"is_default"`
	IsVirtual   bool     `json:"is_virtual"`
	IsDocker    bool     `json:"is_docker"`
	IsTailscale bool     `json:"is_tailscale"`
	HostCount   int      `json:"host_count"`
}

// DockerNetworkNotice informs the UI when AuraGo runs in a bridge-isolated container.
type DockerNetworkNotice struct {
	InDocker    bool   `json:"in_docker"`
	NetworkMode string `json:"network_mode"` // "native", "host", "bridge"
	LimitedL2   bool   `json:"limited_l2"`
}

// ScanRequest configures a Quick or Deep network scan.
type ScanRequest struct {
	ScanID               string       `json:"-"`
	Mode                 ScanMode     `json:"mode"`
	Subnet               string       `json:"subnet,omitempty"`
	PortProfile          PortProfile  `json:"port_profile,omitempty"`
	CustomPorts          string       `json:"custom_ports,omitempty"`
	Speed                SpeedProfile `json:"speed,omitempty"`
	EnableSNMP           bool         `json:"enable_snmp,omitempty"`
	AllowLoopbackForTest bool         `json:"-"`
}

// HostProbeOptions configures a single-host deep probe.
type HostProbeOptions struct {
	PortProfile          PortProfile  `json:"port_profile,omitempty"`
	CustomPorts          string       `json:"custom_ports,omitempty"`
	Speed                SpeedProfile `json:"speed,omitempty"`
	EnableSNMP           bool         `json:"enable_snmp,omitempty"`
	AllowLoopbackForTest bool         `json:"-"`
}

// ScanProgress tracks real-time progress across scan phases.
type ScanProgress struct {
	Phase           string   `json:"phase"`
	CompletedPhases []string `json:"completed_phases,omitempty"`
	TotalTargets    int      `json:"total_targets"`
	ScannedTargets  int      `json:"scanned_targets"`
	HostsFound      int      `json:"hosts_found"`
	PortsFound      int      `json:"ports_found"`
	ActiveHost      string   `json:"active_host,omitempty"`
	ActiveProbe     string   `json:"active_probe,omitempty"`
	Percent         int      `json:"percent"`
	ElapsedMS       int64    `json:"elapsed_ms"`
}

// HostnameEntry pairs a discovered hostname with its authoritative source.
type HostnameEntry struct {
	Value  string `json:"value"`
	Source string `json:"source"` // rdns, mdns, netbios, upnp, tls, smb, snmp, fritzbox, inventory, infra
}

// HTTPInfo holds sanitized HTTP/HTTPS response metadata.
type HTTPInfo struct {
	Scheme           string `json:"scheme"`
	StatusCode       int    `json:"status_code"`
	Server           string `json:"server,omitempty"`
	PoweredBy        string `json:"powered_by,omitempty"`
	Title            string `json:"title,omitempty"`
	AppName          string `json:"app_name,omitempty"`
	RedirectLocation string `json:"redirect_location,omitempty"`
}

// TLSInfo holds read-only TLS certificate metadata.
type TLSInfo struct {
	Version      string    `json:"version,omitempty"`
	CipherSuite  string    `json:"cipher_suite,omitempty"`
	SubjectCN    string    `json:"subject_cn,omitempty"`
	Issuer       string    `json:"issuer,omitempty"`
	SANs         []string  `json:"sans,omitempty"`
	NotBefore    time.Time `json:"not_before,omitempty"`
	NotAfter     time.Time `json:"not_after,omitempty"`
	SelfSigned   bool      `json:"self_signed"`
	Expired      bool      `json:"expired"`
	ExpiringSoon bool      `json:"expiring_soon"`
}

// PortRecord describes one discovered open port and its fingerprint.
type PortRecord struct {
	Port     int       `json:"port"`
	Protocol string    `json:"protocol"` // tcp, udp
	State    string    `json:"state"`    // open
	Service  string    `json:"service,omitempty"`
	Product  string    `json:"product,omitempty"`
	Version  string    `json:"version,omitempty"`
	Banner   string    `json:"banner,omitempty"`
	HTTP     *HTTPInfo `json:"http,omitempty"`
	TLS      *TLSInfo  `json:"tls,omitempty"`
}

// MDNSServiceRecord represents a resolved mDNS / DNS-SD service instance.
type MDNSServiceRecord struct {
	Instance    string            `json:"instance"`
	ServiceType string            `json:"service_type"`
	Domain      string            `json:"domain,omitempty"`
	Host        string            `json:"host,omitempty"`
	Port        int               `json:"port,omitempty"`
	TXT         map[string]string `json:"txt,omitempty"`
}

// UPnPInfo represents sanitized UPnP/SSDP root device metadata.
type UPnPInfo struct {
	FriendlyName     string   `json:"friendly_name,omitempty"`
	DeviceType       string   `json:"device_type,omitempty"`
	Manufacturer     string   `json:"manufacturer,omitempty"`
	ModelName        string   `json:"model_name,omitempty"`
	ModelDescription string   `json:"model_description,omitempty"`
	ModelNumber      string   `json:"model_number,omitempty"`
	SerialNumber     string   `json:"serial_number,omitempty"`
	PresentationURL  string   `json:"presentation_url,omitempty"`
	Services         []string `json:"services,omitempty"`
}

// SMBInfo captures unauthenticated SMB2/NTLM challenge metadata.
type SMBInfo struct {
	ComputerName string `json:"computer_name,omitempty"`
	DomainName   string `json:"domain_name,omitempty"`
	DNSComputer  string `json:"dns_computer,omitempty"`
	DNSDomain    string `json:"dns_domain,omitempty"`
	OSVersion    string `json:"os_version,omitempty"`
	Dialect      string `json:"dialect,omitempty"`
}

// NetBIOSInfo holds RFC 1002 NBSTAT node status information.
type NetBIOSInfo struct {
	Name      string   `json:"name,omitempty"`
	Workgroup string   `json:"workgroup,omitempty"`
	MAC       string   `json:"mac,omitempty"`
	Names     []string `json:"names,omitempty"`
}

// WSDInfo captures WS-Discovery probe response data (ONVIF / WSD).
type WSDInfo struct {
	Types  []string `json:"types,omitempty"`
	XAddrs []string `json:"xaddrs,omitempty"`
}

// NTPInfo holds basic NTP server metadata.
type NTPInfo struct {
	Stratum int    `json:"stratum,omitempty"`
	Version int    `json:"version,omitempty"`
	RefID   string `json:"ref_id,omitempty"`
}

// SNMPInfo holds opt-in read-only SNMP v1/v2c system information.
type SNMPInfo struct {
	SysDescr    string `json:"sys_descr,omitempty"`
	SysName     string `json:"sys_name,omitempty"`
	SysObjectID string `json:"sys_object_id,omitempty"`
	SysUpTime   string `json:"sys_up_time,omitempty"`
}

// SecurityNote is a passive security hygiene observation for a device.
type SecurityNote struct {
	Code     string `json:"code"`
	Severity string `json:"severity"` // critical, warning, info
	Title    string `json:"title"`
	Detail   string `json:"detail"`
	Port     int    `json:"port,omitempty"`
}

// HostRecord contains all discovered facts about a single LAN device.
type HostRecord struct {
	HostKey          string              `json:"host_key"`
	IP               string              `json:"ip"`
	IPv6s            []string            `json:"ipv6s,omitempty"`
	MAC              string              `json:"mac,omitempty"`
	Vendor           string              `json:"vendor,omitempty"`
	MACRandomized    bool                `json:"mac_randomized,omitempty"`
	Hostnames        []HostnameEntry     `json:"hostnames,omitempty"`
	DisplayName      string              `json:"display_name"`
	CustomLabel      string              `json:"custom_label,omitempty"`
	Notes            string              `json:"notes,omitempty"`
	Trusted          bool                `json:"trusted,omitempty"`
	Category         string              `json:"category"`
	Confidence       int                 `json:"confidence"`
	Evidence         []string            `json:"evidence,omitempty"`
	OSGuess          string              `json:"os_guess,omitempty"`
	OSFamily         string              `json:"os_family,omitempty"`
	TTL              int                 `json:"ttl,omitempty"`
	RTTMinMS         float64             `json:"rtt_min_ms,omitempty"`
	RTTAvgMS         float64             `json:"rtt_avg_ms,omitempty"`
	RTTMaxMS         float64             `json:"rtt_max_ms,omitempty"`
	RTTJitterMS      float64             `json:"rtt_jitter_ms,omitempty"`
	PacketLoss       float64             `json:"packet_loss,omitempty"`
	Reachable        bool                `json:"reachable"`
	DiscoverySources []string            `json:"discovery_sources,omitempty"`
	IsSelf           bool                `json:"is_self,omitempty"`
	IsGateway        bool                `json:"is_gateway,omitempty"`
	Ports            []PortRecord        `json:"ports,omitempty"`
	MDNSServices     []MDNSServiceRecord `json:"mdns_services,omitempty"`
	UPnP             *UPnPInfo           `json:"upnp,omitempty"`
	SMB              *SMBInfo            `json:"smb,omitempty"`
	NetBIOS          *NetBIOSInfo        `json:"netbios,omitempty"`
	WSD              *WSDInfo            `json:"wsd,omitempty"`
	NTP              *NTPInfo            `json:"ntp,omitempty"`
	SNMP             *SNMPInfo           `json:"snmp,omitempty"`
	SecurityNotes    []SecurityNote      `json:"security_notes,omitempty"`
	InventoryID      string              `json:"inventory_id,omitempty"`
	InventoryName    string              `json:"inventory_name,omitempty"`
	InfraNodeID      string              `json:"infra_node_id,omitempty"`
	FritzInterface   string              `json:"fritz_interface,omitempty"`
	DiffStatus       string              `json:"diff_status,omitempty"`
	DiffDetails      []string            `json:"diff_details,omitempty"`
	FirstSeen        time.Time           `json:"first_seen,omitempty"`
	LastSeen         time.Time           `json:"last_seen,omitempty"`
}

// ScanSummary aggregates counts for quick rendering and agent answers.
type ScanSummary struct {
	TotalHosts       int            `json:"total_hosts"`
	OnlineHosts      int            `json:"online_hosts"`
	NewHosts         int            `json:"new_hosts"`
	ChangedHosts     int            `json:"changed_hosts"`
	OfflineHosts     int            `json:"offline_hosts"`
	TotalOpenPorts   int            `json:"total_open_ports"`
	SecurityWarnings int            `json:"security_warnings"`
	Categories       map[string]int `json:"categories,omitempty"`
}

// ScanRun represents one complete or active Radar scan.
type ScanRun struct {
	ID         string       `json:"id"`
	Mode       ScanMode     `json:"mode"`
	Subnet     string       `json:"subnet"`
	Interface  string       `json:"interface,omitempty"`
	Status     string       `json:"status"`
	StartedAt  time.Time    `json:"started_at"`
	FinishedAt *time.Time   `json:"finished_at,omitempty"`
	DurationMS int64        `json:"duration_ms,omitempty"`
	Progress   ScanProgress `json:"progress"`
	Summary    ScanSummary  `json:"summary"`
	Hosts      []HostRecord `json:"hosts,omitempty"`
	Error      string       `json:"error,omitempty"`
}

// ScanListItem is a compact header entry for scan history dropdowns.
type ScanListItem struct {
	ID         string      `json:"id"`
	Mode       ScanMode    `json:"mode"`
	Subnet     string      `json:"subnet"`
	Interface  string      `json:"interface,omitempty"`
	Status     string      `json:"status"`
	StartedAt  time.Time   `json:"started_at"`
	FinishedAt *time.Time  `json:"finished_at,omitempty"`
	DurationMS int64       `json:"duration_ms,omitempty"`
	Summary    ScanSummary `json:"summary"`
}

// ScanEvent is streamed to UI clients over SSE during a scan.
type ScanEvent struct {
	Seq       uint64        `json:"seq"`
	Type      string        `json:"type"` // phase, progress, probe_active, host_discovered, host_updated, completed, cancelled, error
	ScanID    string        `json:"scan_id"`
	Phase     string        `json:"phase,omitempty"`
	Progress  *ScanProgress `json:"progress,omitempty"`
	Host      *HostRecord   `json:"host,omitempty"`
	Summary   *ScanSummary  `json:"summary,omitempty"`
	Error     string        `json:"error,omitempty"`
	Timestamp time.Time     `json:"timestamp"`
}

// HostMeta stores user-owned persistent metadata per device key.
type HostMeta struct {
	HostKey     string    `json:"host_key"`
	MAC         string    `json:"mac,omitempty"`
	IP          string    `json:"ip,omitempty"`
	CustomLabel string    `json:"custom_label,omitempty"`
	Notes       string    `json:"notes,omitempty"`
	Trusted     bool      `json:"trusted"`
	FirstSeen   time.Time `json:"first_seen,omitempty"`
	LastSeen    time.Time `json:"last_seen,omitempty"`
	UpdatedAt   time.Time `json:"updated_at,omitempty"`
}

// PingSample is one ICMP/TCP ping measurement in a live ping sequence.
type PingSample struct {
	Seq     int     `json:"seq"`
	RTTMS   float64 `json:"rtt_ms"`
	TTL     int     `json:"ttl,omitempty"`
	Success bool    `json:"success"`
	Method  string  `json:"method,omitempty"`
	Error   string  `json:"error,omitempty"`
}

// PingReport summarizes a bounded live ping check.
type PingReport struct {
	Host       string       `json:"host"`
	Samples    []PingSample `json:"samples"`
	Sent       int          `json:"sent"`
	Received   int          `json:"received"`
	PacketLoss float64      `json:"packet_loss"`
	MinMS      float64      `json:"min_ms"`
	AvgMS      float64      `json:"avg_ms"`
	MaxMS      float64      `json:"max_ms"`
	JitterMS   float64      `json:"jitter_ms"`
}

// NeighborEntry represents a single OS ARP/NDP cache record.
type NeighborEntry struct {
	IP        string
	MAC       string
	Interface string
	IsIPv6    bool
}

// CorrelatedDevice describes an existing record from Inventory, Infra, or FRITZ!Box.
type CorrelatedDevice struct {
	IP             string
	MAC            string
	Hostname       string
	Source         string // inventory, infra, fritzbox
	InventoryID    string
	InventoryName  string
	InfraNodeID    string
	FritzInterface string
	Active         bool
}

// Correlator optionally enriches discovered devices with AuraGo ecosystem data.
type Correlator interface {
	CorrelateDevices() []CorrelatedDevice
}
