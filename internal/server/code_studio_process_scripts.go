package server

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Shell side of the managed processes: how one starts, how its whole group ends. Both
// scripts need /bin/sh and /proc only, so old custom images without bash, setsid or ps
// work too. No backslash pairs in here: a fish login shell on an SSH host changes them.

// codeStudioLaunchScript replaces itself with the program ($3...) after it entered the
// folder $2 and found the program. Before that it prints one line with the nonce $1, so
// the caller knows whether the program really started. The line also names the session
// of the program (on hosts without /proc its process group), which finds children that
// neither carry the tag nor have a living parent. The variables are unset because one
// of the same name in the user's environment would reach the program.
const codeStudioLaunchScript = `_ag_n=$1 _ag_d=$2
shift 2
_ag_say() { printf '[aurago-start %s %s %s]' "$_ag_n" "$1" "$2"; }
cd "$_ag_d" 2>/dev/null || { _ag_say folder 0; exit 126; }
command -v "$1" >/dev/null 2>&1 || { _ag_say command 0; exit 127; }
_ag_g=
if [ -r "/proc/$$/stat" ]; then
  read -r _ag_s <"/proc/$$/stat"
  _ag_f() { set -- ${1##*") "}; _ag_g=$4; }
  _ag_f "$_ag_s"
else
  _ag_g=$(ps -o pgid= -p $$ 2>/dev/null)
  _ag_g=${_ag_g##* }
fi
_ag_say ok "${_ag_g:-0}" || exit 1
unset _ag_n _ag_d _ag_s _ag_g
exec "$@"`

// codeStudioLaunchNoiseLimit bounds what a login shell may print before the end of the
// start line.
const codeStudioLaunchNoiseLimit = 64 << 10

// codeStudioStartRefusal is behind a coded error of a start: the request was in order,
// but no program runs. Detail is what the workspace printed instead.
type codeStudioStartRefusal struct {
	Detail string
	Err    error
}

func (e *codeStudioStartRefusal) Error() string {
	if e.Err != nil {
		return e.Err.Error()
	}
	return "the workspace did not start the program"
}
func (e *codeStudioStartRefusal) Unwrap() error { return e.Err }

const (
	codeStudioCodeCwdNotFound     = "cwd_not_found"
	codeStudioCodeCommandNotFound = "command_not_found"
	codeStudioCodeStartRefused    = "start_refused"
	codeStudioCodeStartTimeout    = "start_timeout"
	codeStudioCodeCanceled        = "canceled"
	codeStudioCodeConnectionLost  = "ssh_connection_lost"
	codeStudioCodeSilent          = "ssh_unreachable"
)

// codeStudioRefusedStart is the error of a start that ended without a program.
func codeStudioRefusedStart(code, message, detail string, cause error) error {
	return &codeStudioRemoteError{Status: http.StatusConflict, Code: code, Message: message,
		Err: &codeStudioStartRefusal{Detail: detail, Err: cause}}
}

// awaitCodeStudioStart reads r up to the line of codeStudioLaunchScript. It returns the
// session of the program and the output that already followed the line. What came before
// it (greetings of a login shell) is dropped.
func awaitCodeStudioStart(r io.Reader, nonce string, spec codeStudioProcessSpec) (session int, rest []byte, err error) {
	marker := []byte("[aurago-start " + nonce + " ")
	var seen []byte
	chunk := make([]byte, 4096)
	for {
		n, readErr := r.Read(chunk)
		seen = append(seen, chunk[:n]...)
		if at := bytes.Index(seen, marker); at >= 0 {
			if line, after, complete := bytes.Cut(seen[at+len(marker):], []byte("]")); complete {
				status, group, _ := strings.Cut(string(line), " ")
				session, _ = strconv.Atoi(group)
				return session, after, codeStudioLaunchError(status, spec)
			}
		}
		if len(seen) > codeStudioLaunchNoiseLimit {
			readErr = errors.New("no complete start line in the first output")
		}
		if readErr != nil {
			if errors.Is(readErr, io.EOF) {
				readErr = nil
			}
			return 0, nil, codeStudioRefusedStart(codeStudioCodeStartRefused, "The workspace could not start the program.",
				strings.ToValidUTF8(string(seen), ""), readErr)
		}
	}
}

func codeStudioLaunchError(status string, spec codeStudioProcessSpec) error {
	switch status {
	case "ok":
		return nil
	case "folder":
		return codeStudioRefusedStart(codeStudioCodeCwdNotFound, "The folder "+codeStudioProcessCwd(spec)+" does not exist.", "", nil)
	case "command":
		message := spec.Argv[0] + " is not installed in this workspace."
		if strings.Contains(spec.Argv[0], "/") {
			message = spec.Argv[0] + " does not exist in this workspace."
		}
		return codeStudioRefusedStart(codeStudioCodeCommandNotFound, message, "", nil)
	}
	return codeStudioRefusedStart(codeStudioCodeStartRefused, "The workspace could not start the program.", status, nil)
}

