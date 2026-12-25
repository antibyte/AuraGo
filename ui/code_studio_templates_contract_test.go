package ui

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// The dialog for a new project says before the server is asked what it would refuse, which rights an app gets and what a
// project looks like when it runs. All of that is compared with the server's own files here.
//
// CODE_STUDIO_SERVER_DIR names another internal/server, for a page that is built beside its server.

type codeStudioTemplateFacts struct {
	Templates []struct {
		ID                                  string
		Needs, Tests, Permissions, Reserved []string
		Picture                             string
	}
	Permissions string            // the English sentence about the app
	Refused     map[string]bool   // names, as "template name"
	Prints      map[string]string // the template that pictures and recordings were made from
	Recorded    []string
}

func codeStudioServerDir() string {
	if dir := os.Getenv("CODE_STUDIO_SERVER_DIR"); dir != "" {
		return dir
	}
	return filepath.Join("..", "internal", "server")
}

func codeStudioServerFile(t *testing.T, name string) string {
	t.Helper()
	content, err := os.ReadFile(filepath.Join(codeStudioServerDir(), filepath.FromSlash(name)))
	if os.IsNotExist(err) {
		t.Skipf("NOT CHECKED: %s is not in this checkout, so the server cannot create projects yet", name)
	}
	if err != nil {
		t.Fatal(err)
	}
	return strings.ReplaceAll(string(content), "\r\n", "\n")
}

// codeStudioPageFacts asks the models of the page. names are tried with every template.
func codeStudioPageFacts(t *testing.T, names []string) codeStudioTemplateFacts {
	t.Helper()
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("NOT CHECKED: node is not installed")
	}
	const script = `const { pureModel } = require('./js/desktop/apps/code-studio/commands.fixture.cjs');
const page = pureModel('project-dialog-model.js', 'lost-answer.js', 'server-limits.js'), samples = pureModel('template-samples.js');
const names = JSON.parse(require('node:fs').readFileSync(0, 'utf8')) || [], Refused = {};
for (const template of page.TEMPLATES) for (const name of names) Refused[template.id + ' ' + name] = !!page.nameProblem(name, template);
process.stdout.write(JSON.stringify({ Templates: page.TEMPLATES, Permissions: page.APP_PERMISSIONS.text, Refused, Prints: samples.TEMPLATE_PRINTS, Recorded: Object.keys(samples.TEMPLATE_SAMPLES) }));`
	input, err := json.Marshal(names)
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.CommandContext(t.Context(), node, "-e", script)
	var problems strings.Builder
	cmd.Stdin, cmd.Stderr = strings.NewReader(string(input)), &problems
	output, err := cmd.Output()
	if err != nil {
		t.Fatalf("read the models of the page: %v\n%s", err, problems.String())
	}
	var facts codeStudioTemplateFacts
	if err := json.Unmarshal(output, &facts); err != nil {
		t.Fatal(err)
	}
	return facts
}

// onlyMatch returns the only group of a pattern that has to be there.
func onlyMatch(t *testing.T, text, pattern string) string {
	t.Helper()
	found := regexp.MustCompile(pattern).FindStringSubmatch(text)
	if found == nil {
		t.Fatalf("templates.go has nothing like %s any more", pattern)
	}
	return found[1]
}

func quotedWords(text string) []string {
	var words []string
	for _, found := range regexp.MustCompile(`"([^"]*)"`).FindAllStringSubmatch(text, -1) {
		words = append(words, found[1])
	}
	return words
}

func TestCodeStudioTemplatesAreThoseOfTheServer(t *testing.T) {
	source := codeStudioServerFile(t, "code_studio_templates/templates.go")
	page := codeStudioPageFacts(t, nil)

	app := onlyMatch(t, source, `DesktopApp = "([^"]+)"`)
	list := onlyMatch(t, source, `(?s)var all = \[\]Template\{\n(.*?)\n\}\n`)
	var ids []string
	tools := map[string][]string{}
	for _, found := range regexp.MustCompile(`(?s)ID:\s+(\w+|"[^"]+"),.*?Tools: \[\]string\{([^}]*)\}`).FindAllStringSubmatch(list, -1) {
		id := strings.Trim(found[1], `"`)
		if id == "DesktopApp" {
			id = app
		}
		ids = append(ids, id)
		tools[id] = quotedWords(found[2])
	}
	var shown []string
	for _, template := range page.Templates {
		shown = append(shown, template.ID)
		needed := slices.Compact(slices.Sorted(slices.Values(slices.Concat(template.Needs, template.Tests))))
		if !slices.Equal(needed, slices.Sorted(slices.Values(tools[template.ID]))) {
			t.Errorf("%s needs %v here and %v on the server", template.ID, needed, tools[template.ID])
		}
		if (template.ID == app) != (len(template.Permissions) > 0) {
			t.Errorf("%s has the permissions %v", template.ID, template.Permissions)
		}
	}
	if len(ids) != 5 || !slices.Equal(ids, shown) {
		t.Fatalf("the server has the templates %v, the page shows %v", ids, shown)
	}

	// The words of the sentence that stand for a permission. One without a word is one the user would agree to unseen.
	words := map[string]map[string][]string{
		"files:read":  {"en": {"read"}, "de": {"lesen"}},
		"files:write": {"en": {"create", "change"}, "de": {"anlegen", "ändern"}},
	}
	var manifest struct{ Permissions []string }
	if err := json.Unmarshal([]byte(codeStudioServerFile(t, "code_studio_templates/"+app+"/manifest.json.tmpl")), &manifest); err != nil {
		t.Fatal(err)
	}
	if at := slices.Index(shown, app); !slices.Equal(manifest.Permissions, page.Templates[at].Permissions) {
		t.Errorf("the app asks for %v, the page knows %v", manifest.Permissions, page.Templates[at].Permissions)
	}
	sentences := map[string]string{"en": page.Permissions}
	for _, language := range []string{"en", "de"} {
		var texts map[string]string
		if err := json.Unmarshal(mustReadUIFile(t, "lang/desktop/"+language+".json"), &texts); err != nil {
			t.Fatal(err)
		}
		if text := texts["codeStudio.projectAppPermissions"]; text != "" {
			sentences[language] = text
		}
	}
	for language, sentence := range sentences {
		for _, permission := range manifest.Permissions {
			if len(words[permission][language]) == 0 {
				t.Errorf("no word is known for the permission %s in %q", permission, language)
			}
			for _, word := range words[permission][language] {
				if !strings.Contains(sentence, word) {
					t.Errorf("%q does not say %q for %s", sentence, word, permission)
				}
			}
		}
	}
}

