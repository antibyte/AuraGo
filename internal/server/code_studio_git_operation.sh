# What code_studio_git_operation.go has to know about the operation that waits, behind
# code_studio_git_look.sh and codeStudioGitStateScript: records like "key=value" that end with
# NUL, and at last the conflicts as git ls-files prints them.

value() {
  if [ -f "$dir/$2" ]; then printf "%s=%s\000" "$1" "$(cat "$dir/$2")"; fi
}

value original sequencer/head
for name in rebase-merge rebase-apply; do
  value onto "$name/onto"
  value original "$name/orig-head"
  value rebasing "$name/head-name"
done
value step rebase-merge/msgnum
value steps rebase-merge/end
value step rebase-apply/next
value steps rebase-apply/last
if [ -e "$dir/rebase-apply/applying" ]; then printf "mail=1\000"; fi
for name in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD REBASE_HEAD; do value "$name" "$name"; done
value todo sequencer/todo
if [ -f "$dir/MERGE_MSG" ]; then
  printf "message=%s\000" "$("$@" stripspace --strip-comments <"$dir/MERGE_MSG" | head -c 65536)"
fi
if "$@" var GIT_AUTHOR_IDENT >/dev/null 2>&1 && "$@" var GIT_COMMITTER_IDENT >/dev/null 2>&1; then printf "identity=1\000"; fi
if [ -n "$("$@" rev-parse --verify --quiet HEAD 2>/dev/null)" ]; then
  ask_programs "$3"
  look "$@" diff --no-ext-diff --quiet --ignore-submodules 2>/dev/null || printf "changed=1\000"
  "$@" diff --no-ext-diff --cached --quiet --ignore-submodules 2>/dev/null || printf "staged=1\000"
  if [ -n "$off" ]; then printf "off=1\000"; fi
fi
for name in pre-rebase pre-merge-commit pre-commit prepare-commit-msg commit-msg; do
  if [ -x "$("$@" rev-parse --git-path "hooks/$name" 2>/dev/null)" ]; then printf "hook=%s\000" "$name"; fi
done
printf "unmerged=\000"
"$@" ls-files -u -z
exit 0
