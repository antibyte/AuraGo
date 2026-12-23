package security

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// This file finds credentials that are stated in a German or English sentence
// ("Mein Passwort für die Fritzbox ist ..."). It guards what gets persisted and
// is deliberately not part of RedactSensitiveInfo, which runs over all tool
// output where "password is required" must stay readable.
//
// Known limit: a plain word after "ist"/"is" is not taken as a value, because
// "das Passwort ist geheim" and "the password is wrong" look exactly like it.

type spokenKind uint8

const (
	spokenPassword spokenKind = iota // any credential-looking token, long digit runs, a plain word after a strong connector
	spokenCode                       // access codes: digits or a credential-looking token
	spokenPIN                        // digits only, so hardware pins ("pin is D4") stay readable
	spokenToken                      // tokens and keys: long and with a digit
)

const (
	spokenMaxGapWords = 8
	// Only this much of a token is classified, which keeps the run time linear;
	// an accepted value is still redacted up to its real end.
	spokenMaxValueBytes = 256
)

// The keywords are located by their stems first: one case-insensitive
// alternation over a large text costs seconds.
var (
	spokenStems = []string{"passwor", "kennwort", "passwd", "pwd", "passphrase", "passcode", "zugangscode",
		"sicherheitscode", "entsperrcode", "freischaltcode", "türcode", "alarmcode", "geheimcode",
		"geheimzahl", "pin", "puk", "api", "netzwerk", "wlan", "token", "secret"}
	spokenKeywordRegex = regexp.MustCompile(`(?i)^(?:passwort|kennwort|password|passwd|pwd|passphrase|passcode|` +
		`zugangscode|sicherheitscode|entsperrcode|freischaltcode|türcode|alarmcode|geheimcode|geheimzahl|` +
		`pin(?:[- ]?(?:code|nummer|number))?|puk|api[-_ ]?(?:key|schlüssel|token|secret)|(?:netzwerk|wlan)-?schlüssel|` +
		`token|secret(?:[-_ ]?key)?)`)
)

// Compounds in which PIN or PUK is written without a hyphen; anything else
// ending in "pin" ("Spin", "Kingpin") is not a keyword.
var spokenPINPrefixes = map[string]bool{
	"sim": true, "handy": true, "karten": true, "bank": true, "alarm": true, "tür": true,
	"safe": true, "tresor": true, "geräte": true, "entsperr": true, "super": true, "master": true,
}

func spokenWordSet(words string) map[string]bool {
	set := make(map[string]bool)
	for _, word := range strings.Fields(words) {
		set[word] = true
	}
	return set
}

