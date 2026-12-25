# What a change of the whole working tree would take away. Lists of paths from the top of the
# repository; code_studio_git_risk.go puts them together. Each one begins with a record "//"
# and its name. The list "failed" says that the others are not complete. Behind
# code_studio_git_look.sh.
#
#   way FROM TO steps|"" git...   files that Git does not track and where the change from FROM
#                                 to TO writes; with steps also where a replay of the commits
#                                 that only FROM has writes in between
#   lost OTHER TO hard|"" git...  contents that a reset to TO removes

action=$1 one=$2 to=$3 mode=$4
shift 4
cd "$3" || exit 1
exec 3>&1
empty=$("$@" hash-object -t tree /dev/null) || exit 1

# What Git does not track where a file with a name of the input has to be: this name, what is
# below it, or a file or a link in the place of a folder above it. The arguments are Git.
untracked() {
  xargs -0 sh -c 'for name; do
      at= rest=$name
      while case $rest in */*) true ;; *) false ;; esac; do
        at=$at${rest%%/*} rest=${rest#*/}
        if [ -L "./$at" ] || [ ! -d "./$at" ]; then rest=; break; fi
        at=$at/
      done
      at=$at$rest
      if [ -e "./$at" ] || [ -L "./$at" ]; then printf "%s\000" "$at"; fi
    done' sh | xargs -0 sh -c 'count=$1
      shift
      if [ $# -gt "$count" ]; then exec "$@"; fi' sh $(($# + 4)) "$@" ls-files --others -z -- || failed
}

there() {
  xargs -0 sh -c 'for name; do if [ -e "./$name" ] || [ -L "./$name" ]; then printf "%s\000" "$name"; fi; done' sh
}

list() {
  printf "//%s\000" "$1"
}

failed() {
  printf "//failed\000" >&3
}

if [ "$action" = way ]; then
  list untracked
  {
    "$@" diff --name-only --no-renames --diff-filter=d -z "${one:-$empty}" "${to:-$empty}" -- || failed
    if [ -n "$mode" ]; then
      { "$@" rev-list "$to..$one" -- || failed; } |
        "$@" diff-tree --stdin -r --root --no-commit-id --name-only --no-renames --diff-filter=A -z || failed
    fi
  } | untracked "$@"
else
  ask_programs "$3"
  list unmerged
  { look "$@" diff --name-only --ignore-submodules --diff-filter=U -z -- || failed; } | there
  list staged
  { "$@" diff --cached --name-only --no-renames --ignore-submodules --diff-filter=du -z HEAD -- || failed; } | there
  if [ -n "$one" ]; then
    list different
    "$@" diff --cached --name-only --no-renames --ignore-submodules -z "$one" -- || failed
  fi
  if [ -n "$mode" ]; then
    list edited
    { look "$@" diff --name-only --no-renames --ignore-submodules -z -- || failed; } | there
  fi
  list untracked
  { "$@" diff --cached --name-only --no-renames --diff-filter=D -z "$to" -- || failed; } | untracked "$@"
fi
exit 0
