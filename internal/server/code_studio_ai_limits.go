package server

import (
	"math"
	"net/http"
	"sync"
	"time"
)

// How often the AI routes may run. Every call costs money, and an editor asks on its own
// while the user types, so a stuck page must not be able to run up a bill.

const (
	codeStudioAIRateWindow = time.Minute
	codeStudioAICallersMax = 256
)

// codeStudioAIAllowance is shared by all tasks of one group.
type codeStudioAIAllowance struct {
	group     string
	slots     int // calls at the same time, for the whole server; see enter
	perMinute int // calls of one session or token
}

var (
	codeStudioAICompletions = codeStudioAIAllowance{group: "complete", slots: 4, perMinute: 40}
	codeStudioAIOthers      = codeStudioAIAllowance{group: "other", slots: 2, perMinute: 10}
)

type codeStudioAICaller struct{ group, key string }

type codeStudioAILimiter struct {
	mu      sync.Mutex
	running map[codeStudioAICaller]int
	calls   map[codeStudioAICaller][]time.Time
}

// codeStudioAILimiters holds one limiter for each *Server.
var codeStudioAILimiters sync.Map

func codeStudioAILimiterOf(s *Server) *codeStudioAILimiter {
	limiter, _ := codeStudioAILimiters.LoadOrStore(s, &codeStudioAILimiter{
		running: map[codeStudioAICaller]int{}, calls: map[codeStudioAICaller][]time.Time{}})
	return limiter.(*codeStudioAILimiter)
}

// codeStudioAIRateError adds the time to wait to ai_rate_limited.
type codeStudioAIRateError struct {
	*codeStudioRemoteError
	wait time.Duration
}

func (e *codeStudioAIRateError) Unwrap() error { return e.codeStudioRemoteError }

func (e *codeStudioAIRateError) seconds() int { return max(1, int(math.Ceil(e.wait.Seconds()))) }

// enter takes a slot and counts the call, or refuses at once: a suggestion that has to
// wait is worth nothing. The slots protect the server and the account at the provider. A
// caller without a running call gets in although they are taken, so that one browser cannot
// keep the others out. leave must run when the request ends; a request that never reached a
// model does not count.
func (l *codeStudioAILimiter) enter(allowed codeStudioAIAllowance, key string, now time.Time) (leave func(asked bool), err error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	caller := codeStudioAICaller{allowed.group, key}
	if l.running[caller] > 0 && l.runningIn(allowed.group) >= allowed.slots {
		return nil, &codeStudioRemoteError{Status: http.StatusTooManyRequests, Code: "ai_busy", Message: "Other AI requests are still running."}
	}
	recent := codeStudioRecentCalls(l.calls[caller], now)
	if len(recent) >= allowed.perMinute {
		l.calls[caller] = recent
		return nil, &codeStudioAIRateError{&codeStudioRemoteError{Status: http.StatusTooManyRequests, Code: "ai_rate_limited",
			Message: "Too many AI requests in one minute."}, recent[0].Add(codeStudioAIRateWindow).Sub(now)}
	}
	if len(l.calls) >= codeStudioAICallersMax {
		for other, calls := range l.calls {
			if len(codeStudioRecentCalls(calls, now)) == 0 {
				delete(l.calls, other)
			}
		}
	}
	l.running[caller]++
	l.calls[caller] = append(recent, now)
	var once sync.Once
	return func(asked bool) {
		once.Do(func() {
			l.mu.Lock()
			defer l.mu.Unlock()
			if l.running[caller]--; l.running[caller] == 0 {
				delete(l.running, caller)
			}
			if asked {
				return
			}
			for i, at := range l.calls[caller] {
				if at.Equal(now) {
					l.calls[caller] = append(l.calls[caller][:i:i], l.calls[caller][i+1:]...)
					return
				}
			}
		})
	}, nil
}

func (l *codeStudioAILimiter) runningIn(group string) (calls int) {
	for caller, running := range l.running {
		if caller.group == group {
			calls += running
		}
	}
	return calls
}

func codeStudioRecentCalls(calls []time.Time, now time.Time) []time.Time {
	for len(calls) > 0 && now.Sub(calls[0]) >= codeStudioAIRateWindow {
		calls = calls[1:]
	}
	return calls
}
