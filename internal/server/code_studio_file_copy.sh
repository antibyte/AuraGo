# Copies a file or a folder of the workspace, behind code_studio_enter.sh:
#
#   copy ROOT MARK FOLDER NAME TARGET-FOLDER TARGET-NAME replace|keep
#   clean ROOT MARK "" "" TARGET-FOLDER TARGET-NAME lock|""
#
# The copy is made next to its place in a folder with a hidden name, and
# code_studio_file_copy.go moves it out when it is complete. Folders of the target that do not
# exist yet are a part of it, so that everything appears in one step. clean removes the hidden
# folder with whatever is still in it.
#
# The output is records that end with NUL: marks, which start with "//", and the names of the
# special files that were left out. What cp complains about goes to standard error.

action=$1 root=$2 mark=$3 folder=$4 name=$5 target=$6 new=$7 replace=$8 lock=$8
stage=.aurago-copy-$mark
unset TIME_STYLE QUOTING_STYLE LS_BLOCK_SIZE BLOCK_SIZE BLOCKSIZE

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

# Without the copy in it, the hidden folder is that of a copy which has got its place. A move
# whose answer is missing can still be on its way: it must not find a copy that is half gone.
clean() {
  if [ -d "./$stage" ] && [ ! -e "./$stage/copy" ] && [ ! -L "./$stage/copy" ]; then
    moved=1
    mark moved
  fi
  mv "./$stage/copy" "./$stage/gone" 2>/dev/null
  sweep "$stage" || left=1
}

# Everything in $1, in lines with kind, size and name.
listing() {
  if [ "$kind" = folder ]; then (cd -P "$1" && ls -lnAR .); else ls -ln "$1"; fi 2>/dev/null
}

# What in $1 is newer than the beginning of the copy?
newer() {
  if [ "$kind" = folder ]; then (cd -P "$1" && find . -newer "$began"); else find "$1" -newer "$began"; fi 2>/dev/null
}

# cp can leave something out or cut it without a word that AuraGo understands. So this reads
# what was in the source, what is in the copy and what is in the source now, and says what is
# lost. What is new, gone or has another size than before is no mistake of the copy. The marks
# of the parts begin with $mark, because the target of a link can be any text.
compare() {
  if command -v awk >/dev/null 2>&1; then
    awk -v kind="$kind" -v own="//$mark " '
      index($0, own) == 1 {
        part = substr($0, length(own) + 1)
        if (part ~ /^code /) print "//" part
        dir = "."
        next
      }
      part == "newer" { newer[kind == "folder" ? $0 : "."] = 1; next }
      part == "future" { future[kind == "folder" ? $0 : "."] = 1; next }
      part == "closed" { print "//closed " $0; next }
      match($0, /^[^ ]+ +[0-9]+ +[^ ]+ +[^ ]+ +[0-9][0-9, ]* +[A-Z][a-z][a-z] +[0-9]+ +[0-9:]+ /) {
        if ($0 !~ /^[-dl]/) next
        path = kind == "folder" ? dir "/" substr($0, RLENGTH + 1) : "."
        if (/^l/) sub(/ -> .*/, "", path)
        is = /^d/ ? "d" : substr($0, 1, 1) $5
        if (part == "before") before[path] = is
        else if (part != "after") copy[path] = is
        else {
          fresh = path in newer && !(path in future)
          if (path in before && !(path in copy)) print "//lost " path
          else if (copy[path] != is) print (before[path] == is && !fresh ? "//lost " : "//changed ") path
          else if (is != "d" && fresh) print "//changed " path
          delete copy[path]
          delete before[path]
        }
        next
      }
      /^[-dl][-r][-w]/ { odd = 1 }
      /^\.(\/|:$)/ { dir = $0; if (!sub(/:$/, "", dir)) dir = dir "?" }
      END {
        for (path in before) print "//changed " path
        if (part == "end" && !odd) print "//compared"
      }'
  else
    while IFS= read -r line; do
      case $line in "//$mark code "*) echo "//${line#* }" ;; esac
    done
  fi | tr '\n' '\000'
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
missing= way=$target left=0 moved=
while [ -n "$way" ]; do
  part=${way%%/*} rest=''
  case $way in */*) rest=${way#*/} ;; esac
  # The hidden folder is where the first missing folder was. That one can exist by now.
  if [ "$action" = clean ]; then clean; fi
  if ! step "$part"; then
    missing=$way
    break
  fi
  # Upper and lower case can be the same, so the names do not tell.
  if [ "$action" = copy ] && [ "$kind" = folder ] && [ . -ef "$source" ] 2>/dev/null; then exit 95; fi
  way=$rest
done

if [ "$action" = clean ]; then
  if [ -z "$missing" ] && [ -z "$moved" ]; then clean; fi
  if [ "$lock" = lock ] && [ -n "$moved" ] && [ ! -L "./$new" ]; then chmod u-w "./$new"; fi
  exit "$left"
fi

if [ -z "$missing" ]; then
  there=$(thing "./$new")
  if [ -n "$there" ] && { [ "$replace" != replace ] || [ "$there" = folder ] || [ "$kind" = folder ]; }; then
    mark "there $there"
    exit 73
  fi
fi
[ -w . ] || exit 92

trap 'sweep "$stage"; exit 1' HUP INT TERM
mkdir "./$stage" || exit 96
mark "stage $stage"
mark "missing $missing"
# Git shows nothing of a folder that says this about itself.
echo '*' >"./$stage/.gitignore" || exit 96
began=$PWD/$stage/.gitignore
to=$stage/copy
if [ -n "$missing" ]; then
  case $missing in */*) to=$to/${missing#*/} ;; esac
  mkdir -p "./$to" || exit 96
  to=$to/$new
fi
{
  echo "//$mark before"
  listing "$from"
  echo "//$mark future"
  newer "$from"
  cp -RPp "$from" "./$to" >&2
  code=$?
  echo "//$mark code $code"
  listing "./$to"
  echo "//$mark newer"
  newer "$from"
  if [ "$code" != 0 ] && [ "$kind" = folder ]; then
    echo "//$mark closed"
    (cd -P "$from" && find . -type d) 2>/dev/null | while IFS= read -r way; do
      if [ -d "$from/$way" ] && { [ ! -r "$from/$way" ] || [ ! -x "$from/$way" ]; }; then echo "$way"; fi
    done
  fi
  echo "//$mark after"
  listing "$from"
  echo "//$mark end"
} | compare
if [ "$(thing "./$to")" = folder ]; then
  (cd -P "${from%/*}/" && step "$name" && find . ! -type f ! -type d ! -type l -print0) 2>/dev/null
  find "./$to" ! -type f ! -type d ! -type l -exec rm -f {} + 2>/dev/null
fi
mark "kind $(thing "./$to")"
# A folder without the right to write cannot move to another one.
if [ -z "$missing" ] && [ "$kind" = folder ] && [ ! -w "./$to" ]; then
  chmod u+w "./$to" && mark lock
fi
mark end
