package remote

import (
	"bytes"
	"errors"
	"regexp"
	"slices"
	"strings"

	"golang.org/x/crypto/ssh"
)

// CodeSSHKeyUnusable is the stable machine code that goes with ErrSSHKeyUnusable.
const CodeSSHKeyUnusable = "ssh_key_unusable"

// ErrSSHKeyUnusable marks a stored secret that is private key material but
// cannot sign. The message never contains any part of the key.
var ErrSSHKeyUnusable = errors.New("the stored SSH private key could not be used (passphrase-protected or unsupported key format)")

// ErrSSHQuestion ends a login without a user when the server asks for more than
// the stored password.
var ErrSSHQuestion = errors.New("the server asks for input that cannot be answered automatically")

// errSSHLoginRejected ends a login early; IsSSHAuthFailure recognises it.
var errSSHLoginRejected = errors.New("ssh: unable to authenticate, the sign-in was rejected")

const (
	sshMethodPublicKey   = "publickey"
	sshMethodPassword    = "password"
	sshMethodInteractive = "keyboard-interactive"

	// Limits of one connection for a login with a user.
	sshMaxPasswordQuestions = 3
	sshMaxQuestionRounds    = 10
)

// Reasons of an SSHQuestion.
const (
	SSHReasonMissing  = "missing"   // nothing is stored, first question
	SSHReasonRejected = "rejected"  // the last attempt was refused
	SSHReasonNextStep = "next_step" // an earlier step was accepted
)

// SSHPrompt is one field the user has to fill in. Text comes from the server.
type SSHPrompt struct {
	Text string
	Echo bool
}

// SSHQuestion is what a login asks the user. All texts come from the remote
// server and are untrusted.
type SSHQuestion struct {
	Password          bool // the password of the account, not some other input
	Reason            string
	Name, Instruction string
	Prompts           []SSHPrompt
}

// SSHAsk asks the user and returns one answer per prompt. An error ends the
// login: no further method or question follows it.
type SSHAsk func(SSHQuestion) ([]string, error)

// privateKeyMarkers identify private key files that ssh.ParsePrivateKey may
// refuse: PEM and OpenSSH, PuTTY, and the SSH2 (RFC 4716 style) export format.
var privateKeyMarkers = [][]byte{
	[]byte("-----BEGIN"),
	[]byte("PuTTY-User-Key-File-"),
	[]byte("---- BEGIN SSH2"),
}

// IsSSHPrivateKeyMaterial reports whether secret looks like a private key file.
func IsSSHPrivateKeyMaterial(secret []byte) bool {
	for _, marker := range privateKeyMarkers {
		if bytes.Contains(secret, marker) {
			return true
		}
	}
	return false
}

// IsSSHAuthFailure reports whether a dial failed because the login was refused.
func IsSSHAuthFailure(err error) bool {
	if err == nil {
		return false
	}
	text := strings.ToLower(err.Error())
	return strings.Contains(text, "unable to authenticate") ||
		// keyboard-interactive is offered, but the server has no device behind it
		strings.Contains(text, "unexpected message type 51 (expected 60)") ||
		strings.Contains(text, "too many authentication failures")
}

var (
	// sshPromptAddress is the "user@host" part of a prompt; its words say nothing.
	sshPromptAddress = regexp.MustCompile(`\S+@\S+`)
	// sshPasswordWord names a password in the languages of the web interface.
	sshPasswordWord = regexp.MustCompile(`(?i)passwor[dt]|passwd|kennwort|passord|lösenord|wachtwoord|adgangskode|mot de passe|contraseña|senha|palavra-passe|hasł|heslo|пароль|κωδικ\S* πρόσβασης|पासवर्ड|パスワード|密码|密碼`)
	// sshOtherInput marks one-time passwords, codes and password changes.
	sshOtherInput = regexp.MustCompile(`(?i)one[- ]?time|\botp\b|\boath\b|\bpin\b|token|\bcode\b|passcode|verification|\b2fa\b|\bnew\b|retype|\bcurrent\b|einmal|\bneue|aktuell|engangs|eenmalig|jednor[aá]z|usage unique|un solo uso|uso [uú]nico|monouso|\bnouveau|\bnueva|\bnuova|ワンタイム|一次性|动态`)
)