func codeStudioProcessCwd(spec codeStudioProcessSpec) string {
	if spec.Cwd == "" {
		return codeStudioWorkspaceRoot
	}
	return spec.Cwd
}

// checkCodeStudioProcessSpec refuses a spec that would start something nobody can find
// again, and returns its tag.
func checkCodeStudioProcessSpec(spec codeStudioProcessSpec) (codeStudioProcessTag, error) {
	if len(spec.Argv) == 0 || spec.Argv[0] == "" {
		return codeStudioProcessTag{}, errCodeStudioNoCommand
	}
	tag, ok := parseCodeStudioProcessTag(spec.Tag)
	if !ok {
		return codeStudioProcessTag{}, fmt.Errorf("start code studio process: invalid tag %q", spec.Tag)
	}
	return tag, nil
}

// codeStudioEndGroupTimeout bounds one run of codeStudioEndGroupScript.
const codeStudioEndGroupTimeout = 10 * time.Second

const (
	codeStudioEndTag   = "end"   // Want is one tag
	codeStudioEndSweep = "sweep" // Want is the boot ID whose processes stay
)

// codeStudioEndRequest are the arguments of codeStudioEndGroupScript.
type codeStudioEndRequest struct {
	Mode, Want string
	Session    int // of the group, 0 = unknown
}

func (r codeStudioEndRequest) argv() []string {
	return []string{"/bin/sh", "-c", codeStudioEndGroupScript, "aurago-end-group", r.Mode, r.Want, strconv.Itoa(r.Session)}
}

// codeStudioEndGroupScript ends a group of processes and prints how many are left, after
// the reason if it knows one (codeStudioLeft). $1 is the mode, $2 the tag or boot ID, $3 the
// session the group was started in.
//
// The group are the processes that carry the tag in their environment, every process in
// a session of the group (children with a cleaned environment) and every child of the
// group. The sessions stay known after their tagged processes ended. Session 0, that of
// PID 1 and that of the script never count. A process is its PID and its start time, so
// a reused PID is not hit. A zombie has ended: the container's PID 1 collects none.
//
// TERM first (and CONT, for stopped programs), KILL for what is there three seconds
// later. A process that left the session, cleaned its environment and lost its parent
// is not found.
//
// What is left then belongs to another user, for example root after sudo, so that no signal
// reaches it, or it waits for a device that does not answer.
//
// Every environment is read by the shell itself unless grep can search binary data in
// one go; some builds of busybox stop at the first NUL, that of Debian only with -F. Without
// /proc, ps does the work.
const codeStudioEndGroupScript = `exec 2>/dev/null
mode=$1 want=$2 hint=$3 name=AURAGO_STUDIO_SESSION
group=' ' sessions=' ' left= own= first= state= ppid= sid= born=

facts() {
  f=
  [ -r "/proc/$1/stat" ] || return 1
  while IFS= read -r l || [ -n "$l" ]; do f="$f $l"; done <"/proc/$1/stat"
  set -- ${f##*") "}
  [ $# -ge 20 ] || return 1
  state=$1 ppid=$2 sid=$4 born=${20}
  [ "$state" != Z ] && [ "$state" != X ]
}
tagged() {
  e=
  while IFS= read -r l || [ -n "$l" ]; do e="$e$l "; done <"/proc/$1/environ"
  case $mode in
    end) case $e in *"$name=$want"*) return 0 ;; esac ;;
    sweep)
      case $e in
        *"$name=$want."*) return 1 ;;
        *"$name="*.run.*|*"$name="*.dap.*|*"$name="*.tun.*) return 0 ;;
      esac ;;
  esac
  return 1
}
candidates() {
  if [ "$(printf 'a\000b' | grep -cF b)" = 1 ]; then
    grep -lsF "$name=" /proc/[0-9]*/environ
  else
    for c in /proc/[0-9]*/environ; do [ -r "$c" ] && echo "$c"; done
  fi
}
add_session() {
  case $1 in ''|0|1|"$own"|"$first"|*[!0-9]*) return ;; esac
  case $sessions in *" $1 "*) ;; *) sessions="$sessions$1 " ;; esac
}
join() {
  group="$group$1/$3 "
  add_session "$2"
}
collect() {
  rows=
  for p in /proc/[0-9]*; do
    p=${p#/proc/}
    { [ "$p" = 1 ] || [ "$p" = $$ ]; } && continue
    facts "$p" && rows="$rows $p:$ppid:$sid:$born"
  done
  for c in $(candidates); do
    p=${c#/proc/}
    p=${p%/environ}
    { [ "$p" = 1 ] || [ "$p" = $$ ]; } && continue
    tagged "$p" && facts "$p" || continue
    case $group in *" $p/$born "*) ;; *) join "$p" "$sid" "$born" ;; esac
  done
  grew=1
  while [ $grew = 1 ]; do
    grew=0
    for r in $rows; do
      p=${r%%:*} r=${r#*:}
      ppid=${r%%:*} r=${r#*:}
      sid=${r%%:*} born=${r#*:}
      case $group in *" $p/$born "*) continue ;; esac
      case $sessions in
        *" $sid "*) ;;
        *) case $group in *" $ppid/"*) ;; *) continue ;; esac ;;
      esac
      join "$p" "$sid" "$born"
      grew=1
    done
  done
}
alive() {
  left=
  for m in $group; do
    facts "${m%/*}" && [ "$born" = "${m#*/}" ] && left="$left ${m%/*}"
  done
  [ -n "$left" ]
}

if [ -r /proc/self/stat ]; then
  facts $$; own=$sid
  facts 1; first=$sid
else
  own=$(ps -o pgid= -p $$); own=${own##* }
  list() {
    ps -axEww -o pid= -o ppid= -o pgid= -o stat= -o command= ||
      ps axeww -o pid= -o ppid= -o pgid= -o stat= -o command=
  }
  collect() {
    left=
    for r in $(list | awk -v tag="$name=" -v want="$want" -v seeds="$sessions" -v self=$$ '
      BEGIN { n = split(seeds, s, " "); for (i = 1; i <= n; i++) grp[s[i]] = 1 }
      { pid[NR] = $1; par[NR] = $2; pg[NR] = $3; st[NR] = $4
        if (index($0, tag want)) { hit[$1] = 1; grp[$3] = 1 } }
      END {
        do { grew = 0
          for (i = 1; i <= NR; i++) if (!(pid[i] in hit) && pid[i] > 1 && ((par[i] in hit) || (pg[i] in grp))) {
            hit[pid[i]] = 1; grp[pg[i]] = 1; grew = 1 }
        } while (grew)
        for (i = 1; i <= NR; i++) if ((pid[i] in hit) && pid[i] != self && st[i] !~ /^Z/) print pid[i] "/" pg[i]
      }'); do
      left="$left ${r%/*}"
      add_session "${r#*/}"
    done
  }
  alive() { collect; [ -n "$left" ]; }
  facts() {
    state=$(ps -o stat= -p "$1")
    case $state in ''|Z*) return 1 ;; esac
  }
fi
add_session "$hint"

send() { for p in $left; do kill -s "$1" "$p"; done; }
collect
alive || { echo 0; exit 0; }
send TERM
send CONT
nap=0.1 step=1 spent=0
sleep $nap || nap=1 step=10
while alive && [ $spent -lt 30 ]; do
  sleep $nap
  spent=$((spent + step))
done
rounds=0
while collect; alive && [ $rounds -lt 20 ]; do
  send KILL
  sleep $nap
  rounds=$((rounds + step))
done
why= count=0
for p in $left; do
  facts "$p" || continue
  count=$((count + 1))
  if ! kill -0 "$p"; then
    why=other_user
  else
    case $why$state in [DU]*) why=device ;; esac
  fi
done
echo $why $count`

