# Git commands that compare files with the repository, for whoever only looks. Git converts a file
# before it compares it, with programs that the settings name: filters, and extensions of git-lfs.
# Whoever made the project can have written these settings, so only such programs run that the user
# has in his own settings, that git-lfs and git-crypt write into every repository, or that he has
# allowed for this one (code_studio_git_programs.go). All others are switched off for this command.
# Then a file can look changed that is not. Nobody is asked about the rest: hooks, of which git diff
# has one and which can be a setting since Git 2.54, and the conversions of git blame.
#
# The agent can write every file of the project outside of .git. If the repository has settings in
# such a file, a new program can come into it between the look at the settings and the command. So
# "include.path" needs the consent as well, and nothing runs without it. The same goes for
# "config.path": that is the file with the settings of the repository itself, see own_tree.
#
#   ask_programs ROOT  finds the programs of the repository at ROOT, before the first look
#   look git...        runs a command
#   look_last git...   the same, and Git takes the place of this shell
#
# $programs has those that need the consent of the user, sorted, one in each line: the submodule with
# a slash at the end or nothing, \002, the setting, \001 and the command, whose line breaks are \001
# as well. AURAGO_PROGRAMS has what he has allowed. The settings are read anew each time.
#
# Some SSH hosts take only short commands, and a single quote needs 17 bytes behind two shells.

keys="^(filter|lfs[.]extension)[.].*[.](clean|smudge|process)\$|^hook[.].*[.]command\$|^diff[.].*[.]textconv\$|^include(if[.].*)?[.]path\$"
allowed=$AURAGO_PROGRAMS programs="" off="" hooks="" blocked="" submodules=dirty textconv=1 place=""
odd=$(printf "\001\002")
unset AURAGO_PROGRAMS
LC_ALL=C
export LC_ALL

as_lines() {
  tr "\000\n\001" "\n\001\002"
}

# Every setting is two lines, the first one says whose it is. Prints "+" and a program that needs
# the consent, "-" and a filter to switch off, "~" and a hook to switch off, "!textconv" if there is
# such a program, "-=" for what cannot be switched off: a name with "=" or \001, an included file.
sort_out() {
  place=$place awk '
    function filter(key) { sub(/[.][^.]*$/, "", key); return key }
    function known(key, text,  name, verb, at) {
      if (key == "filter.lfs.clean") return text ~ /^git-lfs clean (-- )?%f$/
      if (key == "filter.lfs.smudge") return text ~ /^git-lfs smudge (--skip )?(-- )?%f$/
      if (key == "filter.lfs.process") return text ~ /^git-lfs filter-process( --skip)?$/
      if (key !~ /^(filter[.]git-crypt(-[A-Za-z0-9_-]+)?[.](clean|smudge)|diff[.]git-crypt(-[A-Za-z0-9_-]+)?[.]textconv)$/) return 0
      name = substr(key, index(key, ".") + 10)
      at = index(name, ".")
      verb = substr(name, at + 1)
      if (verb == "textconv") verb = "diff"
      name = substr(name, 2, at - 2)
      sub(/^"git-crypt"/, "git-crypt", text)
      return text == "git-crypt " verb (name == "" ? "" : " --key-name=" name)
    }
    NR % 2 { users = /^(system|global|command)$/; next }
    !(at = index($0, "\001")) { next }
    {
      key = substr($0, 1, at - 1)
      if (users) trusted[$0]
      else if (key ~ /^include/) files[$0]
      if (key ~ /^include/) next
      command[key] = substr($0, at + 1)
      own[key] = users
    }
    END {
      if (!NR) exit 1
      where = "+" ENVIRON["place"] "\002"
      # A relative path is another file than the one that the user includes.
      for (line in files) if (!(line in trusted && line ~ /\001[\/~]/)) print where line "\n-="
      for (key in command) {
        line = key "\001" command[key]
        if (own[key] || command[key] == "" || line in trusted || known(key, command[key])) continue
        if (key ~ /^diff/) { print "!textconv"; continue }
        if (index(key, "\002")) print "-="
        if (key ~ /^hook/ && !index(key, "=")) { print "~" filter(key); continue }
        print where line
        if (key ~ /^lfs/) extended = 1
        else print "-" filter(key)
      }
      if (extended) for (key in command) if (command[key] ~ /git.lfs/) print "-" filter(key)
    }'
}

