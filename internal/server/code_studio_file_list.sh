# Prints the names of all files below a folder, behind code_studio_enter.sh and the functions
# ask_git and raw_git (code_studio_git_command.go).
#
#   $1 the root of the workspace
#   $2 the folder, relative to the root, empty for the root itself
#
# Where Git works, it says what belongs to the folder: tracked and new files, without ignored
# ones. find names the rest, without folders of dependencies and caches. A workspace can hold
# several repositories, also inside of each other.
#
# Every record ends with NUL. One that begins with a slash is no name:
#
#   //list          the beginning. A login shell may have printed something in front of it
#   //repository X  X has a .git and gets a list of its own
#   //more          there are more repositories than that
#   //gone X        the following names of X are in the list of Git, but are no files here:
#                   deleted ones, submodules and what a sparse checkout leaves out
#   //git X         the following names lie in X, and Git has named them
#   //in X          the following names lie in X
#   //end           all names have been printed
#
# Standard error has the same marks as lines, and between them what find and Git could not
# read. code_studio_file_list.go reads both.

set -f
limit=100 depth=6
deps='node_modules bower_components .venv venv __pycache__ .tox site-packages .cache .local .cargo
  .rustup .gradle .m2 .npm .nvm .terraform .next .nuxt .svn .hg'
# A folder with such a name can also hold sources, so its files are in the list, but last.
built='target dist build out vendor coverage'
# Expressions for find. Their words are meant to fall apart below. The many names only matter
# for folders: every use has the files in front, so that find does not compare theirs.
is_dep='-name .aurago-*' is_built='' nl='
'
for name in $deps; do is_dep="$is_dep -o -name $name"; done
for name in $built; do is_built="$is_built -o -name $name"; done
is_file='( -type f -o -type l ) ! -name .git'
tab=$(printf '\t') bs=$(printf '\134')
GIT_OPTIONAL_LOCKS=0 GIT_NO_LAZY_FETCH=1 GIT_ALLOW_PROTOCOL='' GIT_TERMINAL_PROMPT=0
export GIT_OPTIONAL_LOCKS GIT_NO_LAZY_FETCH GIT_ALLOW_PROTOCOL GIT_TERMINAL_PROMPT

mark() {
  printf '//%s\000' "$1"
  printf '//%s\n' "$1" >&2
}

# Does Git say what belongs to this folder? Not if a repository above ignores it, such as the
# one with the settings of a home folder.
git_knows() {
  [ "$(ask_git rev-parse --is-inside-work-tree 2>/dev/null)" = true ] || return 1
  if [ -e .git ]; then return 0; fi
  ask_git check-ignore -q "$PWD" 2>/dev/null
  [ $? = 1 ]
}

# Makes lines of records and records of lines, so that a name may hold a line break.
swap() {
  tr '\n\000' '\000\n'
}

names_of_git() {
  mark "gone $1"
  # Several times as fast as ls-files -d, but it compares a file that is as new as the index.
  raw_git diff-files --relative --name-only --ignore-submodules --diff-filter=D -z || ask_git ls-files -d -z
  ask_git ls-files -z -u | swap | sed "s/^[^$tab]*$tab//" | swap | xargs -0 sh -c 'for name; do
      if [ ! -e "./$name" ] && [ ! -L "./$name" ]; then printf "%s\000" "$name"; fi
    done' sh
  ask_git ls-files -z -s | swap | sed -n "s/^160000 [0-9a-f]* [0-9]$tab//p" | swap
  if [ "$(ask_git config --bool core.sparseCheckout)" = true ]; then
    ask_git -c core.quotePath=false ls-files -t | sed -n 's/^S //p' | while IFS= read -r name; do
      if [ ! -e "./$name" ] && [ ! -L "./$name" ]; then printf '%s\000' "$name"; fi
    done
  fi
  mark "git $1"
  ask_git ls-files -z -c
  ask_git ls-files -z -o --exclude-standard
}

# The repositories in $1, as patterns for find. They have lists of their own.
patterns_below() {
  while IFS= read -r one; do
    case $one in "$1"/?*) printf '%s\n' "./${one#"$1"/}" ;; esac
  done <<END | sed "s/[][*?$bs]/$bs$bs&/g; s/{}/[{]}/g"
$repositories
END
}

names_of_find() {
  mark "in $1"
  inner=$(patterns_below "$1")
  set --
  while IFS= read -r one; do
    if [ -n "$one" ]; then set -- "$@" -o -path "$one"; fi
  done <<END
$inner
END
  find . $is_file -print0 -o -type d \( -name .git -o $is_dep "$@" $is_built \) -prune
  find . ! -type d -o \( -name .git -o $is_dep "$@" \) -prune -o \( ${is_built# -o } \) -prune \
    -exec find {} $is_file -print0 -o -type d \( -name .git -o $is_dep "$@" \) -prune \;
}

names_of() {
  if git_knows; then names_of_git "$1"; else names_of_find "$1"; fi
}

command -v find >/dev/null 2>&1 || exit 93
enter "$1" "$2"
mark list
repositories=$(find . -maxdepth "$depth" ! -type d ! -name .git -o \( -name "*$nl*" -o $is_dep $is_built \) -prune -o -name .git -prune -print 2>/dev/null |
  sed 's,/\.git$,,' | sort)
if [ "$(printf '%s\n' "$repositories" | wc -l)" -gt "$limit" ]; then
  repositories=$(printf '%s\n' "$repositories" | head -n "$limit")
  mark more
fi
while IFS= read -r one; do
  if [ -n "$one" ]; then mark "repository $one"; fi
done <<END
$repositories
END
names_of .
while IFS= read -r one; do
  # From the folder itself: its name can be a link by now.
  case $one in ./?*) (enter . "${one#./}" && names_of "$one") </dev/null ;; esac
done <<END
$repositories
END
mark end