var (
	// Words that may open the phrase between keyword and connector.
	spokenGapStarters = spokenWordSet(`für fürs fuer vom von zum zur zu bei beim im in am an auf
		der des meines meiner deines deiner unseres unserer eures eurer seines seiner ihres ihrer
		for of on at to from`)
	// Words that may stand between keyword and connector without opening a phrase.
	spokenLeadFillers = spokenWordSet(`jetzt nun now neu new wurde wird habe ich has have been just
		changed updated set reset geändert gesetzt`)
	// Words that may stand between connector and value.
	spokenValueFillers = spokenWordSet(`jetzt nun now weiterhin still currently aktuell derzeit noch immer
		also auch einfach just übrigens neu neuerdings wie folgt as follows set gesetzt geändert changed`)
	spokenClauseWords = spokenWordSet(`für fürs fuer vom von zum zur bei beim im in am an auf mit
		for of on at to from with und and aber but oder or geändert gesetzt`)
	spokenStopWords = spokenWordSet(`erforderlich required falsch wrong incorrect abgelaufen expired geheim secret
		unbekannt unknown leer empty blank optional gespeichert stored saved geändert changed updated
		notwendig needed nötig gesetzt set unset ungültig invalid korrekt correct richtig right nicht not
		siehe see folgt follows here hier below unten above oben hidden versteckt sicher secure safe
		strong stark weak schwach new neu old alt the your dein deine ihr ihre ein eine kein keine
		none null nil true false yes nein string text boolean integer number value wert
		password passwort kennwort passphrase passcode token pin puk apikey vault tresor
		encrypted verschlüsselt hashed gehasht masked maskiert redacted configured konfiguriert
		missing fehlt fehlend enabled disabled aktiviert deaktiviert default standard
		steht stehen liegt hinterlegt notiert vergessen forgotten pflichtfeld pflicht unverändert unchanged
		gleich gleiche selbe same keins keiner keines nirgends überall frei free zufällig random egal
		changeme placeholder platzhalter example beispiel dummy sample vorhanden available verfügbar
		bitte please muss must kann can wird will sein bleibt remains`)

	// Product names look like mixed-case passwords ("Passwort auf GitHub ändern").
	spokenProductNames = spokenWordSet(`github gitlab bitbucket youtube paypal linkedin whatsapp facebook tiktok
		wordpress woocommerce icloud iphone ipad ipados macos macbook imac airpods ios chatgpt openai deepseek openrouter
		onedrive sharepoint powershell keepass keepassxc lastpass onepassword bitwarden vaultwarden nextcloud owncloud
		mysql mariadb postgresql mongodb sqlite graphql nosql redis truenas opnsense pfsense openwrt openvpn wireguard
		wlan wifi fritzbox fritznas fritzos ebay mediamarkt mcdonald mcdonalds duckduckgo stackoverflow javascript typescript
		homeassistant smartthings playstation ubuntu devops aurago agodesk elevenlabs`)
	// Words that may follow a plain word that is a password ("lautet sesam für
	// den Router"); anything else makes it part of a sentence ("steht im Tresor").
	spokenPlainFollowers = spokenWordSet(`für fuer for und and aber but oder or geändert gesetzt`)
	// Words that make a quoted phrase an instruction instead of a passphrase.
	spokenPhraseWords = spokenWordSet(`must muss müssen should soll kann can be sein is ist are sind not nicht no kein keine
		required erforderlich the a an der die das your dein deine ihr my mein please bitte enter eingeben type
		at least mindestens zeichen characters digits ziffern set gesetzt for für in im to zu of von with mit and und or oder
		invalid ungültig wrong falsch password passwort token user name reset change ändern show anzeigen`)
	// "hunter2" may also be a name such as "field1" when the sentence goes on.
	spokenNumberedNameRegex = regexp.MustCompile(`^[a-z_]+\d{1,2}$`)
	// Router keys are printed in groups of four digits.
	spokenDigitGroupsRegex = regexp.MustCompile(`^\d{4}(?:[ -]\d{4}){2,15}`)

	spokenPlaceholderRegex = regexp.MustCompile(`(?i)^(?:\[redacted\].*|\$\(.*|\[[^\]]*\]?|<[^>]*>?|\{.*|\$\{.*|%[a-z0-9_.]*%?|` +
		`(?:your|dein|deine|my|mein)[-_].*|.*(?:xxxx|\*\*\*|•••|\.\.\.|…).*|.*[_-]<.*|.*\]\(.*|--.*|[x*•·._-]+)$`)
	spokenVariableRegex = regexp.MustCompile(`^(?:\$[A-Za-z_]+|[A-Z]+(?:_[A-Z0-9]+)+)$`)
	spokenFormatRegex   = regexp.MustCompile(`(?i)^(?:\d{1,3}(?:[–-]\d{1,3})?-\p{L}+(?:-\p{L}+)*|` +
		`\d+(?:stellig\p{L}*|digits?|zeichen|chars?|characters?|bits?|bytes?|ms|sec|min|kb|mb|gb)|` +
		`(?:sha-?\d+|md5|base-?64|oauth2?(?:\.0)?|bcrypt|argon2(?:id|i|d)?|pbkdf2|scrypt|aes-?\d*|utf-?(?:8|16)|` +
		`rsa-?\d*|ed25519|x\.?509|[hres]s256|ipv[46]|wpa[23]?|web3|2fa|s3|` +
		`windows-?(?:xp|\d+)|office-?365|(?:microsoft|m)-?365|ios-?\d+|gpt-?\d.*|ps[345]|keepass(?:xc|\d)|1password)(?:[-/+][\p{L}\p{N}.]+)*)$`)
	spokenPathRegex = regexp.MustCompile(`^(?:\.{0,2}/|~/|[A-Za-z]:[\\/]|\\\\)|://|^[\w.-]+(?:/[\w.-]+)*/[\w-]*\.[a-z0-9]{1,5}$|` +
		`^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$`)
	// A call, a property access or a variable named after a credential is code.
	spokenCodeRegex       = regexp.MustCompile(`^(?:[a-z_]\w*(?:\.\w+)*[(\[]|\w+(?:\.\w+)+[(\[]|[a-z_][A-Za-z_]*(?:\.[A-Za-z_]+)+$)`)
	spokenOwnNameRegex    = regexp.MustCompile(`(?i)^(?:your|dein|my|mein)\w*(?:password|passwort|kennwort|token|secret|key|pin)\d*$`)
	spokenIdentifierRegex = regexp.MustCompile(`(?i)^[a-z_.-]*(?:password|passwort|passwd|passphrase|geheim|token|secret|apikey|api_key)[a-z_.-]*$`)
)

