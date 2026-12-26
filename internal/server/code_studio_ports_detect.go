package server

import (
	"cmp"
	"context"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// Which TCP ports a workspace listens on. One script prints what the kernel knows, the
// decisions are made here.

const (
	codeStudioPortsTimeout  = 15 * time.Second
	codeStudioPortsAll      = "all" // every listener: the container belongs to the workspace
	codeStudioPortsOwn      = "own" // only those of the user: an SSH host has other services
	codeStudioPortsOutput   = 1 << 20
	codeStudioEphemeralPort = 32768 // from here on the kernel and the debug adapters choose
)

// codeStudioPortsScript prints the listening rows of /proc/net/tcp and tcp6 as they are,
// then for every process that holds one of these sockets:
//
//	p <pid> <studio tag or -> <lsp, dbg or -> <in or -> <name>
//	f <pid> <inode>
//
// $1 is the mode, $2 the folder of the workspace, $3 its ID. A "~" in front of the tag means
// that no program of this workspace has it. Only the tag and that ID are read from the
// environment of a process and only whether its folder is inside the workspace is
// printed, because both can hold secrets. "dbg" is the debugger itself, which its command line
// tells from the program with the same tag. "ls -n" asks no user database. A process whose
// descriptors the user may not read is not named. No backslash pairs in here: a fish
// login shell on an SSH host changes them.
const codeStudioPortsScript = `exec 2>/dev/null
LC_ALL=C
export LC_ALL
[ -r /proc/net/tcp ] || { echo '[aurago-ports unsupported]'; exit 0; }
mode=$1 home=$3 me=$(id -u) root=
[ "$mode" = own ] && root=$(cd "$2" && pwd -P)
[ "$root" = / ] && root=
rows=$(grep -h ':0000 0A ' /proc/net/tcp /proc/net/tcp6)
echo "[aurago-ports $me]"
echo "$rows"
wanted=
IFS='
'
for row in $rows; do
  unset IFS
  set -- $row
  [ "$mode" = own ] && [ "$8" != "$me" ] && continue
  case ${10} in ''|0|*[!0-9]*) ;; *) wanted="$wanted ${10}" ;; esac
done
unset IFS
about() {
  tag=- role=- inside=- from= name=
  for v in $(tr '\000' '\n' <"/proc/$1/environ" | grep -e '^AURAGO_STUDIO_SESSION=' -e '^AURAGO_STUDIO_WORKSPACE=' -e '^AURAGO_LSP_SESSION=' | cut -c 1-91); do
    case $v in
      AURAGO_STUDIO_SESSION=?*) tag=${v#*=} ;;
      AURAGO_STUDIO_WORKSPACE=*) from=${v#*=} ;;
      AURAGO_LSP_SESSION=*) role=lsp ;;
    esac
  done
  case $tag in
    *.dap.*) case $(tr '\000' ' ' <"/proc/$1/cmdline") in
      *'dlv dap --listen='* | *'/debugpy/adapter '*) role=dbg ;;
    esac ;;
  esac
  [ "$mode" = all ] || [ "$tag" = - ] || [ "$from" = "$home" ] || tag="~$tag"
  if [ -n "$root" ]; then
    case $(cd "/proc/$1/cwd" && pwd -P)/ in "$root"/*) inside=in ;; esac
  fi
  IFS= read -r name <"/proc/$1/comm"
  echo "p $1 $tag $role $inside $name"
}
if [ -n "$wanted" ]; then
  set --
  for i in $wanted; do set -- "$@" -e "socket:.$i]"; done
  ls -ln /proc/self/fd /proc/[0-9]*/fd | grep -e '^/proc/' "$@" | {
    set -f
    pid= known=
    while IFS= read -r line; do
      case $line in
        /proc/*) pid=${line#/proc/} pid=${pid%%/*} ;;
        *socket:*)
          [ "$pid" = self ] && continue
          [ "$pid" = "$known" ] || about "$pid"
          known=$pid
          i=${line##*socket:?}
          echo "f $pid ${i%?}" ;;
      esac
    done
  }
fi
echo '[aurago-ports end]'`

func codeStudioPortsCommand(mode, root, workspace string) []string {
	return []string{"/bin/sh", "-c", codeStudioPortsScript, "aurago-ports", mode, root, workspace}
}

// codeStudioListener is one listening socket with the process that is offered for it.
type codeStudioListener struct {
	address netip.Addr // unmapped, so a listener on ::ffff:127.0.0.1 is one on 127.0.0.1
	port    int
	uid     int
	inode   string
	owner   *codeStudioPortOwner // nil: the user may not see it
}

type codeStudioPortOwner struct {
	pid      int
	tag      string // raw
	foreign  bool   // the tag is one of another workspace, or nobody knows of which
	lsp      bool
	debugger bool // Delve or the adapter of debugpy, not what they debug
	inside   bool // its folder is in the workspace
	name     string
}

var errCodeStudioPortsUnsupported = &codeStudioRemoteError{Status: http.StatusConflict, Code: "ports_unsupported",
	Message: "Ports can only be found on Linux hosts."}

func (b *codeStudioLocalBackend) ListenPorts(ctx context.Context) ([]codeStudioPort, error) {
	result, err := b.h.docker.Exec(ctx, b.containerID, codeStudioPortsCommand(codeStudioPortsAll, codeStudioWorkspaceRoot, codeStudioLocalWorkspaceID), codeStudioPortsTimeout)
	if err != nil {
		return nil, fmt.Errorf("list the ports of the workspace: %w", err)
	}
	listeners, _, err := parseCodeStudioListeners(result.Output)
	if err != nil {
		return nil, err
	}
	return codeStudioPortsOf(listeners, func(codeStudioListener) bool { return true }), nil
}

func (b *codeStudioSSHBackend) ListenPorts(ctx context.Context) ([]codeStudioPort, error) {
	ctx, cancel := context.WithTimeout(ctx, codeStudioPortsTimeout)
	defer cancel()
	output := newCodeStudioCappedBuffer(codeStudioPortsOutput)
	if _, err := b.run(ctx, "exec "+codeStudioShellJoin(codeStudioPortsCommand(codeStudioPortsOwn, b.root, b.rec.ID)), nil, output, io.Discard, nil); err != nil {
		return nil, fmt.Errorf("list the ports of the workspace: %w", err)
	}
	listeners, uid, err := parseCodeStudioListeners(output.String())
	if err != nil {
		return nil, err
	}
	return codeStudioPortsOf(listeners, func(l codeStudioListener) bool { return l.uid == uid && l.owner.belongsToWorkspace() }), nil
}

// parseCodeStudioListeners reads the output of codeStudioPortsScript. uid is the user the
// script ran as.
func parseCodeStudioListeners(output string) (listeners []codeStudioListener, uid int, err error) {
	const start, end = "[aurago-ports ", "[aurago-ports end]"
	_, body, found := strings.Cut(output, start) // a login shell can print a greeting first
	head, body, complete := strings.Cut(body, "]\n")
	if strings.HasPrefix(head, "unsupported") {
		return nil, 0, errCodeStudioPortsUnsupported
	}
	body, _, ended := strings.Cut(body, end)
	uid, uidErr := strconv.Atoi(head)
	if !found || !complete || !ended || uidErr != nil {
		return nil, 0, &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "ports_unavailable",
			Message: "The workspace did not answer which ports are in use.", Err: fmt.Errorf("unexpected output of the ports script (%d bytes)", len(output))}
	}
	owners := map[string]*codeStudioPortOwner{}
	holders := map[string][]*codeStudioPortOwner{} // inode -> processes, a forked server has several
	for line := range strings.SplitSeq(body, "\n") {
		kind, rest, _ := strings.Cut(line, " ")
		switch kind {
		case "p":
			fields := strings.SplitN(rest, " ", 5)
			if len(fields) == 5 {
				pid, _ := strconv.Atoi(fields[0])
				tag, foreign := strings.CutPrefix(fields[1], "~")
				owners[fields[0]] = &codeStudioPortOwner{pid: pid, tag: strings.TrimPrefix(tag, "-"), foreign: foreign,
					lsp: fields[2] == "lsp", debugger: fields[2] == "dbg", inside: fields[3] == "in", name: codeStudioProcessName(fields[4])}
			}
		case "f":
			pid, inode, _ := strings.Cut(rest, " ")
			if owner := owners[pid]; owner != nil {
				holders[inode] = append(holders[inode], owner)
			}
		default:
			if listener, ok := parseCodeStudioListenRow(line); ok {
				listeners = append(listeners, listener)
			}
		}
	}
	for i := range listeners {
		if held := holders[listeners[i].inode]; len(held) > 0 {
			listeners[i].owner = slices.MinFunc(held, compareCodeStudioPortOwners)
		}
	}
	return listeners, uid, nil
}