// isSSHPasswordQuestion reports whether a keyboard-interactive round asks for
// the password of the account and nothing else. The stored password answers
// only such a question; a text that is not recognised goes to the user.
func isSSHPasswordQuestion(questions []string, echos []bool) bool {
	if len(questions) != 1 || len(echos) != 1 || echos[0] {
		return false
	}
	text := sshPromptAddress.ReplaceAllString(questions[0], "")
	return sshPasswordWord.MatchString(text) && !sshOtherInput.MatchString(text)
}

// SetSSHAuth is the single rule for signing in: a readable private key signs,
// unreadable key material fails with ErrSSHKeyUnusable, and only everything
// else is sent to the host as a password, at most once per connection.
//
// Without ask, the password answers the password method or a plain
// keyboard-interactive password question. With ask, the user is asked when
// nothing is stored, when the stored secret is refused and when the server
// wants something else.
//
// The methods keep the state of one login: use config for one connection only.
func SetSSHAuth(config *ssh.ClientConfig, secret []byte, ask SSHAsk) error {
	login := &sshLogin{ask: ask}
	if signer, err := ssh.ParsePrivateKey(secret); err == nil {
		login.signer = signer
	} else if IsSSHPrivateKeyMaterial(secret) {
		return ErrSSHKeyUnusable
	} else {
		login.password = string(secret)
	}

	if ask != nil {
		config.Auth = nil
		config.AuthCallback = login.next
		return nil
	}
	switch {
	case login.signer != nil:
		config.Auth = []ssh.AuthMethod{ssh.PublicKeys(login.signer)}
		config.AuthCallback = func(state *ssh.ClientAuthContext) (ssh.AuthMethod, error) {
			// The key was accepted and the server wants more: the key is not at fault.
			if len(state.PartialSuccessMethods) > 0 {
				return nil, ErrSSHQuestion
			}
			return nil, nil
		}
	case login.password == "":
		config.Auth = []ssh.AuthMethod{ssh.Password("")}
	default:
		config.Auth = []ssh.AuthMethod{login.passwordMethod(), ssh.KeyboardInteractive(login.challenge)}
		config.AuthCallback = func(state *ssh.ClientAuthContext) (ssh.AuthMethod, error) {
			if login.abort != nil {
				return nil, login.abort
			}
			// A refused password must not be sent a second time by the other method.
			if login.sentBy != "" && slices.Contains(state.TriedMethods, login.sentBy) {
				return nil, errSSHLoginRejected
			}
			return nil, nil
		}
	}
	return nil
}

// sshLogin is the state of one connection's login.
type sshLogin struct {
	signer   ssh.Signer
	password string // the stored password, "" if none
	ask      SSHAsk

	sentBy string // method that sent the stored password
	abort  error  // ends the login; set by a method, returned by the callback

	keyOffered    bool
	noInteractive bool // keyboard-interactive failed without asking anything
	offered       string
	answered      int  // questions answered in this attempt
	lastPassword  bool // the last of them was the password
	refused       int  // failed methods seen so far
	accepted      int  // partial successes seen so far
	reason        string

	passwordQuestions, rounds int
}

