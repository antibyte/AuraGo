package radar

import (
	"context"
	"errors"
	"math"
	"net"
	"net/netip"
	"strconv"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	probing "github.com/prometheus-community/pro-bing"
)

var sentinelPorts = []int{80, 443, 22, 445}

type livenessResult struct {
	IP        string
	Reachable bool
	Source    string // icmp, tcp
	RTTMS     float64
	TTL       int
}

func sweepWorkers(speed SpeedProfile) int {
	switch speed {
	case SpeedPolite:
		return 24
	case SpeedFast:
		return 128
	default:
		return 64
	}
}

func pingTimeout(speed SpeedProfile) time.Duration {
	switch speed {
	case SpeedPolite:
		return 700 * time.Millisecond
	case SpeedFast:
		return 300 * time.Millisecond
	default:
		return 450 * time.Millisecond
	}
}

// sweepHosts probes all target IPv4 addresses using ICMP ping (privileged with
// unprivileged UDP fallback) and fast TCP sentinel probes for firewalled hosts.
func sweepHosts(ctx context.Context, addrs []netip.Addr, speed SpeedProfile, onProgress func(scanned, total int, host string), onAlive func(livenessResult)) map[string]livenessResult {
	results := make(map[string]livenessResult)
	var mu sync.Mutex
	total := len(addrs)
	if total == 0 {
		return results
	}
	workers := sweepWorkers(speed)
	if workers > total {
		workers = total
	}
	timeout := pingTimeout(speed)

	// Track ICMP socket permission failures once per sweep so clean timeouts never pay double wait.
	var privDenied atomic.Bool
	var unprivDenied atomic.Bool
	var scanned atomic.Int64
	jobs := make(chan netip.Addr, total)
	for _, a := range addrs {
		jobs <- a
	}
	close(jobs)

	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for addr := range jobs {
				if ctx.Err() != nil {
					return
				}
				ipStr := addr.String()
				res := probeHostLiveness(ctx, ipStr, timeout, &privDenied, &unprivDenied)
				n := int(scanned.Add(1))
				if onProgress != nil && (n%8 == 0 || n == total || res.Reachable) {
					onProgress(n, total, ipStr)
				}
				if res.Reachable {
					mu.Lock()
					results[ipStr] = res
					mu.Unlock()
					if onAlive != nil {
						onAlive(res)
					}
				}
			}
		}()
	}
	wg.Wait()
	return results
}

func probeHostLiveness(ctx context.Context, ipStr string, timeout time.Duration, privDenied, unprivDenied *atomic.Bool) livenessResult {
	if !privDenied.Load() {
		rtt, ttl, ok, sockErr := singleICMPPing(ctx, ipStr, timeout, true)
		if ok {
			return livenessResult{IP: ipStr, Reachable: true, Source: "icmp", RTTMS: rtt, TTL: ttl}
		}
		if sockErr {
			privDenied.Store(true)
		} else {
			// Privileged ICMP socket succeeded; host cleanly timed out, so skip unprivileged retry.
			if ctx.Err() != nil {
				return livenessResult{IP: ipStr}
			}
			if rtt, ok := probeTCPLiveness(ctx, ipStr, timeout); ok {
				return livenessResult{IP: ipStr, Reachable: true, Source: "tcp", RTTMS: rtt}
			}
			return livenessResult{IP: ipStr}
		}
	}
	if ctx.Err() != nil {
		return livenessResult{IP: ipStr}
	}
	if !unprivDenied.Load() {
		rtt, ttl, ok, sockErr := singleICMPPing(ctx, ipStr, timeout, false)
		if ok {
			return livenessResult{IP: ipStr, Reachable: true, Source: "icmp", RTTMS: rtt, TTL: ttl}
		}
		if sockErr {
			unprivDenied.Store(true)
		}
	}
	if ctx.Err() != nil {
		return livenessResult{IP: ipStr}
	}
	if rtt, ok := probeTCPLiveness(ctx, ipStr, timeout); ok {
		return livenessResult{IP: ipStr, Reachable: true, Source: "tcp", RTTMS: rtt}
	}
	return livenessResult{IP: ipStr}
}

