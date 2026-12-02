package tools

import (
	"aurago/internal/dockerutil"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestOllamaDockerProtectionByNameLabelAndVolume(t *testing.T) {
	configureDockerSecurityTestPermissions(t, false)
	for _, name := range []string{"aurago_ollama_managed", "aurago_ollama_embeddings"} {
		owned, err := DockerContainerOwnership(DockerConfig{}, name, dockerutil.OllamaOwner)
		if err != nil || !owned[dockerutil.OllamaOwner] {
			t.Fatal(name, owned, err)
		}
		if got := DockerCreateContainerWithOptions(DockerConfig{}, name, "alpine", nil, nil, nil, nil, "", nil, ContainerCreateOptions{}); !strings.Contains(got, "reserved") {
			t.Fatal(got)
		}
	}
	host := fakeDockerHost(t, func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"Name":"/renamed","Config":{"Labels":{"aurago.managed":"ollama"}}}`))
	})
	if !DockerContainerManagedBy(DockerConfig{Host: host}, "abc123", dockerutil.OllamaOwner) {
		t.Fatal("renamed labeled container exposed")
	}
	for _, name := range []string{ollamaManagedVolumeName, ollamaEmbeddingsVolumeName} {
		if !DockerBindUsesOllamaVolume(name+":/models:ro") || !dockerManagedResourceExcluded(nil, []string{name}, true, []string{dockerutil.OllamaOwner}) {
			t.Fatal(name)
		}
		if !strings.Contains(DockerRemoveVolume(DockerConfig{}, name, false), "reserved") {
			t.Fatal("managed volume could be removed")
		}
	}
	if DockerBindUsesOllamaVolume("unrelated-models:/models") {
		t.Fatal("unrelated volume blocked")
	}
}

func TestOllamaComposeProtectionIncludesNamespaceAndVolume(t *testing.T) {
	for _, text := range []string{
		`{"services":{"app":{"container_name":"aurago_ollama_managed","image":"alpine"}}}`,
		`{"services":{"app":{"network_mode":"container:aurago_ollama_embeddings","image":"alpine"}}}`,
		`{"services":{"app":{"image":"alpine","volumes":[{"type":"volume","source":"aurago_ollama_managed_models","target":"/models"}]}}}`,
		`{"services":{"app":{"image":"alpine","labels":{"aurago.managed":"ollama"}}}}`,
	} {
		model, err := ParseDockerComposeModel(text)
		if err != nil {
			t.Fatal(err)
		}
		if owner := DockerComposeModelOwner(model); owner != dockerutil.OllamaOwner {
			t.Fatal(owner, text)
		}
	}
}

func TestOllamaLegacyAdoptionIgnoresOCIImageLabels(t *testing.T) {
	inspect := func(labels string) []byte {
		return []byte(`{"Config":{"Image":"ollama/ollama:0.40.3","Labels":` + labels + `},"HostConfig":{"Binds":["aurago_ollama_managed_models:/root/.ollama"],"PortBindings":{"11434/tcp":[{"HostIp":"127.0.0.1","HostPort":"11434"}]}}}`)
	}
	desired := []byte(`{}`)
	if !ollamaOwnsInspect(inspect(`{"org.opencontainers.image.version":"24.04"}`), desired) {
		t.Fatal("legacy container with only OCI image labels must be adopted")
	}
	if ollamaOwnsInspect(inspect(`{"org.opencontainers.image.version":"24.04","com.docker.compose.project":"x"}`), desired) {
		t.Fatal("compose label must refuse adoption")
	}
	if ollamaOwnsInspect(inspect(`{"org.opencontainers.image.version":"24.04","aurago.managed":"other"}`), desired) {
		t.Fatal("foreign aurago.managed must refuse adoption")
	}
}

// Real `docker inspect` of a legacy aurago_ollama_managed container. Docker adds
// MaximumRetryCount to RestartPolicy, which AuraGo's own payloads never contain.
const realOllamaInspect = `{"Id":"3f1c0ffee0000000000000000000000000000000000000000000000000000001","Name":"/aurago_ollama_managed","Config":{"Image":"ollama/ollama:0.40.3","Env":["OLLAMA_GPU_BACKEND=vulkan","PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin","LD_LIBRARY_PATH=/usr/local/nvidia/lib:/usr/local/nvidia/lib64","NVIDIA_DRIVER_CAPABILITIES=compute,utility","NVIDIA_VISIBLE_DEVICES=all","OLLAMA_HOST=0.0.0.0:11434"],"ExposedPorts":{"11434/tcp":{}},"Labels":{"org.opencontainers.image.version":"24.04"}},"HostConfig":{"Binds":["aurago_ollama_managed_models:/root/.ollama"],"ContainerIDFile":"","LogConfig":{"Type":"json-file","Config":{}},"NetworkMode":"bridge","PortBindings":{"11434/tcp":[{"HostIp":"127.0.0.1","HostPort":"11434"}]},"RestartPolicy":{"Name":"unless-stopped","MaximumRetryCount":0},"AutoRemove":false,"VolumeDriver":"","VolumesFrom":null,"ConsoleSize":[0,0],"CapAdd":null,"CapDrop":null,"CgroupnsMode":"private","Dns":[],"DnsOptions":[],"DnsSearch":[],"ExtraHosts":null,"GroupAdd":["44","993"],"IpcMode":"private","Cgroup":"","Links":null,"OomScoreAdj":0,"PidMode":"","Privileged":false,"PublishAllPorts":false,"ReadonlyRootfs":false,"SecurityOpt":["no-new-privileges:true"],"UTSMode":"","UsernsMode":"","ShmSize":67108864,"Runtime":"runc","Isolation":"","CpuShares":0,"Memory":0,"NanoCpus":0,"CgroupParent":"","BlkioWeight":0,"BlkioWeightDevice":null,"BlkioDeviceReadBps":null,"BlkioDeviceWriteBps":null,"BlkioDeviceReadIOps":null,"BlkioDeviceWriteIOps":null,"CpuPeriod":0,"CpuQuota":0,"CpuRealtimePeriod":0,"CpuRealtimeRuntime":0,"CpusetCpus":"","CpusetMems":"","Devices":[{"PathOnHost":"/dev/dri/card0","PathInContainer":"/dev/dri/card0","CgroupPermissions":"rwm"},{"PathOnHost":"/dev/dri/renderD128","PathInContainer":"/dev/dri/renderD128","CgroupPermissions":"rwm"}],"DeviceCgroupRules":null,"DeviceRequests":null,"MemoryReservation":0,"MemorySwap":0,"MemorySwappiness":null,"OomKillDisable":null,"PidsLimit":512,"Ulimits":null,"CpuCount":0,"CpuPercent":0,"IOMaximumIOps":0,"IOMaximumBandwidth":0,"MaskedPaths":["/proc/acpi"],"ReadonlyPaths":["/proc/bus"]}}`

func TestOllamaRealDockerInspectIsDecodable(t *testing.T) {
	desired, err := ollamaManagedCreatePayload(11434, "", "", GPUInfo{}, false)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(desired), `"RestartPolicy":{"Name":"unless-stopped"}`) {
		t.Fatalf("create payload changed: %s", desired)
	}
	if !ollamaOwnsInspect([]byte(realOllamaInspect), desired) {
		t.Fatal("real legacy inspect must be adopted")
	}

	var doc map[string]any
	if err := json.Unmarshal([]byte(realOllamaInspect), &doc); err != nil {
		t.Fatal(err)
	}
	cfg := doc["Config"].(map[string]any)
	labels := map[string]any{"org.opencontainers.image.version": "24.04"}
	for k, v := range dockerutil.ManagedLabels(dockerutil.OllamaOwner, "ollama", "inference", "") {
		labels[k] = v
	}
	cfg["Labels"] = labels
	labelled, err := json.Marshal(doc)
	if err != nil {
		t.Fatal(err)
	}
	if !ollamaOwnsInspect(labelled, desired) {
		t.Fatal("real-shaped labelled inspect must be owned")
	}

	var reconcileShape struct {
		ID         string `json:"Id"`
		HostConfig ollamaCreateHostConfig
	}
	if err := json.Unmarshal([]byte(realOllamaInspect), &reconcileShape); err != nil {
		t.Fatal(err)
	}
	if reconcileShape.HostConfig.RestartPolicy == nil || reconcileShape.HostConfig.RestartPolicy.Name != "unless-stopped" {
		t.Fatalf("restart policy lost: %+v", reconcileShape.HostConfig.RestartPolicy)
	}
}
