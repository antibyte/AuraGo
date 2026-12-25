package codehistory

import (
	"path"
	"regexp"
	"slices"
	"strings"
)

// Whole files, as the agent asks for them. IsSensitivePath and HasPrivateKey judge a name
// or an excerpt and must be careful; with the whole file at hand the answer can be exact.

// keyMaterial is the first line of a key, right after the header or the lines such as
// "Proc-Type: 4,ENCRYPTED" that can follow it, or any line that is nothing else. A long
// name in source code has other words around it.
var keyMaterial = []*regexp.Regexp{
	regexp.MustCompile(`^(?:[^A-Za-z0-9]|\\[nrt]|[A-Za-z][A-Za-z-]*: [^\n\\]*)*?([A-Za-z0-9+/=]{32,})`),
	regexp.MustCompile(`(?m)^[^A-Za-z0-9\n]*([A-Za-z0-9+/=]{32,})[^A-Za-z0-9\n]*$`),
}

const privateKeyReach = 4096 // bytes between a header and the first line of its key

// holdsPrivateKey reports whether content has a private key and not only its header, as the
// source code of a check, a placeholder of a form or a test with a made-up key does.
func holdsPrivateKey(content string) bool {
	for _, header := range privateKeyHeader.FindAllStringIndex(content, -1) {
		body := content[header[1]:min(header[1]+privateKeyReach, len(content))]
		if end := strings.Index(body, "-----"); end >= 0 {
			body = body[:end]
		}
		for _, material := range keyMaterial {
			for _, found := range material.FindAllStringSubmatch(body, -1) {
				if line := found[1]; strings.ContainsAny(line, "0123456789") && strings.ToLower(line) != line && strings.ToUpper(line) != line {
					return true
				}
			}
		}
	}
	return otherPrivateKey.MatchString(content)
}

// composerLogin is an entry of the auth.json that Composer reads next to composer.json.
var composerLogin = regexp.MustCompile(`"(?:http-basic|bearer|custom-headers|github-oauth|gitlab-oauth|gitlab-token|bitbucket-oauth|forgejo-token)"\s*:\s*\{\s*"`)

// HoldsCredentials reports whether a file must not be shown to a model. content is the
// whole file. An empty file holds nothing, whatever its name is.
func HoldsCredentials(vpath string, content []byte) bool {
	text := string(content)
	return strings.TrimSpace(text) != "" &&
		(IsSensitivePath(vpath) || holdsPrivateKey(text) || MayHoldLogin(vpath) && composerLogin.MatchString(text))
}

// MayHoldLogin reports whether only the content of the file tells if it holds a login.
func MayHoldLogin(vpath string) bool {
	return strings.EqualFold(path.Base(strings.ReplaceAll(vpath, `\`, "/")), "auth.json")
}

// PrivateKeyPattern finds the files for which HoldsCredentials needs to see the content, as
// an extended regular expression for grep. Each such file costs a read, so it must not find
// every line with the words "private key".
const PrivateKeyPattern = `-----BEGIN ([A-Z0-9]+ )*PRIVATE KEY( BLOCK)?-----|AGE-SECRET-KEY-(PQ-)?1[0-9A-Z]{32}|Private-Lines: *[0-9]` +
	`|^[[:space:]#;]*([Pp][Rr][Ii][Vv][Aa][Tt][Ee]|[Pp][Rr][Ee][Ss][Hh][Aa][Rr][Ee][Dd])[Kk][Ee][Yy][[:space:]]*=[[:space:]]*[A-Za-z0-9+/]{43}=`

var (
	variableFile = regexp.MustCompile(`(?:^\.env.*|\.env|\.(?:tfvars|properties|ini|cnf|conf)|^\.(?:npmrc|pypirc|s3cfg|boto))$|^\.aws/(?:credentials|config)$`)
	variableLine = regexp.MustCompile(`^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*|(?:@|//)[A-Za-z0-9_.:@/-]+)\s*=\s*(.*)$`)
	sectionLine  = regexp.MustCompile(`^\[[^\[\]=]+\]$`)
	plainName    = regexp.MustCompile(`^(?:[A-Z][A-Z0-9_]*|[a-z][a-z0-9_.-]*)$`)
)

const variableNameMax = 100 // characters

// VariableNames returns the names that a file in KEY=value form sets, without the values.
// It returns nothing at all if one line is something else: that could be the rest of a
// value, and a line of a key ends with "=" as well.
func VariableNames(vpath string, content []byte) []string {
	clean := path.Clean("/" + strings.ToLower(strings.ReplaceAll(vpath, `\`, "/")))
	folder, name := path.Split(clean)
	if !variableFile.MatchString(name) && !variableFile.MatchString(path.Base(folder)+"/"+name) {
		return nil
	}
	var names []string
	quote := "" // of a value that goes on in the next line
	for _, line := range strings.Split(string(content), "\n") {
		line = strings.TrimSpace(strings.TrimPrefix(line, "\ufeff"))
		if quote != "" {
			if closesQuote(line, quote) {
				quote = ""
			}
			continue
		}
		if line == "" || line[0] == '#' || line[0] == ';' || sectionLine.MatchString(line) {
			continue
		}
		set := variableLine.FindStringSubmatch(line)
		if set == nil {
			return nil
		}
		variable, value := set[1], set[2]
		if value != "" && strings.Contains("\"'`", value[:1]) && !closesQuote(value[1:], value[:1]) {
			quote = value[:1]
		}
		// A name without a value could be the end of a broken line.
		if len(variable) <= variableNameMax && (value != "" || plainName.MatchString(variable)) && !slices.Contains(names, variable) {
			names = append(names, variable)
		}
	}
	if quote != "" {
		return nil
	}
	return names
}

func closesQuote(text, quote string) bool {
	return strings.Contains(strings.ReplaceAll(text, `\`+quote, ""), quote)
}

// SensitiveNames returns patterns for a search by name: folders in which everything is
// sensitive, names of files, and paths below folders in which some files are not. They
// cover more than IsSensitivePath, which has to be asked about each file that is found.
// Git's own folder is missing, because every repository has it.
func SensitiveNames() (folders, files, paths []string) {
	for name := range sensitiveDirs {
		switch {
		case projectFiles[name] != nil:
			paths = append(paths, "*/"+name+"/*")
		case name != ".git":
			folders = append(folders, name)
		}
	}
	files = []string{"*.env*", "auth.json*", "hosts.yml*", "config.yml*", "settings.xml*", "gradle.properties*", "keys.txt*", "wg*.conf*"}
	for _, word := range secretWords {
		files = append(files, "*"+word+"*")
	}
	for name := range sensitiveNames {
		files = append(files, name+"*")
	}
	for _, prefix := range sshKeyPrefixes {
		files = append(files, prefix+"*")
	}
	for _, suffix := range sensitiveSuffixes {
		files = append(files, "*"+suffix+"*")
	}
	slices.Sort(folders)
	slices.Sort(files)
	slices.Sort(paths)
	return folders, files, paths
}
