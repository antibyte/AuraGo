package server

import (
	"container/list"
	"encoding/json"
	pathpkg "path"
	"slices"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"
)

// The files outside of the workspace in which the debugger has shown a place of code, for
// example the library a program stops in. GET /api/code-studio/debug/source reads these and no
// others (code_studio_debug_source.go).
//
// The adapter has to name them. The page shows what projects, models and web pages have written,
// so a path that it has sent itself must not come back as one of the adapter. This happens in
// two ways. An adapter repeats the path of a request for breakpoints. And the settings of a
// launch can say which folder stands for which, with other names in each adapter: substitutePath,
// pathMappings, localRoot, sourceMapPathOverrides. Such a configuration can come from a project.

const (
	codeStudioDAPSourcesKept     = 2000
	codeStudioDAPSourcePathLimit = 4096 // bytes, PATH_MAX of Linux
	codeStudioDAPOwnPathsKept    = 256
	codeStudioDAPQuestionsKept   = 256
	// codeStudioDAPExactSeq is the highest number that js-debug can tell from the next one.
	codeStudioDAPExactSeq = 1<<53 - 1
)

// codeStudioDAPPlainRequests are the requests in which an adapter reads no path or does nothing
// but look for it. Every other one can bring settings along, also one nobody here has heard of.
var codeStudioDAPPlainRequests = []string{"initialize", "configurationDone", "disconnect", "terminate", "terminateThreads", "cancel",
	"threads", "stackTrace", "scopes", "variables", "source", "loadedSources", "modules", "exceptionInfo", "completions",
	"continue", "next", "stepIn", "stepOut", "stepBack", "reverseContinue", "restartFrame", "pause", "goto", "gotoTargets", "stepInTargets",
	"evaluate", "setVariable", "setExpression", "breakpointLocations", "setBreakpoints", "setFunctionBreakpoints", "setExceptionBreakpoints",
	"setDataBreakpoints", "setInstructionBreakpoints", "dataBreakpointInfo", "readMemory", "writeMemory", "disassemble"}

// codeStudioDAPSources belongs to the session of the program; those of its processes add to it.
// The zero value is ready.
type codeStudioDAPSources struct {
	mu    sync.Mutex
	files map[string]*list.Element // by the path as the page knows it
	order list.List                // of codeStudioDAPSource, the one named last in front
	own   []string                 // how paths begin that the page can have brought in
}

type codeStudioDAPSource struct{ shown, path string }

// add remembers a path of the adapter.
func (s *codeStudioDAPSources) add(paths *codeStudioDAPPaths, path string) {
	if !strings.HasPrefix(path, "/") || len(path) > codeStudioDAPSourcePathLimit || !utf8.ValidString(path) || strings.ContainsFunc(path, unicode.IsControl) {
		return
	}
	shown := paths.shown(path)
	if codeStudioDAPBelow(shown, codeStudioWorkspaceRoot) {
		return // GET /api/code-studio/file reads it
	}
	clean := pathpkg.Clean(path)
	s.mu.Lock()
	defer s.mu.Unlock()
	if slices.ContainsFunc(s.own, func(begin string) bool { return strings.HasPrefix(clean, begin) }) {
		return
	}
	if known := s.files[shown]; known != nil {
		s.order.MoveToFront(known)
		return
	}
	if s.files == nil {
		s.files = map[string]*list.Element{}
	}
	s.files[shown] = s.order.PushFront(codeStudioDAPSource{shown, path})
	if s.order.Len() > codeStudioDAPSourcesKept {
		oldest := s.order.Remove(s.order.Back()).(codeStudioDAPSource)
		delete(s.files, oldest.shown)
	}
}

// find returns the path in the workspace for one that the page has from the adapter.
func (s *codeStudioDAPSources) find(shown string) (path string, named bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if known := s.files[shown]; known != nil {
		return known.Value.(codeStudioDAPSource).path, true
	}
	return "", false
}