# Most repositories have no such setting. Then this is all that a look costs.
settings_of() {
  said=$(git_by=exec; "$@" config --show-scope --get-regexp "$keys" 2>/dev/null)
}

# The first argument is the exit code of settings_of for the same repository.
programs_of() {
  code=$1
  shift
  case $code in
    0)
      if printf "%s\n" "$said" | grep -Eqv "^(system|global|command)[[:space:]]"; then
        "$@" config -z --show-scope --get-regexp "$keys" | as_lines | sort_out
      fi
      ;;
    1) ;;
    129) # Git before 2.26 does not say whose a setting is
      if "$@" config --get-regexp "$keys" >/dev/null; then
        {
          for one in system global; do
            "$@" config "--$one" --includes -z --get-regexp "$keys" 2>/dev/null | as_lines | awk '{ print "global"; print }'
          done
          "$@" config -z --get-regexp "$keys" | as_lines | awk '{ print "local"; print }'
        } | sort_out
      fi
      ;;
    *) return 1 ;;
  esac
}

loosely() {
  if [ -n "$1" ]; then printf "+%s\002config.path\001%s\n-=\n" "$place" "$1"; fi
}

# Git goes into the submodules, which have settings of their own. "!" is one that nobody can look
# into: its name has a line break or \001, its settings cannot be read, or its files are elsewhere.
programs_below() {
  ask_git ls-files -s -z | as_lines | sed -n "s/^160000 [0-9a-f]* [0-9][[:space:]]//p" | while IFS= read -r one; do
    case $one in
      *["$odd"]*)
        echo "!"
        continue
        ;;
    esac
    if [ -e "./$one/.git" ]; then
      (
        cd "./$one" && GIT_DIR=.git && export GIT_DIR && own_tree . || exit 1
        place=$place$one/
        loosely "$loose"
        settings_of ask_git
        programs_of $? ask_git && programs_below
      ) || echo "!"
    fi
  done
}

ask_programs() {
  settings_of ask_git -C "$1"
  code=$? list=""
  if [ $code != 1 ] && ! list=$(programs_of $code ask_git -C "$1"); then
    ask_git -C "$1" config --get-regexp "$keys" >/dev/null
    exit 128
  fi
  list=$(loosely "$AURAGO_LOOSE")$nl$list
  # Without the file that lists the submodules nobody expects one, and Git only compares its commit.
  if [ -e "$1/.git" ] && [ -f "$1/.gitmodules" ]; then
    below=$(cd "$1" && programs_below)
    case $nl$below$nl in *"$nl!$nl"*) ;; *) submodules="" ;; esac
    list=$list$nl$below
  fi
  if [ "$list" = "$nl" ]; then return; fi
  list=$(printf "%s\n" "$list" | sort -u)
  case $list in *!textconv*) textconv="" ;; esac
  programs=$(printf "%s\n" "$list" | sed -n "s/^+//p")
  hooks=$(printf "%s\n" "$list" | sed -n "s/^~//p")
  if [ "$programs" = "$allowed" ]; then return; fi
  off=$(printf "%s\n" "$list" | sed -n "s/^-//p")
  # Git takes the first "=" for the end of the name, and would switch off something else.
  case $off in *=*) blocked=1 ;; esac
}

look() (
  look_last "$@"
)

look_last() {
  if [ -n "$blocked" ]; then
    echo "aurago-programs: blocked"
    exit 95
  fi
  for one do
    shift
    set -- "$@" "$one"
    case $submodules:$textconv:$one in
      dirty:*:status | dirty:*:diff) set -- "$@" --ignore-submodules=dirty ;;
      *::blame) set -- "$@" --no-textconv ;;
    esac
    case $one in status | diff | blame) submodules="" textconv=1 ;; esac
  done
  shift
  set -f
  IFS=$nl
  for one in $off; do
    set -- -c "$one.clean=" -c "$one.smudge=" -c "$one.process=" -c "$one.required=false" "$@"
  done
  for one in $hooks; do set -- -c "$one.enabled=false" "$@"; done
  git_by=exec
  ask_git -c core.hooksPath=/dev/null -c hook.post-index-change.enabled=false "$@"
}