// RedactSpokenCredentials replaces the value of a credential stated in plain
// German or English with "[redacted]". It returns text unchanged when it finds
// none.
func RedactSpokenCredentials(text string) string {
	matches := spokenKeywordMatches(text)
	if matches == nil {
		return text
	}
	var out strings.Builder
	done := 0
	for _, match := range matches {
		if match[0] < done {
			continue
		}
		kind, ok := spokenKeyword(text, match[0], match[1])
		if !ok {
			continue
		}
		start, end, ok := findSpokenValue(text, match[0], match[1], kind)
		if !ok || start < done {
			continue
		}
		out.WriteString(text[done:start])
		out.WriteString(redactedPlaceholder)
		done = end
	}
	if done == 0 {
		return text
	}
	out.WriteString(text[done:])
	return out.String()
}

// spokenKeywordMatches returns the keyword positions in text order.
func spokenKeywordMatches(text string) [][2]int {
	// Lowering ASCII and Ü by hand keeps every byte offset.
	lower := []byte(text)
	for i, b := range lower {
		if b >= 'A' && b <= 'Z' || b == 0x9c && i > 0 && lower[i-1] == 0xc3 {
			lower[i] = b + 'a' - 'A'
		}
	}
	folded := string(lower)
	var matches [][2]int
	for _, stem := range spokenStems {
		for from := 0; ; {
			i := strings.Index(folded[from:], stem)
			if i < 0 {
				break
			}
			start := from + i
			from = start + len(stem)
			if m := spokenKeywordRegex.FindStringIndex(text[start:min(len(text), start+32)]); m != nil {
				matches = append(matches, [2]int{start, start + m[1]})
			}
		}
	}
	slices.SortFunc(matches, func(a, b [2]int) int { return a[0] - b[0] })
	return matches
}

// spokenKeyword checks the word boundaries of a keyword match and returns the
// kind of value it takes. A keyword may end a compound ("Bankpasswort") but not
// start one ("Passwort-Manager", "Token-Budget").
func spokenKeyword(text string, start, end int) (spokenKind, bool) {
	if end < len(text) {
		r, size := utf8.DecodeRuneInString(text[end:])
		if isSpokenWordRune(r) {
			return 0, false
		}
		if r == '-' || r == '_' || r == '.' {
			if next, _ := utf8.DecodeRuneInString(text[end+size:]); isSpokenWordRune(next) {
				return 0, false
			}
		}
	}
	word := strings.ToLower(text[start:end])
	switch {
	case strings.HasPrefix(word, "pin"), word == "puk":
		prefixStart := start
		for prefixStart > 0 && start-prefixStart < 16 {
			r, size := utf8.DecodeLastRuneInString(text[:prefixStart])
			if !unicode.IsLetter(r) {
				break
			}
			prefixStart -= size
		}
		if prefixStart != start && !spokenPINPrefixes[strings.ToLower(text[prefixStart:start])] {
			return 0, false
		}
		return spokenPIN, true
	case word == "geheimzahl":
		return spokenPIN, true
	case word == "passcode", strings.HasSuffix(word, "code"):
		return spokenCode, true
	case strings.HasSuffix(word, "token"), strings.HasPrefix(word, "secret"), strings.HasPrefix(word, "api"):
		return spokenToken, true
	}
	return spokenPassword, true
}

