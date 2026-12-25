package server

// The scripts around a command of the agent on an SSH workspace. They run on servers of the
// user, so they need no more than a POSIX shell, find, awk, tar, stat, mktemp and xargs -0;
// without Git they still work. They only read the workspace and its repositories: no index
// is written, no lock taken, no hook and no filter run, and nothing is fetched. What they
// write lies in a folder of its own among the temporary files.

// codeStudioSnapshotNames is the common part. "$1" is the root of the workspace.
var codeStudioSnapshotNames = codeStudioGitOwnShell + codeStudioGitRawShell + `exec 2>/dev/null
cd "$1" || exit 3
AURAGO_ROOT=$(pwd -P)
export LC_ALL=C GIT_OPTIONAL_LOCKS=0 GIT_NO_LAZY_FETCH=1 GIT_ALLOW_PROTOCOL= GIT_TERMINAL_PROMPT=0 COPYFILE_DISABLE=1
umask 077

# Lists have one name per line; a line break in a name becomes \001 meanwhile.
lines() { tr '\000\n' '\n\001'; }
zeros() { tr '\n\001' '\000\n'; }
below() { P=$1 awk '{ print ENVIRON["P"] $0 }'; }

# rank sorts lines of state: first the files that somebody wrote, then binary ones, then
# folders of dependencies and build results. The limits go to the first ones.
rank() {
  awk '{ path = $0; sub(/^[^|]*[|][^|]*[|]/, "", path); last = (path ~ ENVIRON["made"]) * 2 + (tolower(path) ~ ENVIRON["binary"]); print last $0 }' | sort | cut -c 2-
}

# names lists the files and folders in $to.names and what Git ignores in $to.hidden. For
# every repository, $to.index.<n> has the hash and name of each file, $to.changed.<n> the
# names of those that differ from it.
names() {
  : >"$to.names"
  : >"$to.hidden"
  if own_tree . && ask_git rev-parse --is-inside-work-tree >&2 && ! ask_git check-ignore -q "$PWD"; then
    echo . >"$to.repos"
  else
    set -- -name node_modules -o -name __pycache__ -o -name .venv -o -name .cache
    find . \( "$@" \) -prune -o -name .git -prune -print0 | lines | sed 's|/\.git$||' | head -n 200 | while IFS= read -r at; do
      if (cd "$at" && own_tree .); then printf '%s\n' "$at"; fi # else its files are like all others
    done >"$to.repos"
    find . -name .git -prune -o \( "$@" \) -prune -print0 | lines >"$to.hidden"
    while IFS= read -r at; do
      set -- "$@" -o -path "$(printf '%s\n' "$at" | sed 's/[][*?]/[&]/g')"
    done <"$to.repos"
    find . \( -name .git -o "$@" \) -prune -o -print0 | lines | sed '/^\.$/d' | head -n "$most" >"$to.names"
    cat "$to.repos" >>"$to.names"
  fi
  n=0
  while IFS= read -r at; do
    n=$((n + 1))
    if [ "$n" -gt 200 ]; then break; fi
    case $at in .) under=./ ;; *) under=$at/ ;; esac
    (
      cd "$at" || exit
      ask_git ls-files -s -z | lines >"$to.stage"
      under=$under awk '{ tab = index($0, "\t"); split(substr($0, 1, tab), f, " ") }
        f[1] != "160000" && f[3] == 0 { print f[2] "\t" ENVIRON["under"] substr($0, tab + 1) }' "$to.stage" >"$to.index.$n"
      {
        # Without an answer every file counts as changed.
        { raw_git diff-files -z --name-only --relative --ignore-submodules=all || ask_git ls-files -z; } | lines
        ask_git ls-files -v -z | lines | sed -n 's/^[a-zS] //p'
      } | below "$under" >"$to.changed.$n"
      sed 's/^[^	]*	//' "$to.stage" | below "$under" >>"$to.names"
      ask_git ls-files -o --exclude-standard -z | lines >"$to.others"
      sed '/\/$/d' "$to.others" | below "$under" >>"$to.names"
      ask_git ls-files -o -i --exclude-standard --directory -z | lines | sed 's|/$||' | below "$under" >>"$to.hidden"
      # Folders without a file of the repository, for the empty ones among them.
      ask_git ls-files -o --exclude-standard --directory -z | lines | sed -n 's|/$||p' | while IFS= read -r folder; do
        [ -e "$folder/.git" ] || printf '%s\n' "$folder"
      done | below ./ | zeros | xargs -0 sh -c '[ $# = 0 ] || exec find "$@" \( -name .git -o -name node_modules \) -prune -o -type d -print0' sh |
        lines | sed 's|^\./||' | below "$under" >>"$to.names"
      # Repositories inside: submodules, and those that Git reports as one folder.
      { sed -n 's/^160000 [^	]*	//p' "$to.stage"; sed -n 's|/$||p' "$to.others"; } | while IFS= read -r inner; do
        [ -e "$inner/.git" ] && printf '%s\n' "$inner"
      done | below "$under" >>"$to.repos"
    )
  done <"$to.repos"
}

# state describes the files of a list and the folders around them: mode, size and inode;
# three times; the name.
state() {
  if stat -c %s . >&2; then set -- -c '%f %s %i|%Y %y %z|%n'; else set -- -f '%Xp %z %i|%m %Fm %Fc|%N'; fi
  sort -u | awk -v odd="$to.odd" '
    /\001/ { print >odd; next }
    { print; while ((at = match($0, /\/[^\/]*$/)) > 2) { $0 = substr($0, 1, at - 1); if ($0 in seen) break; seen[$0]; print } }' |
    sort -u | zeros | xargs -0 stat "$@" |
    awk '{ if ($1 ~ /^4...$/) { split($1, m, " "); at = index($0, "|"); rest = substr($0, at + 1); $0 = $1 " 0 0||" substr(rest, index(rest, "|") + 1) } print }' | sort
}
`