// parseCodeStudioListenRow reads one row of /proc/net/tcp or tcp6:
//
//	0: 0100007F:1435 00000000:0000 0A 00000000:00000000 00:00000000 00000000 1000 0 44011 ...
//
// The address is printed as 32-bit words in the byte order of the machine. All of ours
// are little-endian.
func parseCodeStudioListenRow(line string) (codeStudioListener, bool) {
	fields := strings.Fields(line)
	if len(fields) < 10 || fields[3] != "0A" {
		return codeStudioListener{}, false
	}
	text, portText, _ := strings.Cut(fields[1], ":")
	raw, err := hex.DecodeString(text)
	port, portErr := strconv.ParseUint(portText, 16, 16)
	uid, uidErr := strconv.Atoi(fields[7])
	if err != nil || portErr != nil || uidErr != nil || port == 0 || (len(raw) != 4 && len(raw) != 16) {
		return codeStudioListener{}, false
	}
	for word := range slices.Chunk(raw, 4) {
		slices.Reverse(word)
	}
	address, _ := netip.AddrFromSlice(raw)
	return codeStudioListener{address: address.Unmap(), port: int(port), uid: uid, inode: fields[9]}, true
}

// codeStudioProcessName is the name of a process as the kernel knows it. New Node versions
// name their main thread, which says nothing to a reader.
func codeStudioProcessName(comm string) string {
	switch comm {
	case "MainThread", "node-MainThread":
		return "node"
	}
	return strings.Map(func(r rune) rune {
		if unicode.IsPrint(r) {
			return r
		}
		return -1
	}, strings.ToValidUTF8(comm, ""))
}

