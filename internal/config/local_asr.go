package config

import (
	"errors"
	"strconv"
	"strings"
)

const NanoMode = "cohere_nano"

func IsNano(mode string) bool { return strings.EqualFold(strings.TrimSpace(mode), NanoMode) }

type LocalASRConfig struct {
	Enabled            bool   `yaml:"enabled" json:"enabled"`
	Backend            string `yaml:"backend" json:"backend"`
	Device             string `yaml:"device" json:"device"`
	CPUFallback        bool   `yaml:"cpu_fallback" json:"cpu_fallback"`
	CPUThreads         int    `yaml:"cpu_threads" json:"cpu_threads"`
	Language           string `yaml:"language" json:"language"`
	TranscriptMode     string `yaml:"transcript_mode" json:"transcript_mode"`
	KeepLoaded         bool   `yaml:"keep_loaded" json:"keep_loaded"`
	IdleTimeoutSeconds int    `yaml:"idle_timeout_seconds" json:"idle_timeout_seconds"`
}

func DefaultLocalASR() LocalASRConfig {
	return LocalASRConfig{Backend: "auto", Device: "auto", CPUFallback: true, Language: "auto", TranscriptMode: "clean", KeepLoaded: true}
}

func (c LocalASRConfig) Validate() error {
	invalid := errors.New("invalid_local_asr_settings")
	switch c.Backend {
	case "auto", "vulkan", "metal", "cpu":
	default:
		return invalid
	}
	if c.Device != "auto" {
		v, err := strconv.Atoi(c.Device)
		if err != nil || v < 0 || v > 63 || strconv.Itoa(v) != c.Device {
			return invalid
		}
	}
	switch c.Language {
	case "auto", "ar", "de", "el", "en", "es", "fr", "it", "ja", "ko", "nl", "pl", "pt", "vi", "zh":
	default:
		return invalid
	}
	if c.TranscriptMode != "clean" && c.TranscriptMode != "verbatim" || c.CPUThreads < 0 || c.CPUThreads > 64 || c.IdleTimeoutSeconds < 0 || c.IdleTimeoutSeconds > 86400 {
		return invalid
	}
	return nil
}
