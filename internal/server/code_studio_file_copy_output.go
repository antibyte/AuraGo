package server

import (
	"bytes"
	"errors"
	"net/http"
	pathpkg "path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
)

// codeStudioCopyOutput reads the records of code_studio_file_copy.sh.
type codeStudioCopyOutput struct {
	from string

	rest           []byte
	stage, missing string // the hidden name, and the folders that are a part of the copy
	there, kind    string
	code           int  // of cp, -1 without one
	compared       bool // the copy with its source: lost names everything that it does not have
	denied         bool // not everything may be read
	locked         bool // the folder may not be written to, once it has its place
	moved, ended   bool

	skipped, lost, changed codeStudioNamed
}

func newCodeStudioCopyOutput(from string) *codeStudioCopyOutput {
	none := codeStudioNamed{Paths: []string{}}
	return &codeStudioCopyOutput{from: from, code: -1, skipped: none, lost: none, changed: none}
}

func (o *codeStudioCopyOutput) Write(p []byte) (int, error) {
	o.rest = append(o.rest, p...)
	for {
		record, rest, ok := bytes.Cut(o.rest, []byte{0})
		if !ok {
			break
		}
		o.take(string(record))
		o.rest = rest
	}
	if len(o.rest) > codeStudioRecordLimit {
		return 0, errors.New("the copy has a record without an end")
	}
	return len(p), nil
}

func (o *codeStudioCopyOutput) take(record string) {
	what, value, _ := strings.Cut(record, " ")
	path := o.from + strings.TrimPrefix(value, ".")
	switch {
	case strings.HasSuffix(what, "//stage"): // the shell can say something before the first one
		o.stage = value
	case strings.HasSuffix(what, "//there"):
		o.there = value
	case strings.HasSuffix(what, "//moved"):
		o.moved = true
	case what == "//missing":
		o.missing = value
	case what == "//kind":
		o.kind = value
	case what == "//code":
		o.code, _ = strconv.Atoi(value)
	case what == "//compared":
		o.compared = true
	case what == "//lost":
		o.lost.add(path)
	case what == "//closed": // a folder that cp could not open; BusyBox says nothing about it
		o.lost.add(path)
		o.denied = true
	case what == "//changed":
		o.changed.add(path)
	case what == "//lock":
		o.locked = true
	case what == "//end":
		o.ended = true
	case strings.HasPrefix(record, "./"):
		o.skipped.add(o.from + record[1:])
	}
}

// failure returns why there is no complete copy.
func (o *codeStudioCopyOutput) failure(code int, said *codeStudioCopyComplaints) error {
	switch code {
	case codeStudioFileExists:
		return codeStudioOccupiedError{o.there}
	case codeStudioCopySpecial:
		return errCodeStudioSpecialFile
	case codeStudioCopyInside:
		return errCodeStudioCopyInside
	}
	if err := codeStudioEnterError(code); err != nil {
		return err
	}
	if o.kind == codeStudioThingSpecial {
		return errCodeStudioSpecialFile
	}
	said.end()
	complete := code == 0 && o.ended && o.lost.Count == 0 && o.kind != ""
	switch {
	case complete && o.code == 0 && (o.compared || said.serious+said.doubtful == 0):
		return nil
	case complete && o.code == 1 && o.compared && said.serious == 0 && said.doubtful+said.harmless > 0:
		return nil // cp has only named what belongs to no copy
	}
	if o.denied {
		said.cause = max(said.cause, codeStudioCopyDenied)
	}
	return said.failure(o.lost)
}

// hidden is the path of the folder in which the copy is made.
func (o *codeStudioCopyOutput) hidden(to string, tag codeStudioProcessTag) string {
	folder := strings.TrimSuffix(strings.TrimSuffix(pathpkg.Dir(to), o.missing), "/")
	return folder + "/" + codeStudioCopyFolder + tag.Nonce
}

// places returns the hidden path of the copy and the path that it gets. With new folders
// around the copy that is the outermost of them.
func (o *codeStudioCopyOutput) places(to string) (stage, place string) {
	folder := strings.TrimSuffix(strings.TrimSuffix(pathpkg.Dir(to), o.missing), "/")
	stage = folder + "/" + o.stage + "/copy"
	if o.missing == "" {
		return stage, to
	}
	first, _, _ := strings.Cut(o.missing, "/")
	return stage, folder + "/" + first
}

