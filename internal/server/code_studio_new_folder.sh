# Creates a folder of a workspace with everything in it, or leaves no trace. New projects and
# clones use it, in the container and on SSH hosts, so it keeps to POSIX sh. The caller passes
#
#   $1 what to do: check, create, clone or clean
#   $2 the root of the workspace
#   $3 the new folder, relative to the root and without . or ..
#   $4 the mark of this call
#   create: $5 is git or empty, $6 and the rest are programs to look for; a tar file on stdin
#   clone:  $5 the address, $6 the branch or empty, $7 http or empty
#
# Everything is prepared in .aurago-new inside the new folder and moved up at the end. That
# folder belongs to one call at a time. Its files:
#
#   owner  process, start time of the process and mark. After a killed call the next one adds
#          owner+, then owner++ and so on. The last one counts, and they are removed at the end.
#   made   the folders this call has made, the innermost first
#   new/   the prepared folder
#   moved/ an empty folder for each name that is moved up; one that is still in new/ was not.
#          Its name is done/ as soon as all are up.
#
# Whoever makes the owner file has the new folder. The shell makes a file for one caller only.
# mkdir is no proof: the one that Ubuntu has since 25.10 can tell several callers at once that
# they have made the same folder.
#
# The exit codes from 90 are read by code_studio_new_folder.go, all others come from Git. It puts
# ask_git and $settings, the options of every Git command, in front of this.

LC_ALL=C
export LC_ALL
stage=.aurago-new
nl='
'
claimed='' made='' top='' stopped=''

# Until the claim is made, a stop is only noted: each folder has to be written down first.
end_if_stopped() {
  if [ -n "$stopped" ]; then exit 98; fi
}

make_folder() {
  message=$(trap '' HUP INT TERM; mkdir "$1" 2>&1)
}

# Ends with the exit code for the error text of a tool, or with $2 for any other text.
fail_with() {
  end_if_stopped
  printf '%s\n' "$1" >&2
  case $1$nl in # the reason is at the end of a line, and a name can have any words
    *": No space left on device$nl"* | *"uota exceeded$nl"*) exit 95 ;;
    *": Permission denied$nl"* | *": Operation not permitted$nl"* | *": Read-only file system$nl"*) exit 94 ;;
  esac
  exit "${2:-99}"
}

exists() {
  [ -e "$1" ] || [ -L "$1" ]
}

# A number is used again for later processes, the start time tells them apart. A process that
# has ended but was not collected yet (Z) has none.
start_time() {
  found=$(sed -n 's/.*) \([^Z]\)/\1/p' "/proc/$1/stat" 2>/dev/null | cut -d ' ' -f 20)
  echo "${found:--}"
}

# Is the call with the owner file $1 still at work?
at_work() {
  if [ ! -s "$1" ]; then
    # It fills the file right after it has made it.
    [ -z "$(find "$1" -mmin +1 2>/dev/null)" ]
    return
  fi
  read -r process since mark <"$1"
  kill -0 "$process" 2>/dev/null && [ "$(start_time "$process")" = "$since" ]
}

last_owner() {
  for owner in "$stage/owner"*; do :; done
  [ -e "$owner" ]
}

# Only the stage may be in the folder. A link or a file with its name is something else.
folder_is_empty() {
  for entry in ./* ./.[!.]* ./..?*; do
    if [ "$entry" = "./$stage" ] && [ -d "$entry" ] && [ ! -L "$entry" ]; then continue; fi
    if exists "$entry"; then return 1; fi
  done
}

# Goes into the new folder and makes it, unless $1 is check. A symbolic link on the way is
# refused, because it can lead out of the workspace.
enter() {
  cd -P "$2" 2>/dev/null || exit 90
  top=$PWD rest=$3/
  while [ -n "$rest" ]; do
    part=${rest%%/*} rest=${rest#*/} here=${PWD%/}
    if [ "$1" != check ] && make_folder "./$part"; then
      made=$here/$part$nl$made
    elif [ ! -d "./$part" ]; then
      if exists "./$part"; then exit 91; fi
      if [ "$1" = check ]; then exit 0; fi
      fail_with "$message"
    fi
    cd -P "./$part" 2>/dev/null || exit 94
    [ "$PWD" = "$here/$part" ] || exit 90
  done
  folder_is_empty || exit 91
}

# Takes the stage for the call with the mark $1.
take_stage() {
  owner=$stage/owner before=''
  until message=$(trap '' HUP INT TERM; set -C; { : >"$owner"; } 2>&1); do
    # Without the file nothing can be written here, or the stage was removed this moment.
    [ -e "$owner" ] || fail_with "$message" 92
    if at_work "$owner"; then exit 92; fi
    before=$owner owner=$owner+
  done
  # Another call can have removed the stage of the killed one by now and made its own.
  if [ -n "$before" ] && { [ ! -e "$before" ] || at_work "$before"; }; then
    rm -f "$owner"
    rmdir "$stage" 2>/dev/null
    exit 92
  fi
  claimed=yes
  message=$({ echo "$$ $(start_time $$) $1" >"$owner"; } 2>&1) || fail_with "$message"
}

# moved/ goes first, because its names are compared with what is in new/.
clear_stage() {
  rm -rf "$stage/moved" "$stage/new" "$stage/made" "$stage/done"
}

# As long as there is an owner file, no other call works in the stage.
remove_stage() {
  clear_stage
  rm -f "$stage/owner"*
  rmdir "$stage" 2>/dev/null
}