// next chooses the method of the next attempt when a user can be asked.
func (l *sshLogin) next(state *ssh.ClientAuthContext) (ssh.AuthMethod, error) {
	if l.abort != nil {
		return nil, l.abort
	}
	refused := 0
	for _, method := range state.TriedMethods {
		if method != "none" {
			refused++
		}
	}
	failed := refused > l.refused
	switch {
	case failed && l.offered == sshMethodInteractive && l.answered == 0:
		l.noInteractive = true
	case failed:
		l.reason = SSHReasonRejected
	case len(state.PartialSuccessMethods) > l.accepted:
		l.reason = SSHReasonNextStep
	}
	l.refused, l.accepted = refused, len(state.PartialSuccessMethods)
	l.offered, l.answered = "", 0

	allowed := func(method string) bool { return slices.Contains(state.AllowedMethods, method) }
	if l.signer != nil && !l.keyOffered && allowed(sshMethodPublicKey) {
		l.keyOffered, l.offered = true, sshMethodPublicKey
		return ssh.PublicKeys(l.signer), nil
	}
	stored := l.password != "" && l.sentBy == ""
	if stored && allowed(sshMethodPassword) {
		l.offered = sshMethodPassword
		return l.passwordMethod(), nil
	}
	if !stored && failed && l.passwordQuestions >= sshMaxPasswordQuestions {
		return nil, errSSHLoginRejected
	}
	if allowed(sshMethodInteractive) && !l.noInteractive {
		l.offered = sshMethodInteractive
		return ssh.KeyboardInteractive(l.challenge), nil
	}
	if allowed(sshMethodPassword) {
		l.offered = sshMethodPassword
		return l.passwordMethod(), nil
	}
	return nil, errSSHLoginRejected
}

// fail remembers why the login has to end.
func (l *sshLogin) fail(err error) error {
	l.abort = err
	return err
}

func (l *sshLogin) passwordMethod() ssh.AuthMethod {
	return ssh.PasswordCallback(func() (string, error) {
		if l.password != "" && l.sentBy == "" {
			l.sentBy = sshMethodPassword
			return l.password, nil
		}
		if l.ask == nil {
			return "", l.fail(ErrSSHQuestion)
		}
		l.rounds++
		answers, err := l.question(SSHQuestion{Password: true, Reason: l.reason, Prompts: []SSHPrompt{{}}})
		if err != nil {
			return "", err
		}
		return answers[0], nil
	})
}

// challenge answers one keyboard-interactive round.
func (l *sshLogin) challenge(name, instruction string, questions []string, echos []bool) ([]string, error) {
	l.rounds++
	if l.rounds > sshMaxQuestionRounds {
		return nil, l.fail(errSSHLoginRejected)
	}
	if len(questions) == 0 {
		return nil, nil
	}
	password := isSSHPasswordQuestion(questions, echos)
	if password && l.password != "" && l.sentBy == "" {
		l.sentBy = sshMethodInteractive
		l.answered, l.lastPassword = l.answered+1, true
		return []string{l.password}, nil
	}
	if l.ask == nil {
		return nil, l.fail(ErrSSHQuestion)
	}
	question := SSHQuestion{Password: password, Reason: l.reason, Name: name, Instruction: instruction}
	if l.answered > 0 { // a further round of the same conversation
		question.Reason = SSHReasonNextStep
		if password && l.lastPassword {
			question.Reason = SSHReasonRejected
		}
	}
	for i, text := range questions {
		question.Prompts = append(question.Prompts, SSHPrompt{Text: text, Echo: i < len(echos) && echos[i]})
	}
	return l.question(question)
}

// question asks the user within the limits of one connection.
func (l *sshLogin) question(question SSHQuestion) ([]string, error) {
	if l.rounds > sshMaxQuestionRounds || (question.Password && l.passwordQuestions >= sshMaxPasswordQuestions) {
		return nil, l.fail(errSSHLoginRejected)
	}
	if question.Reason == "" && l.signer == nil && l.password == "" {
		question.Reason = SSHReasonMissing
	}
	answers, err := l.ask(question)
	if err != nil {
		return nil, l.fail(err)
	}
	if len(answers) != len(question.Prompts) {
		return nil, l.fail(errSSHLoginRejected)
	}
	if question.Password {
		l.passwordQuestions++
	}
	l.answered, l.lastPassword = l.answered+1, question.Password
	return answers, nil
}
