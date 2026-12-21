package radar

import (
	"strings"
)

// classifyHost assigns a canonical device category, confidence score, evidence
// tags, and refined OS guess using all gathered signals.
func classifyHost(h *HostRecord) {
	scores := make(map[string]int)
	var evidence []string
	addScore := func(cat string, pts int, reason string) {
		scores[cat] += pts
		if reason != "" {
			evidence = appendUniqueString(evidence, reason)
		}
	}

	if h.IsGateway {
		addScore(CategoryRouter, 80, "default_gateway")
	}

	vendor := strings.ToLower(h.Vendor)
	switch {
	case strings.Contains(vendor, "avm"):
		addScore(CategoryRouter, 55, "oui:avm")
	case strings.Contains(vendor, "mikrotik"):
		addScore(CategoryRouter, 45, "oui:mikrotik")
	case strings.Contains(vendor, "ubiquiti"):
		addScore(CategoryNetworkSwitch, 35, "oui:ubiquiti")
		addScore(CategoryRouter, 25, "")
	case strings.Contains(vendor, "netgear"), strings.Contains(vendor, "tp-link"), strings.Contains(vendor, "cisco"):
		addScore(CategoryNetworkSwitch, 25, "oui:network")
		addScore(CategoryRouter, 20, "")
	case strings.Contains(vendor, "synology"), strings.Contains(vendor, "qnap"):
		addScore(CategoryNAS, 65, "oui:nas")
	case strings.Contains(vendor, "espressif"), strings.Contains(vendor, "tuya"):
		addScore(CategoryIoT, 55, "oui:iot")
		addScore(CategorySmartHome, 25, "")
	case strings.Contains(vendor, "shelly"), strings.Contains(vendor, "signify"), strings.Contains(vendor, "philips hue"), strings.Contains(vendor, "bosch smart"):
		addScore(CategorySmartHome, 65, "oui:smarthome")
	case strings.Contains(vendor, "sonos"):
		addScore(CategorySpeaker, 70, "oui:sonos")
	case strings.Contains(vendor, "hikvision"), strings.Contains(vendor, "dahua"), strings.Contains(vendor, "reolink"), strings.Contains(vendor, "axis"):
		addScore(CategoryCamera, 70, "oui:camera")
	case strings.Contains(vendor, "brother"), strings.Contains(vendor, "epson"), strings.Contains(vendor, "canon"):
		addScore(CategoryPrinter, 60, "oui:printer")
	case strings.Contains(vendor, "raspberry pi"):
		addScore(CategoryServer, 40, "oui:raspberry_pi")
		addScore(CategoryIoT, 20, "")
	case strings.Contains(vendor, "vmware"), strings.Contains(vendor, "qemu"), strings.Contains(vendor, "virtualbox"), strings.Contains(vendor, "xen"), strings.Contains(vendor, "docker"), strings.Contains(vendor, "hyper-v"):
		addScore(CategoryVMContainer, 65, "oui:virtual")
	case strings.Contains(vendor, "nintendo"), strings.Contains(vendor, "sony interactive"), strings.Contains(vendor, "xbox"):
		addScore(CategoryConsole, 70, "oui:console")
	case strings.Contains(vendor, "samsung"), strings.Contains(vendor, "lg electronics"):
		addScore(CategorySmartTV, 25, "oui:display")
		addScore(CategoryPhone, 15, "")
	case strings.Contains(vendor, "apple"):
		addScore(CategoryLaptop, 20, "oui:apple")
		addScore(CategoryPhone, 20, "")
	case strings.Contains(vendor, "google nest"), strings.Contains(vendor, "amazon"):
		addScore(CategorySpeaker, 30, "oui:smart_speaker")
		addScore(CategoryIoT, 25, "")
	case strings.Contains(vendor, "dell"), strings.Contains(vendor, "lenovo"), strings.Contains(vendor, "intel"), strings.Contains(vendor, "asustek"), strings.Contains(vendor, "msi"):
		addScore(CategoryWorkstation, 25, "oui:pc")
	}

	// Open ports and HTTP app fingerprints
	for _, p := range h.Ports {
		switch p.Port {
		case 8006, 8007:
			addScore(CategoryServer, 70, "port:proxmox")
			if h.OSGuess == "" {
				h.OSGuess = "Proxmox VE (Debian)"
				h.OSFamily = "unix"
			}
		case 5000, 5001, 6690:
			if p.HTTP != nil && strings.Contains(strings.ToLower(p.HTTP.AppName), "synology") {
				addScore(CategoryNAS, 80, "app:synology_dsm")
			}
		case 8123:
			addScore(CategorySmartHome, 65, "port:home_assistant")
		case 6052, 6053:
			addScore(CategoryIoT, 60, "port:esphome")
		case 1883, 8883:
			addScore(CategorySmartHome, 45, "port:mqtt")
		case 9100, 515, 631:
			addScore(CategoryPrinter, 50, "port:printing")
		case 554, 8554:
			addScore(CategoryCamera, 60, "port:rtsp")
		case 62078:
			addScore(CategoryPhone, 65, "port:ios_lockdown")
			if h.OSGuess == "" {
				h.OSGuess = "iOS / iPadOS"
				h.OSFamily = "apple"
			}
		case 3389:
			addScore(CategoryWorkstation, 45, "port:rdp")
			if h.OSGuess == "" {
				h.OSGuess = "Windows"
				h.OSFamily = "windows"
			}
		case 445:
			addScore(CategoryWorkstation, 20, "port:smb")
			addScore(CategoryNAS, 20, "")
		case 22, 2375, 2376, 6443, 9000, 9090, 2049:
			addScore(CategoryServer, 22, "port:server")
		case 8008, 8009:
			addScore(CategorySmartTV, 40, "port:chromecast")
		case 8060:
			addScore(CategorySmartTV, 55, "port:roku")
		case 8291:
			addScore(CategoryRouter, 65, "port:mikrotik_winbox")
		case 32400, 8096:
			addScore(CategoryServer, 35, "port:media_server")
		}
		if p.HTTP != nil && p.HTTP.AppName != "" {
			app := strings.ToLower(p.HTTP.AppName)
			switch {
			case strings.Contains(app, "fritz"), strings.Contains(app, "opnsense"), strings.Contains(app, "pfsense"), strings.Contains(app, "openwrt"), strings.Contains(app, "mikrotik"):
				addScore(CategoryRouter, 80, "app:"+app)
			case strings.Contains(app, "synology"), strings.Contains(app, "truenas"), strings.Contains(app, "qnap"):
				addScore(CategoryNAS, 80, "app:"+app)
			case strings.Contains(app, "esphome"), strings.Contains(app, "tasmota"), strings.Contains(app, "shelly"):
				addScore(CategorySmartHome, 75, "app:"+app)
			case strings.Contains(app, "home assistant"):
				addScore(CategorySmartHome, 70, "app:home_assistant")
			case strings.Contains(app, "proxmox"), strings.Contains(app, "portainer"), strings.Contains(app, "grafana"), strings.Contains(app, "pi-hole"), strings.Contains(app, "adguard"), strings.Contains(app, "cockpit"):
				addScore(CategoryServer, 55, "app:"+app)
			case strings.Contains(app, "unifi"):
				addScore(CategoryNetworkSwitch, 55, "app:unifi")
			case strings.Contains(app, "cups"):
				addScore(CategoryPrinter, 60, "app:cups")
			}
		}
		if strings.Contains(strings.ToLower(p.Banner), "ubuntu") && h.OSGuess == "" {
			h.OSGuess = "Ubuntu Linux"
			h.OSFamily = "unix"
		} else if strings.Contains(strings.ToLower(p.Banner), "debian") && h.OSGuess == "" {
			h.OSGuess = "Debian Linux"
			h.OSFamily = "unix"
		} else if strings.Contains(strings.ToLower(p.Banner), "dropbear") && h.OSGuess == "" {
			h.OSGuess = "Embedded Linux (Dropbear)"
			h.OSFamily = "unix"
		}
	}

	// mDNS services
	for _, svc := range h.MDNSServices {
		st := strings.ToLower(svc.ServiceType)
		switch {
		case strings.Contains(st, "_esphomelib"), strings.Contains(st, "_hap"), strings.Contains(st, "_matter"), strings.Contains(st, "_home-assistant"):
			addScore(CategorySmartHome, 55, "mdns:"+st)
		case strings.Contains(st, "_ipp"), strings.Contains(st, "_printer"), strings.Contains(st, "_pdl-datastream"):
			addScore(CategoryPrinter, 65, "mdns:"+st)
		case strings.Contains(st, "_airplay"), strings.Contains(st, "_googlecast"):
			addScore(CategorySmartTV, 45, "mdns:"+st)
		case strings.Contains(st, "_raop"), strings.Contains(st, "_sonos"), strings.Contains(st, "_spotify-connect"):
			addScore(CategorySpeaker, 50, "mdns:"+st)
		case strings.Contains(st, "_workstation"), strings.Contains(st, "_afpovertcp"):
			addScore(CategoryWorkstation, 35, "mdns:"+st)
		case strings.Contains(st, "_ssh"), strings.Contains(st, "_sftp"):
			addScore(CategoryServer, 20, "mdns:"+st)
		case strings.Contains(st, "_rtsp"):
			addScore(CategoryCamera, 55, "mdns:"+st)
		}
	}

	// UPnP metadata
	if h.UPnP != nil {
		dt := strings.ToLower(h.UPnP.DeviceType + " " + h.UPnP.ModelDescription)
		switch {
		case strings.Contains(dt, "internetgateway"), strings.Contains(dt, "router"), strings.Contains(dt, "fritz"):
			addScore(CategoryRouter, 80, "upnp:gateway")
		case strings.Contains(dt, "mediarenderer"):
			addScore(CategorySmartTV, 45, "upnp:media_renderer")
		case strings.Contains(dt, "mediaserver"):
			addScore(CategoryNAS, 40, "upnp:media_server")
		case strings.Contains(dt, "printer"):
			addScore(CategoryPrinter, 65, "upnp:printer")
		}
	}

	// WS-Discovery metadata
	if h.WSD != nil {
		joined := strings.ToLower(strings.Join(h.WSD.Types, " "))
		if strings.Contains(joined, "networkvideotransmitter") || strings.Contains(joined, "onvif") {
			addScore(CategoryCamera, 80, "wsd:onvif")
		}
		if strings.Contains(joined, "printdevice") {
			addScore(CategoryPrinter, 65, "wsd:printer")
		}
	}

	// SMB OS version
	if h.SMB != nil && h.SMB.OSVersion != "" {
		h.OSGuess = h.SMB.OSVersion
		h.OSFamily = "windows"
		addScore(CategoryWorkstation, 35, "smb:windows")
	}

	// Fallback OS from TTL
	if h.OSGuess == "" && h.TTL > 0 {
		h.OSGuess, h.OSFamily = guessOSFromTTL(h.TTL)
	}

	bestCat := CategoryUnknown
	bestScore := 0
	for cat, sc := range scores {
		if sc > bestScore || (sc == bestScore && cat < bestCat) {
			bestCat = cat
			bestScore = sc
		}
	}
	if bestScore == 0 {
		h.Category = CategoryUnknown
		h.Confidence = 15
	} else {
		h.Category = bestCat
		conf := bestScore
		if conf > 99 {
			conf = 99
		}
		if conf < 25 {
			conf = 25
		}
		h.Confidence = conf
	}
	if len(evidence) > 12 {
		evidence = evidence[:12]
	}
	h.Evidence = evidence
	h.DisplayName = cleanHostDisplayName(h)
}

