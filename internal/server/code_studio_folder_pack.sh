# Writes a folder of the workspace to the output, behind code_studio_enter.sh:
#
#   ROOT FOLDER git|""
#
# The record "//tar", an archive of tar and records again: its exit code, the pipes, sockets
# and devices, and at last every name in the folder. All records end with NUL.
# code_studio_folder_pack.go makes a ZIP of the archive on the way, and notes which of the
# names it has not seen. Without "git" everything called .git is left out.

mark() {
  printf '//%s\000' "$1"
}

command -v tar >/dev/null 2>&1 && command -v find >/dev/null 2>&1 || exit 93
enter "$1" "$2"
[ -r . ] || exit 92
unset TAR_OPTIONS
set -f
out='-name .aurago-*' without=--exclude=.aurago-* plain=''
if [ "$3" != git ]; then out="$out -o -name .git" without="$without --exclude=.git"; fi
help=$(tar --help 2>&1)
# A second name of a file is a file in a ZIP. Other tars write only which one it was.
case $help in *--hard-dereference*) plain='--hard-dereference --quoting-style=literal' ;; esac
# Small builds of busybox cannot leave anything out; code_studio_folder_zip.go does it in any case.
case $help in *--exclude*) ;; *) without='' ;; esac

mark tar
tar -cf - $plain $without .
mark "code $?"
mark special
find . \( $out \) -prune -o ! -type f ! -type d ! -type l -print0
mark names
find . \( $out \) -prune -o -print0
mark end
exit 0