func isSpokenWordRune(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }

// findSpokenValue reads "[gap] connector [filler] value" behind the keyword at
// text[keyword:pos], or a value that follows it directly.
func findSpokenValue(text string, keyword, pos int, kind spokenKind) (int, int, bool) {
	if start, end, ok := readUnconnectedValue(text, text[keyword:pos], pos, kind); ok {
		return start, end, true
	}
	// Markup and closing quotes of the keyword itself: **Passwort:**, "password":
	for pos < len(text) {
		r, size := utf8.DecodeRuneInString(text[pos:])
		if !strings.ContainsRune("*\"'`)]“”‘’«»\\", r) {
			break
		}
		pos += size
	}
	inPhrase := false
	for words := 0; words <= spokenMaxGapWords; words++ {
		var ok bool
		if pos, ok = skipSpokenSpace(text, pos); !ok || pos >= len(text) {
			break
		}
		if next, strong, ok := spokenConnector(text, pos); ok {
			if start, end, found := readSpokenValue(text, next, kind, strong); found {
				return start, end, true
			}
			if text[pos] == ':' || text[pos] == '=' {
				break
			}
		}
		if text[pos] == '(' {
			closing := strings.IndexByte(text[pos:min(len(text), pos+60)], ')')
			if closing < 0 {
				break
			}
			pos += closing + 1
			continue
		}
		word, next := readSpokenWord(text, pos)
		if word == "" {
			break
		}
		lower := strings.ToLower(word)
		switch {
		case spokenGapStarters[lower]:
			inPhrase = true
		case spokenLeadFillers[lower], lower == "is", lower == "ist":
		case !inPhrase:
			return 0, 0, false
		}
		// A sentence or clause end closes the phrase.
		if strings.ContainsRune(".!?;,", rune(word[len(word)-1])) {
			break
		}
		pos = next
	}
	return 0, 0, false
}

// readUnconnectedValue reads "PIN 4711" and "Netflix-Passwort Katze123". Without
// a connector only an unmistakable value on the same line counts.
func readUnconnectedValue(text, keyword string, pos int, kind spokenKind) (int, int, bool) {
	start := pos
	for start < len(text) && (text[start] == ' ' || text[start] == '\t') {
		start++
	}
	if start == pos || start >= len(text) {
		return 0, 0, false
	}
	if end, ok := readSpokenDigitGroups(text, start, kind); ok {
		return start, end, true
	}
	from, end, quoted, ok := readSpokenQuoted(text, start, kind)
	if !quoted {
		from, end, ok = readSpokenBare(text, start, kind, false)
	}
	if !ok || strings.ContainsAny(text[from:end], " /(=") ||
		spokenNumberedNameRegex.MatchString(text[from:end]) && !spokenClauseEnds(text, end) {
		return 0, 0, false
	}
	digits, letters := 0, 0
	for _, r := range text[from:end] {
		switch {
		case unicode.IsDigit(r):
			digits++
		case unicode.IsLetter(r):
			letters++
		}
	}
	switch kind {
	case spokenPIN:
		// "pin 2812" can be hardware; the secret is written in capitals.
		return from, end, strings.ToUpper(keyword[:3]) == keyword[:3] || len(keyword) > 4
	case spokenCode:
		return from, end, digits >= 4
	case spokenToken:
		return from, end, digits > 0 && letters > 0 && end-from >= 16
	}
	return from, end, digits >= 6 || digits > 0 && letters > 0 && end-from >= 6
}