// codeStudioSnapshotBegin notes how the workspace is and secures the contents that Git does
// not have. It prints the folder of the snapshot. Exit code 4: too many files.
var codeStudioSnapshotBegin = codeStudioProgram(codeStudioSnapshotNames, `
# $2: most files, $3: most bytes of one content, $4 and $5: most copies and their bytes,
# $6 and $7: patterns for rank
most=$(($2 + 1)) made=$6 binary=$7
export made binary
find "${TMPDIR:-/tmp}/" -maxdepth 1 -name 'aurago-turn.*' -mmin +1440 -exec rm -rf {} +
T=$(mktemp -d "${TMPDIR:-/tmp}/aurago-turn.XXXXXX") || exit 3
trap 'rm -rf "$T"' EXIT
trap 'exit 3' HUP INT TERM PIPE
to=$T/a
names
state <"$to.names" >"$to.state"
[ "$(wc -l <"$to.state")" -le "$2" ] || exit 4

# Git has the bytes of a file if the file did not change and its size is that of the
# object: conversions, such as line ends or LFS, change the size.
n=0
while IFS= read -r at; do
  n=$((n + 1))
  [ -s "$to.index.$n" ] || continue
  awk '
    FILENAME == ARGV[1] { changed[$0]; next }
    FILENAME == ARGV[2] { path = $0; sub(/^[^|]*[|][^|]*[|]/, "", path); size[path] = $2; next }
    { tab = index($0, "\t"); path = substr($0, tab + 1) }
    (path in size) && !(path in changed) { print substr($0, 1, tab) size[path] "\t" path }' "$to.changed.$n" "$to.state" "$to.index.$n" >"$T/known"
  cut -f 1 "$T/known" | (cd "$at" && ask_git cat-file --batch-check='%(objectsize)') | paste - "$T/known" |
    awk -F '\t' -v n="$n" '$1 == $3 { hash = $2; sub(/^[^\t]*\t[^\t]*\t[^\t]*\t/, ""); print n "\t" hash "\t" $0 }' >>"$T/clean"
done <"$to.repos"
[ -e "$T/clean" ] || : >"$T/clean"

# Everything else is copied. A command that writes into a file leaves nothing else of it.
awk '
  FILENAME == ARGV[1] { sub(/^[^\t]*\t[^\t]*\t/, ""); clean[$0]; next }
  /^[8aA]/ { path = $0; sub(/^[^|]*[|][^|]*[|]/, "", path); if (!(path in clean)) print }
' "$T/clean" "$to.state" | rank | awk -v each="$3" -v files="$4" -v bytes="$5" '
  { size = $2; if (size > each || total + size > bytes || ++count > files) next; total += size; sub(/^[^|]*[|][^|]*[|]/, ""); print }
' >"$T/copies"
mkdir "$T/keep" || exit 3
zeros <"$T/copies" | T=$T xargs -0 sh -c '[ $# = 0 ] || tar -cf - "$@" | tar -xf - -C "$T/keep"' sh

# Whatever the command writes has to be newer than this file. The clock of a file system
# ticks a hundred times a second, or only once: then no time in the workspace has a fraction.
: >"$T/began"
if { stat -c '8|%y' . || stat -f '8|%Fm' .; cat "$to.state"; } |
  awk -F '|' '/^8/ && $2 ~ /[.]0*[1-9]/ { exact = 1 } END { exit !exact }'; then sleep 0.02; else sleep 1; fi
printf 'aurago-snapshot\n%s\n' "$T" || exit 3
trap - EXIT
`)

