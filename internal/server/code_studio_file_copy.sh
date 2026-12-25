# Copies a file or a folder of the workspace, behind code_studio_enter.sh:
#
#   copy ROOT MARK FOLDER NAME TARGET-FOLDER TARGET-NAME replace|keep
#   clean ROOT MARK "" "" TARGET-FOLDER
#
# The copy is made next to its place under a hidden name, and code_studio_file_copy.go gives it
# the right one when it is complete. Folders of the target that do not exist yet are a part of
# it, so that everything appears in one step. clean removes a copy that will not be used.
#
# The output is records that end with NUL: marks, which start with "//", and the names of the
# special files that were left out. What cp complains about goes to standard error.

action=$1 root=$2 mark=$3 folder=$4 name=$5 target=$6 new=$7 replace=$8

mark() {
  printf '//%s\000' "$1"
}

# What stands at $1? Nothing is printed when nothing does.
thing() {
  if [ -L "$1" ]; then echo link
  elif [ -f "$1" ]; then echo file
  elif [ -d "$1" ]; then echo folder
  elif [ -e "$1" ]; then echo special
  fi
}

# Folders without the right to write are copied as they are, and have to go as well.
sweep() {
  rm -rf "./$1" 2>/dev/null && return
  chmod -R u+rwx "./$1" 2>/dev/null
  rm -rf "./$1"
}

if [ "$action" = copy ]; then
  enter "$root" "$folder"
  source=$PWD/$name
  kind=$(thing "./$name")
  case $kind in
    '') exit 90 ;;
    special) exit 94 ;;
    folder) if [ ! -r "./$name" ] || [ ! -x "./$name" ]; then exit 92; fi ;;
  esac
  # An open folder stays the same one, whatever its name leads to later.
  from=$source
  if [ -r . ] && [ -d /proc/self/fd ]; then
    exec 3<.
    from=/proc/self/fd/3/$name
  fi
fi

cd -P "$root" 2>/dev/null || exit 90
missing= way=$target
while [ -n "$way" ]; do
  part=${way%%/*} rest=''
  case $way in */*) rest=${way#*/} ;; esac
  if ! step "$part"; then
    missing=$way
    break
  fi
  # Upper and lower case can be the same, so the names do not tell.
  if [ "$action" = copy ] && [ "$kind" = folder ] && [ . -ef "$source" ] 2>/dev/null; then exit 95; fi
  way=$rest
done

if [ "$action" = clean ]; then
  for one in ./.aurago-copy-*-"$mark"; do
    if [ -e "$one" ] || [ -L "$one" ]; then sweep "${one#./}"; fi
  done
  exit 0
fi

if [ -z "$missing" ]; then
  there=$(thing "./$new")
  if [ -n "$there" ] && { [ "$replace" != replace ] || [ "$there" = folder ] || [ "$kind" = folder ]; }; then
    mark "there $there"
    exit 73
  fi
fi
[ -w . ] || exit 92

# No copy takes two hours: AuraGo was stopped in the middle of these.
now=$(date +%s)
for old in ./.aurago-copy-*-*; do
  time=${old#./.aurago-copy-}
  time=${time%%-*}
  case $time in '' | *[!0-9]*) continue ;; esac
  if [ $((now - time)) -gt 7200 ]; then sweep "${old#./}"; fi
done

stage=.aurago-copy-$now-$mark
trap 'sweep "$stage"; exit 1' HUP INT TERM
to=$stage
if [ -n "$missing" ]; then
  to=$stage/$new
  case $missing in */*) to=$stage/${missing#*/}/$new ;; esac
  mkdir -p "./${to%/*}" || exit 96
fi
mark "stage $stage"
mark "missing $missing"
cp -RPp "$from" "./$to"
code=$?
if [ "$(thing "./$to")" = folder ]; then
  (cd -P "${from%/*}/" && step "$name" && find . ! -type f ! -type d ! -type l -print0) 2>/dev/null
  find "./$to" ! -type f ! -type d ! -type l -exec rm -f {} + 2>/dev/null
fi
mark "kind $(thing "./$to")"
mark "code $code"