func compareCodeStudioPortOwners(a, b *codeStudioPortOwner) int {
	rank := func(o *codeStudioPortOwner) int {
		tag, ok := parseCodeStudioProcessTag(o.tag)
		switch {
		case o.runID() != "":
			return 0
		case ok && tag.Kind == codeStudioProcessDAP && tag.ThisBoot():
			return 1
		}
		return 2
	}
	return cmp.Or(cmp.Compare(rank(a), rank(b)), cmp.Compare(a.pid, b.pid))
}

// runID is the run of this workspace and this server process that started o. Runs of an
// earlier process are gone.
func (o *codeStudioPortOwner) runID() string {
	if tag, ok := parseCodeStudioProcessTag(o.tag); ok && !o.foreign && tag.Kind == codeStudioProcessRun && tag.ThisBoot() {
		return tag.Nonce
	}
	return ""
}

// codeStudioDatabaseNames are servers that hold data of the host. One of them can run in
// a folder of the workspace, which alone does not make it a part of it.
var codeStudioDatabaseNames = []string{"postgres", "postmaster", "mysqld", "mariadbd", "mongod", "mongos", "redis-server",
	"valkey-server", "memcached", "influxd", "clickhouse-serv", "clickhouse", "cockroach", "etcd", "beam.smp", "slapd", "qdrant"}

// belongsToWorkspace is the rule for SSH hosts: the workspace started the process, or it
// runs in a folder of the workspace. Language servers are never offered, whoever has them.
func (o *codeStudioPortOwner) belongsToWorkspace() bool {
	if o == nil {
		return false
	}
	if _, ok := parseCodeStudioProcessTag(o.tag); ok && !o.foreign || o.lsp {
		return true
	}
	return o.inside && !slices.Contains(codeStudioDatabaseNames, o.name)
}