// codeStudioSnapshotEnd prints what has changed since, with contents, and removes the
// folder of the snapshot. parseCodeStudioSnapshot reads it.
var codeStudioSnapshotEnd = codeStudioProgram(codeStudioSnapshotNames, `
# $2: the folder of the snapshot, $3: most lines, $4: most bytes of one content,
# $5: most contents, $6 and $7: most bytes of all contents before and after, $8 and $9:
# patterns for rank, $10: most files
T=$2 made=$8 binary=$9 most=${10}
export made binary
case $T in */aurago-turn.*) [ -d "$T" ] || exit 3 ;; *) exit 3 ;; esac
trap 'rm -rf "$T"' EXIT
trap 'exit 3' HUP INT TERM PIPE
to=$T/b
names
[ "$(wc -l <"$to.names")" -lt "$most" ] || exit 4
# Files that Git ignores by now still count. Where upper and lower case are the same, a file
# with a new name also answers to its old one: the same inode gives that away.
cat "$T/a.names" "$to.names" | state >"$to.all"
: >"$T/ended"
sort "$to.names" >"$T/sorted"
if [ -z "$(sort "$T/a.names" | comm -23 - "$T/sorted" | head -n 1)" ]; then
  mv "$to.all" "$to.state"
else
  awk '
    pass == 1 { listed[$0]; next }
    { path = $0; sub(/^[^|]*[|][^|]*[|]/, "", path); split($0, part, "|"); split(part[1], f, " "); key = f[3] tolower(path) }
    pass == 2 { if (path in listed) names[key]; next }
    /^4/ || (path in listed) || !(key in names)
  ' pass=1 "$to.names" pass=2 "$to.all" pass=3 "$to.all" >"$to.state"
fi
comm -23 "$T/a.state" "$to.state" >"$T/gone.all"
comm -13 "$T/a.state" "$to.state" >"$T/come.all"

# A file that Git ignored before the command was there or not: nobody knows.
awk '
  function name(line) { sub(/^[^|]*[|][^|]*[|]/, "", line); return line }
  FILENAME == ARGV[1] { hidden[$0]; next }
  FILENAME == ARGV[2] { old[name($0)]; next }
  { path = name($0); if (!(path in old)) while (1) { if (path in hidden) next; if ((at = match(path, /\/[^\/]*$/)) < 3) break; path = substr(path, 1, at - 1) } print }
' "$T/a.hidden" "$T/gone.all" "$T/come.all" >"$T/come.seen"

# Files that were written with the same content are left out.
awk -v clean="$T/check.clean" -v kept="$T/check.kept" '
  function name(line) { sub(/^[^|]*[|][^|]*[|]/, "", line); return line }
  FILENAME == ARGV[1] { path = $0; sub(/^[^\t]*\t[^\t]*\t/, "", path); split($0, f, "\t"); hash[path] = f[2]; next }
  FILENAME == ARGV[2] { copy[$0]; next }
  { path = name($0); split($0, f, "|"); split(f[1], m, " "); split(f[2], t, " ") }
  FILENAME == ARGV[3] { mode[path] = m[1]; size[path] = m[2]; inode[path] = m[3]; time[path] = t[1] t[2] t[3]; next }
  !(path in mode) || mode[path] != m[1] || size[path] != m[2] || m[1] !~ /^8/ { next }
  path in hash { print hash[path] "\t" path >clean; next }
  path in copy { print path >kept; next }
  inode[path] == m[3] && time[path] == t[1] t[2] t[3] { print path }
' "$T/clean" "$T/copies" "$T/gone.all" "$T/come.seen" >"$T/same"
if [ -e "$T/check.clean" ]; then
  cut -f 2- "$T/check.clean" | ask_git hash-object --no-filters --stdin-paths | paste - "$T/check.clean" |
    awk -F '\t' '$1 == $2 { sub(/^[^\t]*\t[^\t]*\t/, ""); print }' >>"$T/same"
fi
if [ -e "$T/check.kept" ]; then
  head -n 5000 "$T/check.kept" | while IFS= read -r path; do cmp -s "$T/keep/$path" "$path" && printf '%s\n' "$path"; done >>"$T/same"
fi
for list in gone.all come.seen; do
  awk 'FILENAME == ARGV[1] { same[$0]; next } { path = $0; sub(/^[^|]*[|][^|]*[|]/, "", path) } !(path in same) { print }' "$T/same" "$T/$list" | rank >"$T/${list%.*}"
done

# born lists the files and links that the command has brought in instead of writing them:
# they were changed at another time than while it ran, or they are older than it. They come
# from a place that nobody looked at, such as an ignored folder or /tmp, and this may be the
# only copy. A clock that was changed makes this list longer, not shorter. mv to another file
# system keeps only the time of the last change; many systems know no other one.
moment='function moment(text,  part) { split(text, part, " "); return part[1] + (match(text, /[.][0-9]+/) ? substr(text, RSTART, RLENGTH) : 0) }'
born() {
  printf '%s\n' "$T/began" "$T/ended" | state >"$T/times"
  : >"$T/brought"
  if stat -c %W . >&2; then set -- -c '%W %w|%n'; else set -- -f '%B %FB|%N'; fi
  awk -v brought="$T/brought" "$moment"'
    { split($0, part, "|"); split(part[1], f, " "); at = moment(part[2]); known = sprintf("%s %s %.7f", f[3], f[2], at) }
    FILENAME == ARGV[1] { if (/^8.*\/began$/) began = at; if (/^8.*\/ended$/) ended = at; next }
    FILENAME == ARGV[2] { inode[f[3]]; old[known]; next }
    !/^[8aA]/ || known in old { next }
    { sub(/^[^|]*[|][^|]*[|]/, "") }
    at <= began || at > ended { print >brought; next }
    !(f[3] in inode)' "$T/times" "$T/a.state" - |
    zeros | xargs -0 sh -c '[ $# -lt 3 ] || exec stat "$@"' sh "$@" |
    awk "$moment"'
      { bar = index($0, "|"); at = moment(substr($0, 1, bar - 1)) }
      FILENAME == ARGV[1] { if (/^8.*\/began$/) { split($0, part, "|"); began = moment(part[2]) } next }
      at > 0 && at <= began { print substr($0, bar + 1) }' "$T/times" -
  cat "$T/brought"
}
head -n "$3" "$T/come" | born >"$T/moved"

# pick writes the files and links of a list whose contents are sent to $3.files and $3.links.
pick() {
  : >"$3.files"
  : >"$3.links"
  awk -v each="$each" -v files="$files" -v bytes="$1" -v to="$3" '
    /^[8aA]/ {
      size = $2; link = $1 !~ /^8/
      if (size > each || total + size > bytes || ++count > files) next
      total += size; sub(/^[^|]*[|][^|]*[|]/, ""); print >(to (link ? ".links" : ".files"))
    }' "$2"
}
only() { awk 'FILENAME == ARGV[1] { wanted[$0]; next } $0 in wanted' "$1" "$2"; }
pack() { zeros | xargs -0 sh -c '[ $# = 0 ] || tar -cf - "$@"' sh; }
# A line break in the target makes the text too short, and the link counts as unknown.
targets() { while IFS= read -r path; do printf '%s\n' "$path" "$(readlink "$path" | tr -d '\n')"; done; }
each=$4 files=$5
pick "$6" "$T/gone" "$T/before"
pick "$7" "$T/come" "$T/after"
: >"$T/blobs"
: >"$T/blobs.names"
cat "$T/before.files" "$T/before.links" >"$T/before"
awk 'FILENAME == ARGV[1] { wanted[$0]; next } { path = $0; sub(/^[^\t]*\t[^\t]*\t/, "", path) } path in wanted { print }' "$T/before" "$T/clean" >"$T/wanted"
for n in $(cut -f 1 "$T/wanted" | sort -u); do
  awk -F '\t' -v n="$n" '$1 == n' "$T/wanted" >"$T/wanted.$n"
  if (cd "$(sed -n "${n}p" "$T/a.repos")" && cut -f 2 "$T/wanted.$n" | ask_git cat-file --batch) >"$T/objects"; then
    cat "$T/objects" >>"$T/blobs"
    cut -f 3- "$T/wanted.$n" >>"$T/blobs.names"
  fi
done
only "$T/before.files" "$T/copies" | (cd "$T/keep" && pack) >"$T/before.tar"
pack <"$T/after.files" >"$T/after.tar"

printf 'aurago-snapshot\n%s %s %s\n' $(wc -l <"$T/gone") $(wc -l <"$T/come") $(cat "$T/a.odd" "$T/b.odd" | sort -u | wc -l)
head -n "$3" "$T/gone"
echo
head -n "$3" "$T/come"
echo
cat "$T/moved"
echo
only "$T/before.links" "$T/copies" | (cd "$T/keep" && targets)
echo
targets <"$T/after.links"
echo
cat "$T/blobs.names"
echo
echo $(wc -c <"$T/blobs") $(wc -c <"$T/before.tar") $(wc -c <"$T/after.tar")
cat "$T/blobs" "$T/before.tar" "$T/after.tar"
`)
