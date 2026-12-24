package security

import (
	"regexp"
	"slices"
	"strings"
)

// Options that mean a password for some programs and something else for most others: -p is
// a password for mongosh and a port for ssh. Each rule names its programs.

const (
	commandSpace = `(?:[ \t]|\\\r?\n)`
	commandWord  = `(?:"[^"]*"|'[^']*'|\\[^\r\n]|[^\s|;&"'\\])`
	// The words between a program and the option. They end with the command.
	commandWords = `(?:` + commandSpace + `+` + commandWord + `+)*?`
	// A program is the start of a word or the end of a path.
	commandStart = "(?:^|[\\s;|&(/\\\\=\"'`])"
	// An option in place of the value means that the program asks for it.
	commandOptionValue = `(?:"[^"]*"?|'[^']*'?|[^\s"';|&-][^\s"';|&]*)`

	redisPrograms = `(?:redis|valkey|keydb)-cli`
	loginPrograms = `(?:docker|podman|nerdctl|buildah|skopeo|helm|oras|crane|regctl|oc|az|cf)`
	mongoPrograms = `mongo(?:sh|dump|restore|export|import|stat|top|files)?`
	ldapPrograms  = `ldap(?:search|add|modify|delete|whoami|compare|modrdn|exop|passwd)`
	smbPrograms   = `(?:smbclient|smbget|smbcacls|smbcquotas|smbtree|rpcclient|net|wbinfo|winexe)`
)

// commandProgramRegexes have the text to keep as the first group and the secret as the
// second.
var commandProgramRegexes = func() (rules []*regexp.Regexp) {
	rule := func(programs, option, value string) {
		rules = append(rules, regexp.MustCompile(`(`+commandStart+programs+`(?:\.exe)?`+commandWords+commandSpace+`+`+option+`)(`+value+`)`))
	}
	const (
		apart    = commandSpace + `+`                          // -a secret
		either   = `(?:` + commandSpace + `*=?|` + apart + `)` // -psecret, -p=secret, -p secret
		together = ``                                          // -psecret
	)
	rule(redisPrograms, `-a`+apart, commandOptionValue)
	rule(redisPrograms, `(?i:auth)`+apart, commandOptionValue+`(?:`+apart+commandOptionValue+`)?`) // with or without a name
	rule(loginPrograms+commandWords+commandSpace+`+login`, `-p`+either, commandOptionValue)
	rule(mongoPrograms, `-p`+either, commandOptionValue)
	rule(ldapPrograms, `-w`+either, commandOptionValue)
	rule(`ldappasswd`, `-a`+either, commandOptionValue)
	rule(`ldappasswd`, `-s`+either, commandOptionValue)
	// name%secret, quoted or not
	rule(smbPrograms, `(?:-U|-a|--user(?:name)?)`+either+`"[^"%]*%`, `[^"]*`)
	rule(smbPrograms, `(?:-U|-a|--user(?:name)?)`+either+`'[^'%]*%`, `[^']*`)
	rule(smbPrograms, `(?:-U|-a|--user(?:name)?)`+either+`[^\s"'%]*%`, commandOptionValue)
	rule(`(?:7z[arz]?|(?:un)?rar)`, `-(?:hp|p)`+together, commandOptionValue)
	rule(`(?:zip|unzip|zipcloak|sqlcmd|bcp)`, `-P`+either, commandOptionValue)
	rule(`(?:plink|pscp|psftp)`, `-pw`+apart, commandOptionValue)
	rule(`ssh-keygen`, `-N`+either, commandOptionValue)
	rule(`ssh-keygen`, `-P`+either, commandOptionValue)
	rule(`openssl`, `-pass(?:in|out)`+apart+`["']?pass:`, `[^\s"';|&]+`)
	rule(`openssl`+commandWords+commandSpace+`+enc`, `-k`+apart, commandOptionValue)
	return rules
}()

var (
	// -p 8080:80 and -p 127.0.0.1:27017:27017 of docker run
	portMapping     = regexp.MustCompile(`^(?:[0-9.]+:)?[0-9]{1,5}(?:-[0-9]{1,5})?:[0-9]{1,5}(?:-[0-9]{1,5})?(?:/[a-z]+)?$`)
	htpasswdCommand = regexp.MustCompile(commandStart + `htpasswd(?:` + commandSpace + `+(?:"[^"]*"|'[^']*'|[^\s|;&<>"'])+)+`)
	htpasswdWord    = regexp.MustCompile(`(?:"[^"]*"|'[^']*'|[^\s"'])+`)
)

// redactProgramSecrets hides the passwords that one program takes in a place of its own.
func redactProgramSecrets(command string) string {
	for _, rule := range commandProgramRegexes {
		command = rule.ReplaceAllStringFunc(command, func(match string) string {
			part := rule.FindStringSubmatch(match)
			if part[2] == `""` || part[2] == `''` || part[2] == redactedPlaceholder || portMapping.MatchString(part[2]) {
				return match
			}
			return part[1] + redactedPlaceholder
		})
	}
	return htpasswdCommand.ReplaceAllStringFunc(command, redactHtpasswd)
}

// redactHtpasswd hides the password of htpasswd -b, which has no option in front of it: it
// follows the file and the user, or with -n only the user.
func redactHtpasswd(command string) string {
	words := htpasswdWord.FindAllStringIndex(command, -1)[1:]
	batch, before, operands := false, 2, [][]int{}
	for i := 0; i < len(words); i++ {
		word := command[words[i][0]:words[i][1]]
		if word == `\` {
			continue // the line goes on
		}
		if len(word) < 2 || word[0] != '-' {
			operands = append(operands, words[i])
			continue
		}
		batch = batch || strings.Contains(word, "b")
		if strings.Contains(word, "n") {
			before = 1
		}
		if slices.Contains([]byte("Cr"), word[len(word)-1]) { // the cost follows
			i++
		}
	}
	if !batch || len(operands) <= before {
		return command
	}
	secret := operands[before]
	return command[:secret[0]] + redactedPlaceholder + command[secret[1]:]
}