claim() {
  make_folder "$stage" || [ -d "$stage" ] || fail_with "$message" 92
  take_stage "$1"
  trap 'exit 98' HUP INT TERM
  end_if_stopped
  folder_is_empty || exit 91
  clear_stage
  message=$({ printf '%s' "$made" >"$stage/made" && mkdir "$stage/new"; } 2>&1) || fail_with "$message"
}

# Moves the prepared folder up. It takes a moment only and is not interrupted.
publish() {
  trap '' HUP INT TERM
  message=$(mkdir "$stage/moved" 2>&1) || fail_with "$message"
  for entry in "$stage/new/$1"/* "$stage/new/$1"/.[!.]* "$stage/new/$1"/..?*; do
    exists "$entry" || continue
    name=${entry##*/}
    if exists "./$name"; then exit 91; fi
    message=$(mkdir "$stage/moved/$name" 2>&1) || fail_with "$message"
    message=$(mv -n "$entry" "./$name" 2>&1)
    if exists "$entry"; then
      if exists "./$name"; then exit 91; fi
      fail_with "$message"
    fi
  done
  # From here on nobody takes the finished folder for a half one, whatever else stays.
  mv "$stage/moved" "$stage/done"
  remove_stage
  claimed='' made=''
}

# Removes exactly what this call has made. rmdir only takes folders that are empty. It can be
# killed as well and run again.
undo() {
  status=$?
  trap '' HUP INT TERM
  trap - EXIT
  if [ -n "$claimed" ]; then
    for entry in "$stage/moved"/* "$stage/moved"/.[!.]* "$stage/moved"/..?*; do
      name=${entry##*/}
      if [ -d "$entry" ] && ! exists "$stage/new/$last/$name"; then rm -rf "./$name"; fi
    done
    remove_stage
  fi
  [ -z "$top" ] || cd "$top" || exit "$status"
  printf '%s' "$made" | while IFS= read -r folder; do rmdir "$folder" 2>/dev/null; done
  exit "$status"
}

trap undo EXIT
trap 'stopped=yes' HUP INT TERM

action=$1 root=$2 target=$3 mark_of_call=$4
last=${target##*/}
shift 4

case $action in
  check)
    command -v git >/dev/null 2>&1 || exit 96
    enter check "$root" "$target"
    if last_owner && at_work "$owner"; then exit 92; fi
    ;;

  create)
    if [ "$1" = git ]; then command -v git >/dev/null 2>&1 || exit 96; fi
    enter create "$root" "$target"
    claim "$mark_of_call"
    message=$(mkdir "$stage/new/$last" 2>&1 && tar -x -o -f - -C "$stage/new/$last" 2>&1) || fail_with "$message"
    if [ "$1" = git ]; then
      # The first commit is only prepared, so that Git needs no name and no email address.
      unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
      branch=$(ask_git config --get init.defaultBranch 2>/dev/null) || branch=main
      if ! message=$(cd "$stage/new/$last" && ask_git -c "init.defaultBranch=$branch" init -q . 2>&1 && ask_git add -A 2>&1); then
        printf '%s\n' "$message"
        exit 97
      fi
    fi
    publish "$last"
    shift
    for program in "$@"; do
      command -v "$program" >/dev/null 2>&1 || echo "missing: $program"
    done
    ;;

  clone)
    address=$1 branch=$2 http=$3
    command -v git >/dev/null 2>&1 || exit 96
    enter clone "$root" "$target"
    claim "$mark_of_call"
    # The variable is stronger than protocol.allow and url.<base>.insteadOf in the settings of
    # the user, and it also holds for the address a server redirects to.
    GIT_ALLOW_PROTOCOL=https:ssh${http:+:http}
    # Nobody can answer a question here, and only known hosts are trusted. The settings of a
    # repository around the new folder do not count, as in the terminal.
    ssh=${GIT_SSH_COMMAND:-$(ask_git --git-dir=/dev/null config --get core.sshCommand 2>/dev/null)}
    GIT_SSH_COMMAND="${ssh:-ssh} -oBatchMode=yes -oStrictHostKeyChecking=yes -oConnectTimeout=20"
    GIT_TERMINAL_PROMPT=0 GIT_ASKPASS='' SSH_ASKPASS_REQUIRE=never GCM_INTERACTIVE=never
    export GIT_ALLOW_PROTOCOL GIT_SSH_COMMAND GIT_TERMINAL_PROMPT GIT_ASKPASS SSH_ASKPASS_REQUIRE GCM_INTERACTIVE
    unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
    set -- clone --progress --no-recurse-submodules
    if [ -n "$branch" ]; then set -- "$@" "--branch=$branch"; fi
    # http is allowed for private hosts only, so a redirect must not lead somewhere else.
    if [ -n "$http" ]; then set -- -c http.followRedirects=false "$@"; fi
    # In a shell of its own: a stop has to find this one in the new folder.
    (cd "$stage/new" && exec git $settings -c credential.interactive=false "$@" -- "$address" "$last") || exit
    publish "$last"
    ;;

  clean)
    # Removes what the call with this mark has left, if its process was killed.
    cd -P "$root" 2>/dev/null || exit 0
    here=${PWD%/}
    cd -P "./$target" 2>/dev/null && [ "$PWD" = "$here/$target" ] && last_owner || exit 0
    read -r process since mark <"$owner"
    [ "$mark" = "$mark_of_call" ] || exit 0
    top=$here/ made=$(cat "$stage/made" 2>/dev/null)$nl
    take_stage "$mark_of_call"
    ;;
esac
