package server

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const (
	// codeStudioDAPDisconnectWait is how long an adapter has to end the program politely.
	codeStudioDAPDisconnectWait = 2 * time.Second
	// codeStudioDAPPartWait is how long the page of a process that has left waits for the end of
	// the program. A closing browser tab ends all its sockets, but not in the same moment, and
	// a process that is let go runs on from its breakpoint.
	codeStudioDAPPartWait = 500 * time.Millisecond
	// js-debug can fail to start a program without an answer. With an error in its output
	// codeStudioDAPLaunchErrorWait counts.
	codeStudioDAPLaunchWait      = 60 * time.Second
	codeStudioDAPLaunchErrorWait = 5 * time.Second
)

// codeStudioDAPLink connects one page with the adapter. The goroutine of the page writes to
// the page, one reads from the adapter and one writes to it. Nothing is queued: a side that
// does not read stops the other one.
type codeStudioDAPLink struct {
	session *codeStudioDAPSession
	id      string
	parent  *codeStudioDAPLink // nil for the session that starts the program
	page    *codeStudioDAPPage
	adapter io.ReadWriteCloser
	input   *bufio.Reader // of adapter

	toPage   chan codeStudioDAPFrame
	closing  chan struct{} // closed when the session ends: nothing passes any longer
	answered chan struct{} // closed when the adapter has answered disconnect, or nobody has to wait for that
	read     chan struct{} // closed when the adapter says nothing more
	written  chan struct{} // closed when the adapter gets nothing more

	mu         sync.Mutex
	seq        int64 // the highest of the page
	launch     codeStudioDAPAsked
	configured time.Time // when configurationDone was passed on
	disconnect codeStudioDAPAsked
	terminated bool
	printed    bool                    // output came since launch
	targets    []*codeStudioDAPProcess // that wait for a page
	claimed    bool                    // a child has got its process
	questions  map[int64]bool          // open requests whose answer may name a source, see noteSources
}

// codeStudioDAPAsked is a request of the page whose answer means something to the bridge.
type codeStudioDAPAsked struct {
	seq    int64 // 0 if there was none
	at     time.Time
	answer bool
}

func (a codeStudioDAPAsked) open() bool { return a.seq != 0 && !a.answer }

// codeStudioDAPFrame is a message for the page, the end of its session, or both.
type codeStudioDAPFrame struct {
	raw []byte
	end *codeStudioDAPEnd
}

func newCodeStudioDAPLink(session *codeStudioDAPSession, id string, parent *codeStudioDAPLink, page *codeStudioDAPPage) *codeStudioDAPLink {
	return &codeStudioDAPLink{session: session, id: id, parent: parent, page: page, toPage: make(chan codeStudioDAPFrame),
		closing: make(chan struct{}), answered: make(chan struct{}), read: make(chan struct{}), written: make(chan struct{})}
}

// serve passes messages on until the session is over, and returns why.
func (l *codeStudioDAPLink) serve(adapter io.ReadWriteCloser, input *bufio.Reader) codeStudioDAPEnd {
	l.adapter, l.input = adapter, input
	go l.readAdapter()
	go l.writeAdapter()
	end := l.exchange()
	if l.parent == nil || end.wholePage() {
		l.session.leave(end)
	}
	close(l.closing)
	l.page.say(end)
	l.finish()
	return end
}

