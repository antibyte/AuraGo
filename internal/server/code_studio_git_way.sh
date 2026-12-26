# What is in the way of a change of the working tree, for code_studio_git_way.go. The caller puts
# $settings, the options of every Git command, in front of this. All names begin at the top of the
# repository and end with NUL.
#
#   ROOT way WRITES... + SIDES...   what exists where the change writes, and is not this same file in
#                                   the index; a slash at the end is a folder with files that Git
#                                   does not list. Behind "//renames": status, old and new name of
#                                   what the two sides of a merge have renamed
#   ROOT new SIDES...               the files that are new on one of the sides
#   ROOT index                      the index, if the disk takes "a" and "A" for the same name
#   ROOT same                       the first name of each pair in the input that is one file
#
# WRITES and SIDES are changes. Each one is one argument of three words:
#
#   tree FROM TO       the difference of two commits, "-" is one without files
#   fork A B           what is in B since it has left A
#   commits TIP ^NOT   every commit that a rebase makes anew
#   todo FILE -r|-R    every commit that waits in this file of Git, or the revert of each
#   index TO -         what TO has and the index does not have
#   names - -          the names in the input
#   here - -           the same, but they begin at ROOT
#
# "//failed" says that something is missing in the output, "//many" that renames are.

mode=$2
cd "$1" || exit 1
shift 2
exec 3>&1 4<&0
trees= filter=d mark=failed
ours() { git $settings --literal-pathspecs "$@"; }
failed() { printf "//%s\000" $mark >&3; }
empty=$(ours hash-object -t tree /dev/null) && prefix=$(ours rev-parse --show-prefix) && top=$(ours rev-parse --show-cdup) || exit 1
cd "./$top" || exit 1
export settings trees prefix

case $mode in
index)
  if [ ./.GIT -ef ./.git ]; then ours ls-files -z || failed; fi
  exit 0
  ;;
same)
  xargs -0 -n 20 sh -c 'while [ $# -gt 1 ]; do
      if [ ! -L "./$1" ] && [ "./$1" -ef "./$2" ]; then printf "%s\000" "$1"; fi
      shift 2
    done' sh
  exit
  ;;
esac

# The commit that has stopped is still the first one of a sequence.
waiting() {
  file=$(ours rev-parse --git-path "$1")
  if [ ! -f "$file" ]; then return; fi
  now=$(ours rev-parse --verify --quiet CHERRY_PICK_HEAD || ours rev-parse --verify --quiet REVERT_HEAD)
  awk "/^(p|pick|r|reword|e|edit|s|squash|f|fixup|m|merge|revert) / {
      at = 2
      if (\$2 ~ /^-[cC]\$/) at = 3
      else if (/^m/) next
      if (length(\$at) > 6 && \$at ~ /^[0-9a-f]+\$/) print \$at
    }" "$file" | { ours rev-list --no-walk=unsorted --stdin || failed; } | grep -v "^${now:--}"
}

# show CHANGE OPTIONS...
show() {
  kind=${1%% *} one=${1#* }
  shift
  two=${one#* } one=${one%% *}
  case $kind:$one in
  fork:*) kind=tree one=$(ours merge-base "$one" "$two" | head -n 1) ;;
  tree:HEAD) one=$(ours rev-parse --verify --quiet HEAD) ;; # nothing before the first commit
  tree:-) one= ;;
  esac
  if [ "$two" = - ]; then two=$empty; fi
  case $kind in
  tree) ours diff "$@" --ignore-submodules=none --diff-filter=$filter -z "${one:-$empty}" "$two" -- || failed ;;
  index) ours diff --cached "$@" --ignore-submodules=none --diff-filter=D -z "$one" -- || failed ;;
  commits) { ours rev-list "$one" "$two" -- || failed; } | each "$@" ;;
  todo) waiting "$one" | each -m $two "$@" ;;
  names) cat <&4 ;;
  here) xargs -0 sh -c 'for name do printf "%s%s\000" "$prefix" "$name"; done' sh <&4 ;;
  esac
}
each() { ours diff-tree --stdin -r --root --no-commit-id "$@" --diff-filter=$filter -z || failed; }