func singleICMPPing(ctx context.Context, ipStr string, timeout time.Duration, privileged bool) (rttMS float64, ttl int, ok bool, socketErr bool) {
	if ctx.Err() != nil {
		return 0, 0, false, false
	}
	pinger, err := probing.NewPinger(ipStr)
	if err != nil {
		return 0, 0, false, true
	}
	pinger.Count = 1
	pinger.Timeout = timeout
	pinger.SetPrivileged(privileged)
	var gotRTT float64
	var gotTTL int
	var recv bool
	pinger.OnRecv = func(pkt *probing.Packet) {
		gotRTT = float64(pkt.Rtt.Microseconds()) / 1000.0
		gotTTL = pkt.TTL
		recv = true
	}
	if err := pinger.RunWithContext(ctx); err != nil {
		if ctx.Err() != nil {
			return 0, 0, false, false
		}
		return 0, 0, false, true
	}
	if !recv {
		return 0, 0, false, false
	}
	return roundMS(gotRTT), gotTTL, true, false
}

func probeTCPLiveness(ctx context.Context, ipStr string, timeout time.Duration) (float64, bool) {
	rtt, ok, _ := tcpLiveness(ctx, ipStr, timeout, false)
	return rtt, ok
}

// For monitors a refused connection also proves that the host responded.
// Distinguish a local routing or permission failure from a remote timeout.
func tcpLiveness(ctx context.Context, ipStr string, timeout time.Duration, monitor bool) (float64, bool, bool) {
	pTimeout := timeout / 2
	if pTimeout < 180*time.Millisecond {
		pTimeout = 180 * time.Millisecond
	}
	if pTimeout > 260*time.Millisecond {
		pTimeout = 260 * time.Millisecond
	}
	pctx, cancel := context.WithTimeout(ctx, pTimeout)
	defer cancel()
	dialer := net.Dialer{Timeout: pTimeout}
	resCh := make(chan float64, len(sentinelPorts))
	var observed atomic.Bool
	var wg sync.WaitGroup
	for _, port := range sentinelPorts {
		wg.Add(1)
		go func(p int) {
			defer wg.Done()
			start := time.Now()
			conn, err := dialer.DialContext(pctx, "tcp", net.JoinHostPort(ipStr, strconv.Itoa(p)))
			if err != nil && !(monitor && errors.Is(err, syscall.ECONNREFUSED)) {
				if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, syscall.ETIMEDOUT) || errors.Is(err, syscall.EHOSTUNREACH) {
					observed.Store(true)
				}
				return
			}
			if conn != nil {
				conn.Close()
			}
			rtt := roundMS(float64(time.Since(start).Microseconds()) / 1000.0)
			select {
			case resCh <- rtt:
				cancel()
			default:
			}
		}(port)
	}
	go func() {
		wg.Wait()
		close(resCh)
	}()
	rtt, ok := <-resCh
	return rtt, ok, ok || observed.Load()
}