// codeStudioCopyComplaints sorts what cp says. It goes on after most of its complaints, so
// these alone do not tell whether something is missing. No name of a file has a say in it:
// the sentences are recognised where the program begins them, and the reason where it ends.
type codeStudioCopyComplaints struct {
	mu      sync.Mutex
	rest    []byte
	current string // can go on in the next line, if a name has a line break

	harmless, doubtful, serious int

	cause codeStudioCopyCause
	said  []string // the first ones, for the log
}

// codeStudioCopyCause is the reason that explains the others best, the larger one: a full disk
// is behind many complaints.
type codeStudioCopyCause int

const (
	codeStudioCopyDenied codeStudioCopyCause = iota + 1
	codeStudioCopyReadOnly
	codeStudioCopyFull
)

var (
	// codeStudioCopyHarmless are complaints about what belongs to no copy: special files, and
	// owners and times that this account may not set or the disk does not have. They come from
	// GNU, BusyBox and the BSDs. The path of the last form begins with a slash.
	codeStudioCopyHarmless = regexp.MustCompile(`(?s)^(?:failed to preserve |preserving |cannot create special file |cannot create fifo |setting permissions for |setting attribute ` +
		`|can't preserve |(?:chown|chmod|chflags|utimes|utimensat|mkfifo|mknod): |/.* is a (?:socket|fifo) \(not copied\)\.$)`)
	// codeStudioCopyDoubtful can be about a file that somebody has deleted meanwhile, or a
	// special file. The comparison knows better.
	codeStudioCopyDoubtful = regexp.MustCompile(`(?s)^(?:(?:cannot stat|can't stat|cannot access|cannot open|can't open) .*: No such file or directory$|can't create |skipping file )`)
)

func (c *codeStudioCopyComplaints) Write(p []byte) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.rest = append(c.rest, p...)
	for {
		line, rest, ok := bytes.Cut(c.rest, []byte("\n"))
		if !ok {
			break
		}
		c.rest = rest
		c.take(string(line))
	}
	if len(c.rest) > codeStudioLaunchNoiseLimit {
		c.take(string(c.rest))
		c.rest = nil
	}
	return len(p), nil
}

func (c *codeStudioCopyComplaints) take(line string) {
	program, text, ok := strings.Cut(line, ": ")
	switch {
	case ok && slices.Contains([]string{"cp", "mkdir", "aurago-copy"}, program):
		c.sort()
		c.current = text
	case c.current != "" && len(c.current) < codeStudioLaunchNoiseLimit:
		c.current += "\n" + line
	}
}

func (c *codeStudioCopyComplaints) sort() {
	text := c.current
	c.current = ""
	switch {
	case text == "":
		return
	case codeStudioCopyHarmless.MatchString(text):
		c.harmless++
		return
	case codeStudioCopyDoubtful.MatchString(text):
		c.doubtful++
	default:
		c.serious++
	}
	if len(c.said) < 5 {
		c.said = append(c.said, text)
	}
	c.cause = max(c.cause, codeStudioCopyReason(text))
}

// codeStudioCopyReason reads what the system has said: the words behind the last colon.
func codeStudioCopyReason(text string) codeStudioCopyCause {
	switch codeStudioAnswerTo(codeStudioBadRequest(text[strings.LastIndex(text, ": ")+1:])).Code {
	case "disk_full":
		return codeStudioCopyFull
	case "file_system_readonly":
		return codeStudioCopyReadOnly
	case "permission_denied":
		return codeStudioCopyDenied
	}
	return 0
}

// end has to come before anything is read from c.
func (c *codeStudioCopyComplaints) end() {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.rest) > 0 {
		c.take(string(c.rest))
		c.rest = nil
	}
	c.sort()
}

// failure is the answer when lost, or nobody knows what, is not in the copy.
func (c *codeStudioCopyComplaints) failure(lost codeStudioNamed) error {
	answer := &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "copy_failed", Message: "Not everything could be copied, so there is no copy."}
	switch c.cause {
	case codeStudioCopyDenied:
		answer.Status, answer.Code = http.StatusBadRequest, "permission_denied"
		answer.Message = "The account of the workspace may not read all of the files. Nothing was copied."
	case codeStudioCopyReadOnly:
		answer.Status, answer.Code, answer.Message = http.StatusBadRequest, "file_system_readonly", "This is a read-only file system. Nothing was copied."
	case codeStudioCopyFull:
		answer.Status, answer.Code, answer.Message = http.StatusInsufficientStorage, "disk_full", "There is no space left on the disk. Nothing was copied."
	}
	answer.Err = errors.New("copy: " + strings.Join(c.said, "\n"))
	if lost.Count > 0 {
		return answer.with("missing", lost)
	}
	return answer
}