func (l *codeStudioDAPLink) exchange() codeStudioDAPEnd {
	defer context.AfterFunc(l.session.ctx, l.page.closeSoon)()
	ping := time.NewTicker(dockerManagerTerminalServeOptions.PingInterval)
	defer ping.Stop()
	watch := time.NewTicker(time.Second)
	defer watch.Stop()
	var notices <-chan []byte
	if l.parent == nil {
		notices = l.session.notices
	}
	for {
		if l.page.ctx.Err() != nil {
			return l.page.cause()
		}
		select {
		case <-l.page.ctx.Done():
		case <-l.session.ctx.Done():
			if l.parent != nil {
				return codeStudioDAPOver // the page hears the reason from the session of the program
			}
			return l.session.cause()
		case frame := <-l.toPage:
			if frame.raw != nil && l.page.send(frame.raw) != nil {
				return l.page.cause()
			}
			if frame.end != nil {
				return *frame.end
			}
		case raw := <-notices:
			if l.page.send(raw) != nil {
				return l.page.cause()
			}
		case <-ping.C:
			if l.page.ping() != nil {
				return l.page.cause()
			}
		case now := <-watch.C:
			if end := l.overdue(now); end != nil {
				return *end
			}
		}
	}
}

// finish gives the adapter a moment to end the session, see sayGoodbye.
func (l *codeStudioDAPLink) finish() {
	timer := time.NewTimer(codeStudioDAPDisconnectWait)
	defer timer.Stop()
	select {
	case <-l.answered:
	case <-l.read:
	case <-timer.C:
	}
	_ = l.adapter.Close()
	<-l.read
	<-l.written
}

func (l *codeStudioDAPLink) closed() bool {
	select {
	case <-l.closing:
		return true
	default:
		return false
	}
}

// pass hands a frame to the goroutine of the page.
func (l *codeStudioDAPLink) pass(raw []byte, end *codeStudioDAPEnd) {
	select {
	case l.toPage <- codeStudioDAPFrame{raw, end}:
	case <-l.closing:
	}
}

// ---- To the adapter ----

func (l *codeStudioDAPLink) writeAdapter() {
	defer close(l.written)
	for {
		select {
		case raw := <-l.page.messages:
			l.fromPage(raw)
		case <-l.closing:
			l.sayGoodbye()
			return
		}
	}
}

func (l *codeStudioDAPLink) fromPage(raw []byte) {
	message, ok := parseCodeStudioDAPMessage(raw)
	if !ok || message.kind == "event" || (message.kind == "request" && message.seq < 1) {
		l.pass(nil, &codeStudioDAPEnd{Close: websocket.CloseInvalidFramePayloadData, Code: "debugger_message_invalid",
			Reason: "The page sent something that is not a debug request."})
		return
	}
	if message.kind == "response" {
		l.pageAnswered(message)
	} else {
		var refused *codeStudioDAPRefused
		if raw, refused = l.check(message); refused != nil {
			l.pass(codeStudioDAPRefusal(message, refused.code, refused.text), nil)
			return
		}
		l.noteSources(message)
		l.noteRequest(message)
	}
	if l.closed() || !l.page.passes() {
		return
	}
	_ = writeCodeStudioLSPMessage(l.adapter, raw) // an adapter that is gone is noticed by its reader
}

func (l *codeStudioDAPLink) noteRequest(m codeStudioDAPMessage) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.seq = max(l.seq, m.seq)
	now := time.Now()
	switch m.command {
	case "launch", "attach":
		l.launch, l.printed = codeStudioDAPAsked{seq: m.seq, at: now}, false
	case "configurationDone":
		l.configured = now
	case "disconnect":
		if l.disconnect.seq == 0 {
			l.disconnect = codeStudioDAPAsked{seq: m.seq, at: now}
		}
	}
}

// sayGoodbye sends the disconnect request the page did not send. The program ends with its
// session; a single process of js-debug goes on without a debugger.
func (l *codeStudioDAPLink) sayGoodbye() {
	l.mu.Lock()
	asked, seq := l.disconnect.seq != 0, l.seq+1
	if !asked && seq > 1 {
		l.disconnect = codeStudioDAPAsked{seq: seq, at: time.Now()}
	}
	l.mu.Unlock()
	switch {
	case asked:
		return
	case seq == 1: // the page has not said a word
		close(l.answered)
		return
	}
	if l.parent != nil {
		select {
		case <-l.session.ctx.Done():
		case <-l.read:
		case <-time.After(codeStudioDAPPartWait):
		}
	}
	end := l.parent == nil || l.session.ctx.Err() != nil
	_ = writeCodeStudioLSPMessage(l.adapter, fmt.Appendf(nil,
		`{"seq":%d,"type":"request","command":"disconnect","arguments":{"terminateDebuggee":%t}}`, seq, end))
}

