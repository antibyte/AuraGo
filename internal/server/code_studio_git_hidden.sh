# Finds the files whose changes the user has hidden from Git with update-index --assume-unchanged,
# and protects them. Git asks before it replaces one with another version, but the reset at the end
# of git stash push, of a merge that it has refused and of a rebase that is given up goes over them.
# So does what stands in the place of one that is gone. With --skip-worktree as well it leaves them alone. A sparse checkout takes this away from files
# that are there, unless core.sparseCheckout is off. Behind code_studio_git_look.sh; the arguments
# are the Git command of the workspace. Prints the names, each one ends with NUL.

cd "$3" || exit 1
if ! "$@" ls-files -v | grep -q "^h "; then exit 0; fi
index=$("$@" rev-parse --git-path index) && copy=$(mktemp) || exit 1
trap 'rm -f "$copy" "$copy.names" "$copy.list" "$copy.changed"' EXIT
"$@" ls-files -v -z | tr "\000\n" "\n\001" | sed -n "s/^h //p" >"$copy.names"
ask_programs "$3"
# In a copy of the index Git compares them. It keeps the time, which tells how sure Git can be.
cp -p "$index" "$copy" || exit 1
(
  GIT_INDEX_FILE=$copy
  export GIT_INDEX_FILE
  tr "\n\001" "\000\n" <"$copy.names" | "$@" update-index --no-assume-unchanged -z --stdin || exit 1
  look "$@" diff-files --name-only --ignore-submodules --diff-filter=u -z --
) >"$copy.list" || exit 1
tr "\000\n" "\n\001" <"$copy.list" | LC_ALL=C awk "NR == FNR { hidden[\$0] = 1; next } \$0 in hidden" "$copy.names" - | tr "\n\001" "\000\n" >"$copy.changed"
if [ -s "$copy.changed" ]; then
  "$@" -c core.sparseCheckout=false update-index --skip-worktree -z --stdin <"$copy.changed" || exit 1
  cat "$copy.changed"
fi