// measureRTTProfile performs count echo/TCP checks for latency, jitter, loss, and TTL stats.
func measureRTTProfile(ctx context.Context, ipStr string, count int) (minMS, avgMS, maxMS, jitterMS, loss float64, ttl int, samples []PingSample) {
	if count < 1 {
		count = 1
	}
	if count > 10 {
		count = 10
	}
	samples = make([]PingSample, 0, count)
	var rtts []float64
	var privDenied, unprivDenied bool
	for i := 1; i <= count; i++ {
		if ctx.Err() != nil {
			break
		}
		sample := PingSample{Seq: i}
		var answered bool
		if !privDenied {
			rtt, t, ok, sockErr := singleICMPPing(ctx, ipStr, 700*time.Millisecond, true)
			if ok {
				sample.Success, sample.RTTMS, sample.TTL, sample.Method = true, rtt, t, "icmp"
				answered = true
			} else if sockErr {
				privDenied = true
			} else {
				answered = false // clean timeout; skip redundant unprivileged retry
			}
		}
		if !sample.Success && privDenied && !unprivDenied && ctx.Err() == nil {
			rtt, t, ok, sockErr := singleICMPPing(ctx, ipStr, 700*time.Millisecond, false)
			if ok {
				sample.Success, sample.RTTMS, sample.TTL, sample.Method = true, rtt, t, "icmp"
				answered = true
			} else if sockErr {
				unprivDenied = true
			}
		}
		if !answered && !sample.Success && ctx.Err() == nil {
			if rtt, ok := probeTCPLiveness(ctx, ipStr, 450*time.Millisecond); ok {
				sample.Success, sample.RTTMS, sample.Method = true, rtt, "tcp"
			} else {
				sample.Error = "timeout"
			}
		}
		if sample.Success {
			rtts = append(rtts, sample.RTTMS)
			if ttl == 0 && sample.TTL > 0 {
				ttl = sample.TTL
			}
		}
		samples = append(samples, sample)
		if i < count {
			select {
			case <-ctx.Done():
			case <-time.After(120 * time.Millisecond):
			}
		}
	}
	sent := len(samples)
	if sent == 0 {
		return 0, 0, 0, 0, 100, ttl, samples
	}
	if len(rtts) == 0 {
		return 0, 0, 0, 0, 100, ttl, samples
	}
	minMS, maxMS = rtts[0], rtts[0]
	var sum float64
	for _, r := range rtts {
		if r < minMS {
			minMS = r
		}
		if r > maxMS {
			maxMS = r
		}
		sum += r
	}
	avgMS = sum / float64(len(rtts))
	if len(rtts) > 1 {
		var variance float64
		for _, r := range rtts {
			d := r - avgMS
			variance += d * d
		}
		jitterMS = math.Sqrt(variance / float64(len(rtts)))
	}
	loss = float64(sent-len(rtts)) / float64(sent) * 100.0
	return roundMS(minMS), roundMS(avgMS), roundMS(maxMS), roundMS(jitterMS), roundMS(loss), ttl, samples
}

// LivePing runs a bounded 1..10-sample ping check against a validated private host.
func LivePing(ctx context.Context, ipStr string, count int, allowLoopback bool) (*PingReport, error) {
	addr, err := ValidateTargetHost(ipStr, allowLoopback)
	if err != nil {
		return nil, err
	}
	if count <= 0 {
		count = 10
	}
	if count > 10 {
		count = 10
	}
	minMS, avgMS, maxMS, jitterMS, loss, _, samples := measureRTTProfile(ctx, addr.String(), count)
	recv := 0
	for _, s := range samples {
		if s.Success {
			recv++
		}
	}
	return &PingReport{
		Host:       addr.String(),
		Samples:    samples,
		Sent:       len(samples),
		Received:   recv,
		PacketLoss: loss,
		MinMS:      minMS,
		AvgMS:      avgMS,
		MaxMS:      maxMS,
		JitterMS:   jitterMS,
	}, nil
}

// guessOSFromTTL returns a coarse OS family guess based on initial IPv4 TTL values.
func guessOSFromTTL(ttl int) (osGuess, osFamily string) {
	if ttl <= 0 {
		return "", ""
	}
	switch {
	case ttl <= 64:
		return "Linux / macOS / Mobile (TTL " + strconv.Itoa(ttl) + ")", "unix"
	case ttl <= 128:
		return "Windows (TTL " + strconv.Itoa(ttl) + ")", "windows"
	default:
		return "Network Appliance / Embedded (TTL " + strconv.Itoa(ttl) + ")", "appliance"
	}
}

func roundMS(v float64) float64 {
	return math.Round(v*100) / 100
}