// ---- To the page ----

func (l *codeStudioDAPLink) readAdapter() {
	defer close(l.read)
	for {
		raw, err := readCodeStudioLSPMessage(l.input)
		if err != nil {
			if !l.closed() {
				l.pass(nil, l.adapterEnded())
			}
			return
		}
		message, ok := parseCodeStudioDAPMessage(raw)
		if !ok {
			l.pass(nil, &codeStudioDAPEnd{Close: websocket.CloseInternalServerErr, Code: "debugger_ended", Reason: "The debugger sent something that is not a debug message."})
			return
		}
		l.fromAdapter(message)
	}
}

func (l *codeStudioDAPLink) fromAdapter(m codeStudioDAPMessage) {
	if m.kind == "event" && m.event == "output" && m.text(m.body, "category") == "telemetry" {
		return // numbers for the makers of the adapter
	}
	l.learnSources(m) // before the page can ask for one
	raw := l.session.paths.toPage(m.raw)
	if m.kind == "request" && m.command == "startDebugging" && l.session.adapter.processes {
		l.wait(m, raw)
	}
	var end *codeStudioDAPEnd
	switch l.noteAnswer(m) {
	case "launch":
		if !m.success {
			for _, explanation := range l.launchFailed(m) {
				l.pass(explanation, nil)
			}
		}
	case "disconnect":
		close(l.answered)
		over := codeStudioDAPOver
		end = &over
	}
	if len(raw) > codeStudioDAPMessageLimit {
		const text = "The debugger sent a message that is larger than 8 MiB."
		raw = codeStudioDAPNotice("debugger_message_too_large", text, "")
		if m.kind == "response" {
			raw = codeStudioDAPRefusal(codeStudioDAPMessage{seq: m.requestSeq, command: m.command}, "debugger_message_too_large", text)
		}
	}
	l.pass(raw, end)
}

// noteAnswer returns which of the requests the bridge follows m answers.
func (l *codeStudioDAPLink) noteAnswer(m codeStudioDAPMessage) string {
	l.mu.Lock()
	defer l.mu.Unlock()
	switch {
	case m.kind == "event":
		l.terminated = l.terminated || m.event == "terminated"
		l.printed = l.printed || m.event == "output"
	case m.kind == "response" && l.launch.open() && m.requestSeq == l.launch.seq:
		l.launch.answer = true
		return "launch"
	case m.kind == "response" && l.disconnect.open() && m.requestSeq == l.disconnect.seq:
		l.disconnect.answer = true
		return "disconnect"
	}
	return ""
}

// overdue returns the end of a session whose adapter owes an answer.
func (l *codeStudioDAPLink) overdue(now time.Time) *codeStudioDAPEnd {
	l.mu.Lock()
	launch, configured, disconnect := l.launch, l.configured, l.disconnect
	l.mu.Unlock()
	if disconnect.open() {
		if now.Sub(disconnect.at) < codeStudioDAPDisconnectWait {
			return nil
		}
		over := codeStudioDAPOver
		return &over
	}
	// Only js-debug fails in silence. It starts the program after configurationDone.
	if !l.session.adapter.processes || !launch.open() || configured.IsZero() {
		return nil
	}
	if configured.Before(launch.at) {
		configured = launch.at
	}
	waited := now.Sub(configured)
	if waited < codeStudioDAPLaunchErrorWait || (waited < codeStudioDAPLaunchWait && (l.parent != nil || !l.session.printedError())) {
		return nil
	}
	return l.launchLost()
}
