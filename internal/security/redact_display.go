package security

import (
	"regexp"
	"strings"
)

// Redaction for a line that is shown to the user although it was not written for it: a
// line of source code, a title, a command. RedactSensitiveInfo needs a name such as
// "token" in front of a value; here the shape of the value or its place in a command is
// enough.

var (
	displayTokenRegex = regexp.MustCompile(`\b(?:sk-[A-Za-z0-9_-]{16,}|[rs]k_(?:live|test)_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|` +
		`glpat-[A-Za-z0-9_-]{16,}|xox[abeoprs]-[A-Za-z0-9-]{10,}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{30,}|hf_[A-Za-z0-9]{20,}|npm_[A-Za-z0-9]{30,}|` +
		`eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)`)

	commandValue = `(?:"[^"]*"?|'[^']*'?|[^\s"';|&]+)`

	// Order matters: headers and pipes hold whole phrases, the others single words.
	commandSecretRegexes = []*regexp.Regexp{
		// Authorization: Basic ..., as one argument of curl or wget
		regexp.MustCompile(`(?i)((?:proxy-)?authorization|cookie|private-token|x-api-key|x-auth-token)(\s*:\s*)([^"'\n]+)`),
		// echo secret | sudo -S, printf %s secret | docker login --password-stdin
		regexp.MustCompile(`(?i)\b(echo|printf)(\s+)([^|]+?)(\s*\|[^|]*(?:\bsudo\b[^|]*\s-S\b|--password-stdin\b|--with-token\b|\bchpasswd\b|\bpasswd\b))`),
		// command <<<"secret"
		regexp.MustCompile(`(<<<)(\s*)(` + commandValue + `)`),
		// --password secret, --api-key=secret
		regexp.MustCompile(`(?i)(\s--?(?:[a-z0-9]+[-_])*(?:password|passwd|passphrase|pass|pwd|token|secret|apikey|(?:api|access|secret|private|master)[-_]key|credentials?|auth|bearer))(\s+|\s*=\s*)(` + commandValue + `)`),
		// PGPASSWORD=secret command
		regexp.MustCompile(`(?i)\b([A-Z0-9_]*(?:PASSWORD|PASSWD|PASSPHRASE|PASS|_PWD|TOKEN|SECRET|APIKEY|API_KEY|ACCESS_KEY|PRIVATE_KEY|MASTER_KEY|CREDENTIALS?))(=)(` + commandValue + `)`),
		// ?apikey=secret, &sig=secret
		regexp.MustCompile(`(?i)([?&][^=&\s"']*(?:token|key|secret|password|auth|sig|signature)[^=&\s"']*)(=)([^&\s"']+)`),
		// sshpass -p secret, mysql -psecret
		regexp.MustCompile(`(\bsshpass\s+-p)(\s*)(` + commandValue + `)`),
		regexp.MustCompile(`(\b(?:mysql(?:dump|admin|import|check|show|pump|slap)?|mariadb(?:-dump|-admin|-import|-check|-show)?)\b[^|;&]*?\s-p)()([^\s|;&]+)`),
	}
	// curl -u name:secret; docker run -u 1000:1000 names no secret.
	commandLoginRegex = regexp.MustCompile(`(\s(?:-u|-U|--(?:proxy-)?user)(?:\s*=?\s*)["']?)([^\s:"']*):([^\s"']+)`)
	// https://secret@host; ssh://git@host names no secret.
	commandUserInfoRegex = regexp.MustCompile(`([A-Za-z][A-Za-z0-9+.-]*://)([^/\s@"']+)@`)
	onlyDigits           = regexp.MustCompile(`^[0-9]+$`)
)

// RedactForDisplay replaces registered secrets and what looks like a credential by its
// name or its shape. Redact before cutting: half a token no longer looks like one.
func RedactForDisplay(text string) string {
	return displayTokenRegex.ReplaceAllString(RedactSensitiveInfo(ScrubSecrets(text)), redactedPlaceholder)
}

// RedactCommandLine is RedactForDisplay for a shell command. It also hides the values in
// the places where programs take a password: options, assignments, headers, URLs and pipes.
// It would rather hide too much, so its result is only for showing.
func RedactCommandLine(command string) string {
	command = ScrubSecrets(command)
	for i, secret := range commandSecretRegexes {
		if i == 1 {
			command = secret.ReplaceAllString(command, "${1}${2}"+redactedPlaceholder+"${4}")
		} else {
			command = secret.ReplaceAllString(command, "${1}${2}"+redactedPlaceholder)
		}
	}
	command = redactProgramSecrets(command)
	command = commandLoginRegex.ReplaceAllStringFunc(command, func(match string) string {
		part := commandLoginRegex.FindStringSubmatch(match)
		if onlyDigits.MatchString(part[2]) && onlyDigits.MatchString(part[3]) {
			return match
		}
		return part[1] + part[2] + ":" + redactedPlaceholder
	})
	command = commandUserInfoRegex.ReplaceAllStringFunc(command, func(match string) string {
		part := commandUserInfoRegex.FindStringSubmatch(match)
		if !strings.Contains(part[2], ":") && len(part[2]) < 16 {
			return match
		}
		return part[1] + redactedPlaceholder + "@"
	})
	return RedactForDisplay(command)
}