if [ $mode = new ]; then
  printf "//new\000"
  filter=A
  for change do show "$change" --name-only --no-renames; done
  exit 0
fi

for change do
  if [ "$change" = + ]; then break; fi
  tip=${change#* }
  case $change in
  tree* | fork*) if [ "${tip#* }" != - ]; then trees="$trees ${tip#* }"; fi ;;
  index* | commits*) trees="$trees ${tip%% *}" ;;
  todo*) trees="$trees $(waiting "${tip%% *}" | tail -n 1)" ;;
  esac
done

# Goes along every name. What is there is the thing itself, or a file or a link above it. $good is
# the last folder that was fine, $gone the last one that is not there: most names have the same one
# as the name before.
existing='good= gone=/
for name do
  case $name in "$gone"*) continue ;; esac
  rest=${name##*/}
  at=${name%"$rest"}
  if [ "$at" != "$good" ]; then
    good=$at rest=$name at=
    while case $rest in */*) ;; *) false ;; esac; do
      at=$at${rest%%/*} rest=${rest#*/}
      if [ -L "./$at" ] || [ ! -d "./$at" ]; then
        if [ ! -L "./$at" ] && [ ! -e "./$at" ]; then gone=$at/; fi
        rest= good=
        break
      fi
      at=$at/
    done
  fi
  at=$at$rest
  if [ -d "./$at" ] && [ ! -L "./$at" ]; then printf "d%s\000" "$at"
  elif [ -e "./$at" ] || [ -L "./$at" ]; then printf "f%s\000" "$at"; fi
done'

# A folder is in the way of a file with everything that Git would not bring back, also that of a
# submodule. It is in the way of a submodule too, unless it is one: Git leaves the folder on the disk
# when it goes to a commit without the submodule.
strange='ours() { git $settings --literal-pathspecs -c core.quotePath=false "$@" || printf "//failed\000"; }
holds() { [ -n "$(find "./$1" ! -type d -print | head -n 1)" ]; }
for one do
  case $one in
  f*)
    printf "%s\000" "${one#f}"
    continue
    ;;
  esac
  one=${one#d} link=
  for tree in $trees; do
    case $(ours ls-tree "$tree" -- "$one") in
    "160000 "*) link=1 ;;
    ?*)
      link=
      break
      ;;
    esac
  done
  if [ -n "$link" ]; then
    if [ -e "./$one/.git" ]; then continue; fi
    case $(ours ls-files -s -- "$one") in "160000 "*) continue ;; esac
  fi
  # Where Git shall not tell "a" from "A", the disk may still have both.
  ours -c core.ignorecase=false ls-files --others -z -- "$one"
  # Without the slash the index names the file whose place the folder has taken.
  if [ -z "$(ours ls-files --cached --others -- "$one/" | head -n 1)" ] && holds "$one"; then printf "%s/\000" "$one"; fi
  ours ls-files -s -- "$one" | sed -n "s/^160000 [0-9a-f]* [0-3].//p" | while IFS= read -r sub; do
    case $sub in \"*) sub=$one ;; esac
    if holds "$sub"; then printf "%s/\000" "$sub"; fi
  done
done'

{
  while [ $# -gt 0 ] && [ "$1" != + ]; do
    show "$1" --name-only --no-renames
    shift
  done | { xargs -0 sh -c "$existing" sh || failed; }
  printf "/\000"
  ours ls-files -z || failed
} | tr "\000\n" "\n\001" | LC_ALL=C awk "
  known { delete at[\"f\" \$0]; next }
  \$0 == \"/\" { known = 1; next }
  { at[\$0] = 1 }
  END { for (name in at) print name }" | tr "\n\001" "\000\n" | { xargs -0 sh -c "$strange" sh || failed; }

while [ "$1" != + ]; do shift; done
shift
if [ $# -gt 0 ]; then
  printf "//renames\000"
  filter=R mark=many
  for change do
    if show "$change" --name-status -M -l1000 2>&1 >&3 | grep -q "rename detection was skipped"; then failed; fi
  done
fi
exit 0