// internal reports a listener of the studio itself. A debugged program inherits the tag
// of its debugger and is not internal: only a debugger chooses a high port on loopback. The
// inspector of Node needs that rule, because it listens in the process of the program.
func (l codeStudioListener) internal() bool {
	if l.owner == nil {
		return false
	}
	tag, tagged := parseCodeStudioProcessTag(l.owner.tag)
	if l.owner.lsp || l.owner.debugger || (tagged && tag.Kind == codeStudioProcessTunnel) {
		return true
	}
	return tagged && tag.Kind == codeStudioProcessDAP && l.address.IsLoopback() && l.port >= codeStudioEphemeralPort
}

// codeStudioDockerDNS is the name server the Docker engine puts into every container.
var codeStudioDockerDNS = netip.MustParseAddr("127.0.0.11")

// codeStudioPortsOf turns the listeners offered accepts into ports, in the order of their
// numbers. The others still count: a more specific one takes the connections of its address.
func codeStudioPortsOf(listeners []codeStudioListener, offered func(codeStudioListener) bool) []codeStudioPort {
	byPort := map[int][]codeStudioListener{}
	for _, l := range listeners {
		if l.address != codeStudioDockerDNS {
			byPort[l.port] = append(byPort[l.port], l)
		}
	}
	ports := []codeStudioPort{}
	for number, all := range byPort {
		var mine []codeStudioListener
		for _, l := range all {
			if offered(l) {
				mine = append(mine, l)
			}
		}
		if len(mine) == 0 {
			continue
		}
		port := codeStudioPort{Port: number, Addresses: []string{}, Internal: true}
		var owner *codeStudioPortOwner
		for _, l := range mine {
			if address := l.address.String(); !slices.Contains(port.Addresses, address) {
				port.Addresses = append(port.Addresses, address)
			}
			port.Internal = port.Internal && l.internal()
			if l.owner != nil && (owner == nil || compareCodeStudioPortOwners(l.owner, owner) < 0) {
				owner = l.owner
			}
		}
		slices.Sort(port.Addresses)
		if owner != nil {
			port.PID, port.Process, port.RunID, port.Tag = owner.pid, owner.name, owner.runID(), owner.tag
		}
		port.Hosts = codeStudioPortHosts(all, mine)
		ports = append(ports, port)
	}
	slices.SortFunc(ports, func(a, b codeStudioPort) int { return cmp.Compare(a.Port, b.Port) })
	return ports
}

var (
	codeStudioLoopback4 = netip.AddrFrom4([4]byte{127, 0, 0, 1})
	codeStudioLoopback6 = netip.IPv6Loopback()
)

// codeStudioPortHosts returns the loopback addresses that lead to one of mine, best first.
// all are the listeners of the same port.
func codeStudioPortHosts(all, mine []codeStudioListener) []string {
	reaches := func(host netip.Addr) bool {
		rank := func(l codeStudioListener) int { // the kernel prefers the most specific socket
			switch {
			case l.address == host:
				return 0
			case l.address == netip.IPv4Unspecified() && host.Is4():
				return 1
			case l.address == netip.IPv6Unspecified():
				return 2
			}
			return 3
		}
		best := slices.MinFunc(all, func(a, b codeStudioListener) int { return cmp.Compare(rank(a), rank(b)) })
		return rank(best) < 3 && slices.ContainsFunc(mine, func(l codeStudioListener) bool { return l.inode == best.inode && l.address == best.address })
	}
	var candidates []netip.Addr
	for _, l := range mine {
		switch {
		case l.address.IsLoopback():
			candidates = append(candidates, l.address)
		case l.address == netip.IPv4Unspecified():
			candidates = append(candidates, codeStudioLoopback4)
		}
	}
	for _, l := range mine {
		if l.address == netip.IPv6Unspecified() {
			// It usually takes IPv4 as well, and a container can lack ::1.
			candidates = append(candidates, codeStudioLoopback6, codeStudioLoopback4)
		}
	}
	hosts := []string{}
	for _, host := range candidates {
		if text := host.String(); !slices.Contains(hosts, text) && reaches(host) {
			hosts = append(hosts, text)
		}
	}
	return hosts
}