func TestCodeStudioProjectNamesAreThoseOfTheServer(t *testing.T) {
	source := codeStudioServerFile(t, "code_studio_templates/templates.go")
	pattern := regexp.MustCompile(onlyMatch(t, source, "namePattern = regexp\\.MustCompile\\(`([^`]+)`\\)"))
	device := regexp.MustCompile(onlyMatch(t, source, "deviceName = regexp\\.MustCompile\\(`([^`]+)`\\)"))
	reserved := quotedWords(strings.TrimPrefix(onlyMatch(t, source, `if !ValidName\(name\) \|\| (id == "go-service" && \([^)]*\))`), `id == "go-service"`))
	if !slices.Equal(reserved, []string{"vendor", "testdata"}) {
		t.Fatalf("a Go project cannot be called %v", reserved)
	}

	// Those of TestProjectNames on the server, and every short name of these signs.
	names := []string{"a", "7", "my-app", "a--b", "con1", strings.Repeat("x", 49), "", "-a", "a-", "My-app", "my_app", "my app", "a/b", "..", ".", "a.b", "ä", "a\n", "$(id)",
		"con", "nul", "com1", "lpt9", strings.Repeat("x", 50), "vendor", "testdata", "-x", "prn", "aux", "com0", "lpt0", "com10", strings.Repeat("x", 48) + "-"}
	const signs = "a9-A_. ä\n"
	for _, first := range signs {
		names = append(names, string(first))
		for _, second := range signs {
			names = append(names, string(first)+string(second))
			for _, third := range signs {
				names = append(names, string(first)+string(second)+string(third))
			}
		}
	}
	page := codeStudioPageFacts(t, names)
	for _, template := range page.Templates {
		for _, name := range names {
			refused := !pattern.MatchString(name) || device.MatchString(name) || template.ID == "go-service" && slices.Contains(reserved, name)
			if refused != page.Refused[template.ID+" "+name] {
				t.Errorf("%s %q: the server refuses it: %v, the page: %v", template.ID, name, refused, !refused)
			}
		}
	}
}

// What the dialog shows of a project was recorded from this very template.
func TestCodeStudioTemplatePicturesAreUpToDate(t *testing.T) {
	codeStudioServerFile(t, "code_studio_templates/templates.go")
	page := codeStudioPageFacts(t, nil)
	for _, template := range page.Templates {
		root := filepath.Join(codeStudioServerDir(), "code_studio_templates", template.ID)
		var names []string
		if err := filepath.WalkDir(root, func(file string, entry fs.DirEntry, err error) error {
			if err == nil && !entry.IsDir() {
				var name string
				name, err = filepath.Rel(root, file)
				names = append(names, filepath.ToSlash(name))
			}
			return err
		}); err != nil {
			t.Fatal(err)
		}
		slices.Sort(names)
		hash := sha256.New()
		for _, name := range names {
			hash.Write([]byte(name + "\x00" + codeStudioServerFile(t, "code_studio_templates/"+template.ID+"/"+name) + "\x00"))
		}
		if now := hex.EncodeToString(hash.Sum(nil))[:16]; now != page.Prints[template.ID] {
			t.Errorf("%s has changed (%s, recorded from %s): look at it and run node scripts/code-studio-template-samples.mjs", template.ID, now, page.Prints[template.ID])
		}
		switch template.Picture {
		case "text":
			if !slices.Contains(page.Recorded, template.ID) {
				t.Errorf("%s has no recorded output", template.ID)
			}
		case "page":
			for _, scheme := range []string{"light", "dark"} {
				info, err := os.Stat(filepath.Join("img", "code-studio", "template-"+template.ID+"-"+scheme+".webp"))
				if err != nil {
					t.Error(err)
				} else if info.Size() > 40<<10 {
					t.Errorf("%s has %d bytes, 40 KB are allowed", info.Name(), info.Size())
				}
			}
		default:
			t.Errorf("%s has the picture %q", template.ID, template.Picture)
		}
	}
}