func readSpokenDigitGroups(text string, pos int, kind spokenKind) (int, bool) {
	if kind != spokenPassword {
		return 0, false
	}
	match := spokenDigitGroupsRegex.FindStringIndex(text[pos:min(len(text), pos+96)])
	if match == nil {
		return 0, false
	}
	end := pos + match[1]
	next, _ := utf8.DecodeRuneInString(text[end:])
	return end, !isSpokenWordRune(next)
}

// skipSpokenSpace skips whitespace and markup emphasis; a blank line ends the
// statement.
func skipSpokenSpace(text string, pos int) (int, bool) {
	newlines := 0
	for pos < len(text) {
		if strings.HasPrefix(text[pos:], "**") {
			pos += 2
			continue
		}
		r, size := utf8.DecodeRuneInString(text[pos:])
		if !unicode.IsSpace(r) {
			break
		}
		if r == '\n' {
			if newlines++; newlines > 1 {
				return pos, false
			}
		}
		pos += size
	}
	return pos, true
}

// readSpokenWord reads up to whitespace, ':' or '='.
func readSpokenWord(text string, pos int) (string, int) {
	end := pos
	for end < len(text) && end-pos < 64 {
		r, size := utf8.DecodeRuneInString(text[end:])
		if unicode.IsSpace(r) || r == ':' || r == '=' {
			break
		}
		end += size
	}
	return text[pos:end], end
}

// spokenConnector matches a connector at pos. After a strong one even a plain
// word can be a password.
func spokenConnector(text string, pos int) (next int, strong, ok bool) {
	if text[pos] == ':' || text[pos] == '=' {
		return pos + 1, true, true
	}
	word, next := readSpokenWord(text, pos)
	switch strings.ToLower(word) {
	case "lautet", "heißt", "heisst":
		return next, true, true
	case "ist", "war", "is", "was", "auf", "to":
		return next, false, true
	case "|": // the next cell of a table row
		return next, false, true
	}
	return 0, false, false
}

// readSpokenValue skips fillers and further connectors and decides whether the
// next token is a value.
func readSpokenValue(text string, pos int, kind spokenKind, strong bool) (int, int, bool) {
	newLine := false
	for range spokenMaxGapWords {
		next, ok := skipSpokenSpace(text, pos)
		if !ok || next >= len(text) {
			return 0, 0, false
		}
		newLine = newLine || strings.IndexByte(text[pos:next], '\n') >= 0
		pos = next
		if after, nowStrong, ok := spokenConnector(text, pos); ok {
			pos, strong = after, strong || nowStrong
			continue
		}
		word, after := readSpokenWord(text, pos)
		if !spokenValueFillers[strings.ToLower(strings.TrimRight(word, ",-–"))] {
			break
		}
		pos = after
	}
	// "token == x" compares against code values such as "session", and a table row
	// describes a field, so there only a credential-looking value counts.
	before := strings.TrimRight(text[:pos], " \t")
	compared := strings.HasSuffix(before, "==") || strings.HasSuffix(before, "|")
	if end, ok := readSpokenDigitGroups(text, pos, kind); ok {
		return pos, end, true
	}
	if start, end, quoted, ok := readSpokenQuoted(text, pos, kind); quoted {
		if !ok || compared && !spokenHasShape(text[start:end], text, end, kind, false) {
			return 0, 0, false
		}
		return start, end, true
	}
	return readSpokenBare(text, pos, kind, strong && !newLine && !compared)
}

var spokenClosingQuotes = map[rune]string{
	'"': `"`, '\'': `'`, '`': "`", '„': `“”"`, '“': `”“"`, '”': `”"`,
	'‚': `‘’'`, '‘': `’‘'`, '’': `’'`, '»': `«»`, '«': `»«`,
}

