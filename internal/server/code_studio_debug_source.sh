# Prints a file that a debugger has named, for code_studio_debug_source.go:
#
#   PATH LIMIT
#
# The record "//source", the size, the path without links and the content, up to one byte more
# than LIMIT and only if the size is not above it. A record ends with NUL. The path may be a
# link, in every part. What counts is what has been opened, so the path without links is asked
# of the open file and not of the name: whoever swaps the name afterwards changes nothing. It
# runs in the container and on SSH hosts, so it keeps to POSIX sh and to what BusyBox and macOS
# have. Avoid two backslashes in a row: fish as the login shell of a host makes one of them.

LC_ALL=C
export LC_ALL
unset CDPATH
set -f

# A name in there is no file, even if it looks like one: /proc/self/environ.
strange() {
  case $1 in /dev/shm/*) ;; /proc/* | /sys/* | /dev/*) exit 94 ;; esac
}

strange "$1"
if [ ! -e "$1" ]; then
  case $(ls -dL "$1" 2>&1 >/dev/null) in *'ermission denied'*) exit 92 ;; esac
  exit 90
fi
[ -f "$1" ] || exit 94
[ -r "$1" ] || exit 92
exec 3<"$1"
open=/proc/$$/fd/3
if [ -e "$open" ]; then
  [ -f "$open" ] || exit 94
  real=$(readlink "$open" && echo .) || exit 95
  set -- "$1" "$2" $(ls -lnL "$open")
  size=$7
else
  # Without /proc: the way is gone once more, link by link, and has to end at the open file.
  way=$1 links=0
  while :; do
    cd -P "${way%/*}/" 2>/dev/null || exit 95
    name=${way##*/}
    [ -L "./$name" ] || break
    links=$((links + 1))
    [ "$links" -le 40 ] || exit 95
    way=$(readlink "./$name" && echo .) || exit 95
    way=${way%?.}
    case $way in /*) ;; *) way=./$way ;; esac
  done
  [ -f "./$name" ] || exit 94
  same=$(stat -f %d:%i "./$name")
  [ "$(stat -f %d:%i <&3)" = "$same" ] || exit 95
  case $same in '' | *[!0-9:]*) exit 95 ;; esac
  real=$(pwd -P)/$name
  real="$real
."
  size=$(stat -f %z <&3)
fi
real=${real%?.}
strange "$real"
case $size in '' | *[!0-9]*) exit 95 ;; esac
printf '//source\000%s\000%s\000' "$size" "$real"
[ "$size" -gt "$2" ] || head -c "$(($2 + 1))" <&3
