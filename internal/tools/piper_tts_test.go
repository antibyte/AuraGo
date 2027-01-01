package tools

import (
	"testing"
)

func TestPiperContainerName(t *testing.T) {
	if piperContainerName != "aurago-piper-tts" {
		t.Errorf("expected container name 'aurago-piper-tts', got %q", piperContainerName)
	}
}

// Zero selects the real Piper service. Force a dial failure without contacting the host.
const invalidPiperPort = 65536

func TestPiperHealthDialFailure(t *testing.T) {
	health := PiperHealth(invalidPiperPort)
	if health["status"] != "stopped" || health["message"] == "" || health["message"] == nil {
		t.Errorf("expected a stopped status with a dial error, got %v", health)
	}
}

func TestPiperListVoicesNoContainer(t *testing.T) {
	_, err := PiperListVoices(invalidPiperPort)
	if err == nil {
		t.Error("expected a dial error for an invalid Piper port")
	}
}
