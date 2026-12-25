# What a reset would take away. Lists of paths from the top of the repository, with "//" and its
# name in front of each. The list "failed" says that the others are not complete. Behind
# code_studio_git_look.sh. What is only on the disk is in code_studio_git_way.sh.
#
#   OTHER TO git...
#
#   unmerged   files with a conflict
#   staged     what the index has and HEAD does not have like this
#   different  what the commit OTHER does not have like the index
#   edited     what differs from the index
#   gone       what the index has and the disk does not have, or has something else in its place
#   reset      what the index does not have like the commit TO

one=$1 to=$2
shift 2
cd "$3" || exit 1
exec 3>&1

there() {
  xargs -0 sh -c 'for name; do if [ -e "./$name" ] || [ -L "./$name" ]; then printf "%s\000" "$name"; fi; done' sh
}

list() {
  printf "//%s\000" "$1"
}

failed() {
  printf "//failed\000" >&3
}

ask_programs "$3"
list unmerged
{ look "$@" diff --name-only --ignore-submodules --diff-filter=U -z -- || failed; } | there
list staged
{ "$@" diff --cached --name-only --no-renames --ignore-submodules --diff-filter=du -z HEAD -- || failed; } | there
if [ -n "$one" ]; then
  list different
  "$@" diff --cached --name-only --no-renames --ignore-submodules -z "$one" -- || failed
fi
list edited
{ look "$@" diff --name-only --no-renames --ignore-submodules --diff-filter=du -z -- || failed; } | there
list gone
look "$@" diff --name-only --no-renames --ignore-submodules --diff-filter=DT -z -- || failed
list reset
"$@" diff --cached --name-only --no-renames --ignore-submodules -z "$to" -- || failed
exit 0