// distrust takes a text of the page that can lead an adapter to a path.
func (s *codeStudioDAPSources) distrust(paths *codeStudioDAPPaths, text string) {
	text = strings.TrimPrefix(strings.TrimPrefix(text, "!"), "file://")
	begin, _, pattern := strings.Cut(text, "*")
	if paths == nil && codeStudioDAPBelow(begin, codeStudioWorkspaceRoot) && !strings.Contains(text, "..") {
		return // nothing in there is remembered anyway
	}
	absolute := strings.HasPrefix(begin, "/")
	switch {
	case (pattern || !absolute) && slices.Contains(strings.Split(text, "/"), ".."), strings.HasPrefix(begin, "~"):
		begin = "/" // nobody can say here where it leads
	case !absolute:
		return
	case !pattern:
		begin = pathpkg.Clean(begin)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	switch {
	case slices.ContainsFunc(s.own, func(known string) bool { return strings.HasPrefix(begin, known) }):
	case len(s.own) >= codeStudioDAPOwnPathsKept:
		s.own = []string{"/"}
	default:
		s.own = append(s.own, begin)
	}
}

// shown is pagePath, also for a workspace whose paths need no translation.
func (p *codeStudioDAPPaths) shown(path string) string {
	if p != nil {
		path, _ = p.pagePath(path)
	}
	return path
}

// noteSources looks at a request of the page before the adapter gets it. l.seq is still that of
// the requests before.
func (l *codeStudioDAPLink) noteSources(m codeStudioDAPMessage) {
	sources, paths := &l.session.sources, l.session.paths
	switch {
	case m.command == "setBreakpoints":
		_, named := sources.find(m.sourcePath())
		l.mu.Lock()
		defer l.mu.Unlock()
		// A number that comes twice could stand for either request.
		if named && m.seq > l.seq && m.seq <= codeStudioDAPExactSeq && len(l.questions) < codeStudioDAPQuestionsKept {
			if l.questions == nil {
				l.questions = map[int64]bool{}
			}
			l.questions[m.seq] = true
			return
		}
		delete(l.questions, m.seq)
	case m.command == "evaluate":
		// The console of Delve can change its settings: dlv config substitutePath <from> <to>
		if strings.Contains(strings.ToLower(m.text(m.arguments, "expression")), "substitutepath") {
			sources.distrust(paths, "/")
		}
	case slices.Contains(codeStudioDAPPlainRequests, m.command):
	case l.parent != nil && (m.command == "launch" || m.command == "attach"): // the configuration of js-debug itself, see claim
	case m.arguments != nil:
		var arguments any
		_ = json.Unmarshal(m.arguments.of(m.raw), &arguments)
		eachCodeStudioDAPText(arguments, func(text string) { sources.distrust(paths, text) })
	}
}

// eachCodeStudioDAPText leaves out what belongs to the program.
func eachCodeStudioDAPText(value any, take func(string)) {
	switch value := value.(type) {
	case string:
		take(value)
	case []any:
		for _, element := range value {
			eachCodeStudioDAPText(element, take)
		}
	case map[string]any:
		for name, member := range value {
			if !slices.Contains(codeStudioDAPOwnFields, name) {
				eachCodeStudioDAPText(member, take)
			}
		}
	}
}

// sourcePath returns the file a request of the page is about, "" if that is not clear.
func (m codeStudioDAPMessage) sourcePath() string {
	if m.arguments == nil {
		return ""
	}
	fields, ok := codeStudioJSONFields(m.raw, m.arguments.from, "source")
	source, given := fields["source"]
	if !ok || !given {
		return ""
	}
	if fields, ok = codeStudioJSONFields(m.raw, source.from, "path"); !ok {
		return ""
	}
	path := fields["path"]
	return codeStudioJSONString(path.of(m.raw))
}

type codeStudioDAPPlace struct {
	Source struct{ Path string }
}

// learnSources takes the places of code out of an answer or event of the adapter.
//
// The event "breakpoint" is not among them. It can be about a path of the page, and does not say
// so. Where a program gets to such a breakpoint, stackTrace names the file.
func (l *codeStudioDAPLink) learnSources(m codeStudioDAPMessage) {
	if m.body == nil {
		return
	}
	var body struct {
		StackFrames, Scopes, Breakpoints []codeStudioDAPPlace
		Sources                          []struct{ Path string }
		Instructions                     []struct{ Location struct{ Path string } }
	}
	switch {
	case m.kind == "event" && (m.event == "output" || m.event == "loadedSource"):
		// An output can be long, and seldom says where it comes from.
		fields, _ := codeStudioJSONFields(m.raw, m.body.from, "source")
		if source, given := fields["source"]; given && m.raw[source.from] == '{' {
			fields, _ = codeStudioJSONFields(m.raw, source.from, "path")
			path := fields["path"]
			l.session.sources.add(l.session.paths, codeStudioJSONString(path.of(m.raw)))
		}
		return
	case m.kind != "response" || !m.success:
		return
	}
	switch m.command {
	case "setBreakpoints":
		// The adapter can have cleaned the path of the page or followed a link in it. So the
		// answer counts only if the page has asked about a file of the adapter.
		l.mu.Lock()
		about := l.questions[m.requestSeq]
		delete(l.questions, m.requestSeq)
		l.mu.Unlock()
		if !about {
			return
		}
	case "stackTrace", "scopes", "loadedSources", "disassemble", "setFunctionBreakpoints", "setExceptionBreakpoints", "setInstructionBreakpoints":
	default:
		return
	}
	_ = json.Unmarshal(m.body.of(m.raw), &body) // what does not fit is no place
	take := func(path string) { l.session.sources.add(l.session.paths, path) }
	for _, places := range [][]codeStudioDAPPlace{body.StackFrames, body.Scopes, body.Breakpoints} {
		for _, place := range places {
			take(place.Source.Path)
		}
	}
	for _, source := range body.Sources {
		take(source.Path)
	}
	for _, instruction := range body.Instructions {
		take(instruction.Location.Path)
	}
}
