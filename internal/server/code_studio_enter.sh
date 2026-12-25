# The way into a folder of the workspace, in front of other scripts: code_studio_file_list.sh,
# code_studio_file_copy.sh and code_studio_folder_pack.sh. They run in the container and on SSH
# hosts, so they keep to POSIX sh and to what BusyBox has. Avoid two backslashes in a row: fish
# as the login shell of a host makes one of them.

LC_ALL=C
export LC_ALL
unset CDPATH GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE

# Goes into the folder $1 of the current one, or fails if nothing has this name. A symbolic
# link is refused, because it can lead out of the workspace. From then on the shell is in the
# folder itself, whatever its name leads to later. The exit codes are read by
# codeStudioEnterError.
step() {
  here=${PWD%/}
  if cd -P "./$1" 2>/dev/null; then
    if [ "$PWD" = "$here/$1" ]; then return; fi
    exit 91
  fi
  if [ -L "./$1" ]; then exit 91; fi
  if [ -d "./$1" ]; then exit 92; fi
  if [ -e "./$1" ]; then exit 91; fi
  return 1
}

# Goes into the folder $2 of the workspace $1, one part after the other.
enter() {
  cd -P "$1" 2>/dev/null || exit 90
  way=$2
  while [ -n "$way" ]; do
    part=${way%%/*}
    case $way in */*) way=${way#*/} ;; *) way= ;; esac
    step "$part" || exit 90
  done
}