// parseCodeStudioEndGroup reads the end of what codeStudioEndGroupScript has printed.
func parseCodeStudioEndGroup(output string) (codeStudioLeft, bool) {
	words := strings.Fields(output)
	if len(words) == 0 {
		return codeStudioLeft{}, false
	}
	count, err := strconv.Atoi(words[len(words)-1])
	if err != nil || count < 0 {
		return codeStudioLeft{}, false
	}
	left := codeStudioLeft{Count: count}
	if len(words) > 1 && count > 0 {
		switch why := words[len(words)-2]; why {
		case codeStudioLeftOtherUser, codeStudioLeftDevice:
			left.Why = why
		}
	}
	return left, true
}

// codeStudioLostError tells why the end of a process could not be observed. It comes
// with a nil exit code.
type codeStudioLostError struct{ Code, Message string }

func (e *codeStudioLostError) Error() string { return e.Message }

var (
	errCodeStudioContainerStopped = &codeStudioLostError{"container_stopped", "The workspace container was stopped."}
	errCodeStudioConnectionLost   = &codeStudioLostError{"connection_lost", "The connection to the workspace was lost."}
	errCodeStudioExitUnknown      = &codeStudioLostError{"exit_unknown", "The workspace did not report how the program ended."}
)

// codeStudioCanceledStart names the end of a start whose context ended.
func codeStudioCanceledStart(ctx context.Context) error {
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		return codeStudioRefusedStart(codeStudioCodeStartTimeout, "The program did not start in time.", "", ctx.Err())
	}
	return &codeStudioRemoteError{Status: http.StatusRequestTimeout, Code: codeStudioCodeCanceled, Message: "The request was canceled", Err: ctx.Err()}
}