func applyCorrelatedDevices(hosts map[string]*HostRecord, correlated []CorrelatedDevice) {
	if len(correlated) == 0 {
		return
	}
	byMAC := make(map[string]*HostRecord, len(hosts))
	for _, h := range hosts {
		if h.MAC != "" {
			byMAC[h.MAC] = h
		}
	}
	for _, c := range correlated {
		var h *HostRecord
		if c.MAC != "" {
			if found, ok := byMAC[normalizeMAC(c.MAC)]; ok {
				h = found
			}
		}
		if h == nil && c.IP != "" {
			h = hosts[c.IP]
		}
		if h == nil {
			continue
		}
		if c.InventoryID != "" {
			h.InventoryID = c.InventoryID
			h.InventoryName = sanitizeText(c.InventoryName, 128)
			if c.InventoryName != "" {
				h.Hostnames = appendHostname(h.Hostnames, c.InventoryName, "inventory")
			}
		}
		if c.InfraNodeID != "" {
			h.InfraNodeID = c.InfraNodeID
			if c.Hostname != "" {
				h.Hostnames = appendHostname(h.Hostnames, c.Hostname, "infra")
			}
		}
		if c.Source == "fritzbox" {
			if c.Hostname != "" {
				h.Hostnames = appendHostname(h.Hostnames, c.Hostname, "fritzbox")
			}
			if c.FritzInterface != "" {
				h.FritzInterface = sanitizeText(c.FritzInterface, 40)
			}
			h.DiscoverySources = appendUniqueString(h.DiscoverySources, "fritzbox")
		}
	}
}