// readSpokenQuoted reads a quoted token, or for a password a quoted phrase on
// one line. quoted is false when no closed quote starts at pos.
func readSpokenQuoted(text string, pos int, kind spokenKind) (start, end int, quoted, ok bool) {
	for pos < len(text) && text[pos] == '\\' {
		pos++
	}
	open, size := utf8.DecodeRuneInString(text[pos:])
	closing, isQuote := spokenClosingQuotes[open]
	if !isQuote {
		return 0, 0, false, false
	}
	start = pos + size
	for i := start; i < len(text) && i-start <= spokenMaxValueBytes; {
		r, n := utf8.DecodeRuneInString(text[i:])
		if unicode.IsSpace(r) && (r != ' ' || kind != spokenPassword || i-start > 80) {
			break
		}
		if strings.ContainsRune(closing, r) {
			// A quote inside the value ("it's") is not its end.
			after, _ := utf8.DecodeRuneInString(text[i+n:])
			if !isSpokenWordRune(after) {
				value := strings.TrimRight(text[start:i], `\`)
				return start, start + len(value), true, spokenQuotedIsValue(value, kind)
			}
		}
		i += n
	}
	return 0, 0, false, false
}

// spokenQuotedIsValue accepts any quoted word, except that a PIN stays digits
// only ("the pin is `signal`") and a short number is no token.
func spokenQuotedIsValue(value string, kind spokenKind) bool {
	if words := strings.Fields(value); len(words) > 1 {
		if len(words) < 3 || len(words) > 10 || strings.ContainsAny(value, ".:;,?=()/<>{}|") {
			return false
		}
		for _, word := range words {
			if spokenPhraseWords[strings.ToLower(word)] {
				return false
			}
		}
		return true
	}
	length := utf8.RuneCountInString(value)
	digits := 0
	for _, r := range value {
		if r >= '0' && r <= '9' {
			digits++
		}
	}
	switch {
	case length < 3, strings.IndexFunc(value, isSpokenWordRune) < 0:
		return false
	case kind == spokenPIN:
		return digits == length && digits >= 4 && digits <= 12
	case kind == spokenToken && digits == length && digits < 8:
		return false
	}
	return !spokenNeverValue(value)
}

func readSpokenBare(text string, pos int, kind spokenKind, strong bool) (int, int, bool) {
	// An unterminated quote is not part of the value.
	if r, size := utf8.DecodeRuneInString(text[pos:]); spokenClosingQuotes[r] != "" {
		pos += size
	}
	end := pos
	for end < len(text) {
		r, size := utf8.DecodeRuneInString(text[end:])
		if unicode.IsSpace(r) || strings.HasPrefix(text[end:], "</") || strings.HasPrefix(text[end:], "<br") {
			break
		}
		end += size
		if end-pos >= spokenMaxValueBytes {
			break
		}
	}
	raw := strings.TrimRight(text[pos:end], "\"'`,;")
	if strings.HasSuffix(raw, "...") || strings.HasSuffix(raw, "…") {
		return 0, 0, false
	}
	value := trimSpokenValue(text[pos:end])
	if value == "" || !spokenLooksLikeValue(value, text, pos+len(value), kind, strong) {
		return 0, 0, false
	}
	valueEnd := pos + len(value)
	if end-pos >= spokenMaxValueBytes {
		for valueEnd = end; valueEnd < len(text); {
			r, size := utf8.DecodeRuneInString(text[valueEnd:])
			if unicode.IsSpace(r) {
				break
			}
			valueEnd += size
		}
	}
	return pos, valueEnd, true
}

// trimSpokenValue drops punctuation that belongs to the sentence or markup. "!"
// and "?" stay: redacting one character too many is better than one too few.
func trimSpokenValue(value string) string {
	for {
		before := value
		value = strings.TrimRight(value, ".,;:|\"'`“”‘’«»\\")
		value = strings.TrimSuffix(value, "**")
		for _, pair := range []string{"()", "[]", "{}"} {
			if strings.HasSuffix(value, pair[1:]) && strings.Count(value, pair[1:]) > strings.Count(value, pair[:1]) {
				value = value[:len(value)-1]
			}
		}
		if value == before {
			return value
		}
	}
}

// spokenNeverValue reports words, placeholders, formats, paths and code.
func spokenNeverValue(value string) bool {
	core := strings.Trim(value, "!?.,;:()")
	return core == "" ||
		spokenStopWords[strings.ToLower(core)] ||
		spokenIsProductName(core) ||
		spokenPlaceholderRegex.MatchString(value) ||
		spokenVariableRegex.MatchString(core) ||
		spokenFormatRegex.MatchString(core) ||
		spokenPathRegex.MatchString(core) ||
		spokenCodeRegex.MatchString(value) ||
		spokenOwnNameRegex.MatchString(core) ||
		spokenIdentifierRegex.MatchString(core)
}

// spokenIsProductName also covers compounds ("MySQL-spezifisch", "FritzOS-abhängig").
func spokenIsProductName(core string) bool {
	first, _, _ := strings.Cut(strings.ToLower(core), "-")
	return spokenProductNames[first] && strings.IndexFunc(core, unicode.IsDigit) < 0
}

func spokenLooksLikeValue(value, text string, end int, kind spokenKind, strong bool) bool {
	// Shape first: the exclusions are far more expensive.
	return spokenHasShape(value, text, end, kind, strong) && !spokenNeverValue(value)
}

func spokenHasShape(value, text string, end int, kind spokenKind, strong bool) bool {
	// Sentence punctuation says nothing about the word before it.
	core := strings.TrimRight(value, "!?")
	var letters, digits, special, others, length int
	mixedCase, lowerSeen := false, false
	for _, r := range core {
		length++
		switch {
		case unicode.IsLetter(r):
			letters++
			if unicode.IsUpper(r) && lowerSeen {
				mixedCase = true
			}
			lowerSeen = lowerSeen || unicode.IsLower(r)
			continue
		case unicode.IsDigit(r):
			digits++
		case strings.ContainsRune("!?@#$%^&*+=~§€°{}[]<>|\\", r):
			special++
		case r == '-' || r == '_' || r == '/':
			lowerSeen = false
			others++
		default:
			others++
		}
	}
	onlyDigits := digits > 0 && digits == length

	switch kind {
	case spokenPIN:
		return onlyDigits && digits >= 4 && digits <= 12
	case spokenToken:
		if onlyDigits {
			// Shorter ones are usage counts ("Token: 12345678").
			return digits >= 10 && spokenClauseEnds(text, end)
		}
		return length >= 8 && digits > 0 && letters > 0
	}
	if onlyDigits {
		if kind == spokenCode {
			return digits >= 4 && digits <= 12
		}
		return digits >= 4 && spokenClauseEnds(text, end)
	}
	if utf8.RuneCountInString(value) < 4 {
		return false
	}
	if letters > 0 && (digits > 0 || special > 0) {
		return true
	}
	// Mixed case alone may be a name in a sentence.
	if mixedCase && (strong || spokenClauseEnds(text, end)) {
		return true
	}
	// "1234!" has no letter but is still a password.
	if digits >= 4 && strings.ContainsAny(value, "!?@#$*&") {
		return true
	}
	return kind == spokenPassword && strong && letters == length && length >= 4 && spokenFollowedBy(text, end, spokenPlainFollowers)
}

// spokenClauseEnds reports whether nothing that would make the token a measure
// or an adjective follows it.
func spokenClauseEnds(text string, end int) bool {
	return spokenFollowedBy(text, end, spokenClauseWords)
}

// spokenFollowedBy reports whether the clause ends at end or goes on with one of
// the given words.
func spokenFollowedBy(text string, end int, followers map[string]bool) bool {
	rest := strings.TrimLeft(text[end:min(len(text), end+40)], " \t*\"'`")
	if rest == "" || strings.ContainsRune(".,;!?)\r\n|<", rune(rest[0])) {
		return true
	}
	word, _ := readSpokenWord(rest, 0)
	return followers[strings.ToLower(strings.TrimRight(word, ".,;!?"))]
}
