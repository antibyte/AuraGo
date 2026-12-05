### Task 3: Config page: the AuraSaga block

An administrator sets the section of Task 2 on the config page "Virtual Desktop", in a block of its own after the Storymaker block (contract, decision D1 and section 1.1): a title and a help line, the two switches, then provider, model, calls per day, cache size and cloud characters per day. The provider field is a provider select: `ui/lang/meta.json` marks its help key as a provider reference, and the page then offers the configured providers and an entry for the main model. The page saves through its generic path, which collects every field that carries a `data-path`; no save code is written here.

**Files:**
- Test: `ui/config_aura_saga_test.go`
- Modify: `ui/cfg/virtual_desktop.js` (a new function `vdCfgAuraSaga` and its call)
- Modify: `ui/lang/config/common/<locale>.json` (16 files, 17 keys each)
- Modify: `ui/lang/meta.json` (one entry)

- [ ] **Step 1: Write the failing guards**

Two tests: the block is wired (the function, its call, the seven `data-path` values, the meta entry), and all 17 keys exist in all 16 languages with a wording of their own.

File: `ui/config_aura_saga_test.go`

```go
package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The AuraSaga block of the Virtual Desktop configuration page: aura_saga.ai.{enabled, provider, model, max_calls_per_day},
// aura_saga.narrator.{enabled, cache_mb, max_daily_cloud_chars} and the sixteen-language texts in lang/config/common.

var auraSagaConfigKeys = []string{
	"title", "help", "ai_enabled", "ai_help", "ai_provider", "ai_provider_help", "ai_provider_main", "ai_model", "ai_model_help",
	"ai_max_calls", "ai_max_calls_help", "narrator_enabled", "narrator_help", "narrator_cache", "narrator_cache_help",
	"narrator_cloud_chars", "narrator_cloud_chars_help",
}

func TestConfigAuraSagaBlockIsWired(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile(filepath.Join("cfg", "virtual_desktop.js"))
	if err != nil {
		t.Fatal(err)
	}
	src := strings.ReplaceAll(string(data), "\r\n", "\n")
	for _, marker := range []string{
		"function vdCfgAuraSaga()",
		"'aura_saga.ai.enabled'",
		`data-path="aura_saga.ai.provider" data-config-choice="providers"`,
		"cfgChoiceOptionsHTML('providers', helpTexts['aura_saga.ai.provider'] || {}, ai.provider || '')",
		`data-path="aura_saga.ai.model"`,
		`min="0" max="100000"`,
		`data-path="aura_saga.ai.max_calls_per_day"`,
		"'aura_saga.narrator.enabled'",
		`min="0" max="5000"`,
		`data-path="aura_saga.narrator.cache_mb"`,
		`min="0" max="5000000"`,
		`data-path="aura_saga.narrator.max_daily_cloud_chars"`,
	} {
		if !strings.Contains(src, marker) {
			t.Errorf("virtual_desktop.js lacks %q", marker)
		}
	}
	story := strings.Index(src, "html += vdCfgStorymaker();")
	saga := strings.Index(src, "html += vdCfgAuraSaga();")
	if story < 0 || saga < story || !strings.HasPrefix(src[story:], "html += vdCfgStorymaker();\n    html += vdCfgAuraSaga();") {
		t.Error("vdCfgAuraSaga must be called right after vdCfgStorymaker")
	}
	for _, key := range auraSagaConfigKeys {
		if key == "ai_provider_main" {
			continue
		}
		if !strings.Contains(src, "prefix + '"+key+"'") {
			t.Errorf("virtual_desktop.js never uses config.aura_saga.%s", key)
		}
	}
	var meta map[string]map[string]any
	if err := json.Unmarshal(mustReadUIFile(t, "lang/meta.json"), &meta); err != nil {
		t.Fatal(err)
	}
	if entry := meta["help.aura_saga.ai.provider"]; entry["provider_ref"] != true || entry["empty_label_key"] != "config.aura_saga.ai_provider_main" {
		t.Fatalf("lang/meta.json help.aura_saga.ai.provider = %v", entry)
	}
	// The limits of the form are the limits of NormalizeAuraSagaConfig.
	normalize, err := os.ReadFile(filepath.Join("..", "internal", "config", "aura_saga.go"))
	if err != nil {
		t.Fatal(err)
	}
	for _, limit := range []string{"100000", "5000", "5000000"} {
		if !strings.Contains(string(normalize), limit) {
			t.Errorf("internal/config/aura_saga.go no longer mentions the limit %s the form promises", limit)
		}
	}
}

func TestConfigAuraSagaTranslations(t *testing.T) {
	t.Parallel()
	english := storymakerLocale(t, "config/common", "en")
	for _, lang := range storymakerLanguages {
		values := storymakerLocale(t, "config/common", lang)
		for _, key := range auraSagaConfigKeys {
			full := "config.aura_saga." + key
			text := strings.TrimSpace(values[full])
			if text == "" || strings.ContainsRune(text, '�') {
				t.Errorf("%s: %s is missing or broken", lang, full)
			}
			if lang != "en" && values[full] == english[full] && key != "title" {
				t.Errorf("%s: %s is untranslated", lang, full)
			}
			if lang == "de" && (strings.Contains(" "+text+" ", " Sie ") || strings.Contains(" "+text+" ", " Ihre ") || strings.Contains(" "+text+" ", " Ihnen ")) {
				t.Errorf("de: %s uses formal address", full)
			}
		}
	}
}
```

- [ ] **Step 2: Run them and see them fail**

The page has no such block yet.

Run: `go test ./ui -run "(?i)(ConfigAuraSaga)" -count=1`

Expected: FAIL (exit code not 0). The output contains a line like: `--- FAIL: TestConfigAuraSagaBlockIsWired (0.00s)`

- [ ] **Step 3: Add the block to the page**

Impact check for `renderVirtualDesktopSection`, the function that gets the one new call: LOW. `vdCfgAuraSaga` is new. Other work may have changed this file since the plan was written: if the diff does not apply, add the function after `vdCfgStorymaker` and its call after the Storymaker call by hand. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/cfg/virtual_desktop.js b/ui/cfg/virtual_desktop.js
--- a/ui/cfg/virtual_desktop.js
+++ b/ui/cfg/virtual_desktop.js
@@ -93,6 +93,7 @@ function renderVirtualDesktopSection(section) {
     html += vdCfgRetroGames();
     html += vdCfgUnkernel();
     html += vdCfgStorymaker();
+    html += vdCfgAuraSaga();
     const infra = data.infra || {};
     html += '<h3>Infra</h3>';
     html += vdCfgToggleRow('config.infra.enabled', 'config.infra.help', infra.enabled === true, 'virtual_desktop.infra.enabled');
@@ -330,6 +331,28 @@ function vdCfgStorymaker() {
     return html;
 }
 
+function vdCfgAuraSaga() {
+    const data = configData.aura_saga || (configData.aura_saga = {});
+    const ai = data.ai || (data.ai = {});
+    const narrator = data.narrator || (data.narrator = {});
+    if (typeof ai.enabled !== 'boolean') ai.enabled = true;
+    if (typeof narrator.enabled !== 'boolean') narrator.enabled = true;
+    const numberOr = (value, fallback) => (typeof value === 'number' ? value : fallback);
+    const prefix = 'config.aura_saga.';
+    let html = '<h3>' + t(prefix + 'title') + '</h3><p class="field-help">' + t(prefix + 'help') + '</p>';
+    html += '<div class="field-grid two-cols">';
+    html += vdCfgToggleRow(prefix + 'ai_enabled', prefix + 'ai_help', ai.enabled === true, 'aura_saga.ai.enabled');
+    html += vdCfgToggleRow(prefix + 'narrator_enabled', prefix + 'narrator_help', narrator.enabled === true, 'aura_saga.narrator.enabled');
+    html += '</div><div class="field-grid two-cols">';
+    html += vdCfgField(prefix + 'ai_provider', prefix + 'ai_provider_help', '<select class="field-select" data-path="aura_saga.ai.provider" data-config-choice="providers" aria-label="' + escapeAttr(t(prefix + 'ai_provider')) + '">' + cfgChoiceOptionsHTML('providers', helpTexts['aura_saga.ai.provider'] || {}, ai.provider || '') + '</select>' + cfgChoiceHintHTML('providers'));
+    html += vdCfgField(prefix + 'ai_model', prefix + 'ai_model_help', '<input class="field-input" type="text" spellcheck="false" autocomplete="off" value="' + escapeAttr(ai.model || '') + '" data-path="aura_saga.ai.model">');
+    html += vdCfgField(prefix + 'ai_max_calls', prefix + 'ai_max_calls_help', '<input class="field-input" type="number" min="0" max="100000" value="' + escapeAttr(String(numberOr(ai.max_calls_per_day, 400))) + '" data-path="aura_saga.ai.max_calls_per_day">');
+    html += vdCfgField(prefix + 'narrator_cache', prefix + 'narrator_cache_help', '<input class="field-input" type="number" min="0" max="5000" value="' + escapeAttr(String(numberOr(narrator.cache_mb, 200))) + '" data-path="aura_saga.narrator.cache_mb">');
+    html += vdCfgField(prefix + 'narrator_cloud_chars', prefix + 'narrator_cloud_chars_help', '<input class="field-input" type="number" min="0" max="5000000" value="' + escapeAttr(String(numberOr(narrator.max_daily_cloud_chars, 60000))) + '" data-path="aura_saga.narrator.max_daily_cloud_chars">');
+    html += '</div>';
+    return html;
+}
+
 function vdCfgTestStorymaker(button) {
     const prefix = 'config.storymaker.';
     if (hasUnsavedConfigChanges()) {
```

- [ ] **Step 4: Add the 17 texts to the 16 language files and the provider entry to the meta file**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/lang/config/common/cs.json b/ui/lang/config/common/cs.json
--- a/ui/lang/config/common/cs.json
+++ b/ui/lang/config/common/cs.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "Agent zkrátí delší požadavek na tuto délku. Platí také nastavení nejdelšího videa. Od 15 do 3600.",
   "config.storymaker.agent_max_daily_jobs": "Úlohy agenta za den",
   "config.storymaker.agent_max_daily_jobs_help": "Nové filmy a úpravy z aplikace a chatu a také exporty z chatu. Od 1 do 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Ilustrovaná textová dobrodružství na ploše. Každý příběh lze hrát bez jazykového modelu. S modelem vznikají mezi kapitolami krátké scény, postavy odpovídají na volnou řeč a hra rozumí více napsaným větám.",
+  "config.aura_saga.ai_enabled": "AI vypravěč",
+  "config.aura_saga.ai_help": "Dovolí aplikaci AuraSaga volat jazykový model. Vypnuto znamená, že příběhy běží jen se svým napsaným textem.",
+  "config.aura_saga.ai_provider": "Poskytovatel vypravěče",
+  "config.aura_saga.ai_provider_help": "Poskytovatel LLM pro AuraSaga. Hlavní LLM používá hlavní trasu s nastaveným failoverem. Zvolený poskytovatel se používá bez failoveru. Správce může model zvolit také v nabídce hry.",
+  "config.aura_saga.ai_provider_main": "Hlavní LLM",
+  "config.aura_saga.ai_model": "Model vypravěče (volitelné)",
+  "config.aura_saga.ai_model_help": "Nahradí model pro AuraSaga. Prázdné znamená model poskytovatele.",
+  "config.aura_saga.ai_max_calls": "Volání modelu za den",
+  "config.aura_saga.ai_max_calls_help": "Všechna volání modelu z AuraSaga za jeden den. Potom příběhy pokračují do dalšího dne se svým napsaným textem. Od 0 do 100000; 0 vypne AI vypravěče.",
+  "config.aura_saga.narrator_enabled": "Hlas vypravěče",
+  "config.aura_saga.narrator_help": "Dovolí nechat si text příběhu předčítat hlasovým výstupem AuraGo. Hlas si každý hráč zapne sám v nastavení hry.",
+  "config.aura_saga.narrator_cache": "Mezipaměť předčítání (MB)",
+  "config.aura_saga.narrator_cache_help": "Namluvené řádky zůstávají na disku, takže už namluvený řádek nic nestojí. Od 0 do 5000; 0 neukládá nic.",
+  "config.aura_saga.narrator_cloud_chars": "Znaky cloudových hlasů za den",
+  "config.aura_saga.narrator_cloud_chars_help": "Cloudový hlas se po tomto počtu znaků na zbytek dne zastaví. Místní hlasy nemají limit. Od 0 do 5000000; 0 povolí jen místní hlasy.",
   "config.refresh.load_error": "Tuto sekci se nepodařilo načíst.",
   "config.refresh.retry": "Zkusit znovu",
   "config.refresh.toggle_password": "Zobrazit nebo skrýt heslo",
```

```diff
diff --git a/ui/lang/config/common/da.json b/ui/lang/config/common/da.json
--- a/ui/lang/config/common/da.json
+++ b/ui/lang/config/common/da.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "Agenten forkorter en længere anmodning til denne længde. Indstillingen for længste video gælder også. Mellem 15 og 3600.",
   "config.storymaker.agent_max_daily_jobs": "Agentjob pr. dag",
   "config.storymaker.agent_max_daily_jobs_help": "Nye film og revisioner fra appen og chatten samt eksporter fra chatten. Mellem 1 og 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Illustrerede teksteventyr på skrivebordet. Hver historie kan spilles uden en sprogmodel. Med en model bliver der skrevet korte scener mellem kapitlerne, personer svarer på fri tale, og flere indtastede sætninger bliver forstået.",
+  "config.aura_saga.ai_enabled": "AI-fortæller",
+  "config.aura_saga.ai_help": "Lader AuraSaga kalde en sprogmodel. Fra betyder, at historierne kun bruger deres skrevne tekst.",
+  "config.aura_saga.ai_provider": "Fortællerens udbyder",
+  "config.aura_saga.ai_provider_help": "LLM-udbyderen til AuraSaga. Primær LLM bruger hovedruten med dens opsatte failover. En valgt udbyder bruges uden failover. En administrator kan også vælge modellen i spillets menu.",
+  "config.aura_saga.ai_provider_main": "Primær LLM",
+  "config.aura_saga.ai_model": "Fortællerens model (valgfri)",
+  "config.aura_saga.ai_model_help": "Erstatter modellen til AuraSaga. Tom betyder udbyderens model.",
+  "config.aura_saga.ai_max_calls": "Modelkald pr. dag",
+  "config.aura_saga.ai_max_calls_help": "Alle AuraSagas modelkald på én dag. Derefter fortsætter historierne med deres skrevne tekst til næste dag. Mellem 0 og 100000; 0 slår AI-fortælleren fra.",
+  "config.aura_saga.narrator_enabled": "Fortællerstemme",
+  "config.aura_saga.narrator_help": "Lader spillere få historiens tekst læst op med AuraGos taleoutput. Hver spiller slår selv stemmen til i spillets indstillinger.",
+  "config.aura_saga.narrator_cache": "Cache til oplæsning (MB)",
+  "config.aura_saga.narrator_cache_help": "Oplæste linjer gemmes på disken, så en linje, der er læst op før, ikke koster noget. Mellem 0 og 5000; 0 gemmer ingenting.",
+  "config.aura_saga.narrator_cloud_chars": "Tegn til cloud-stemmer pr. dag",
+  "config.aura_saga.narrator_cloud_chars_help": "En cloud-stemme stopper for resten af dagen efter dette antal tegn. Lokale stemmer har ingen grænse. Mellem 0 og 5000000; 0 tillader kun lokale stemmer.",
   "config.refresh.load_error": "Dette område kunne ikke indlæses.",
   "config.refresh.retry": "Prøv igen",
   "config.refresh.toggle_password": "Vis eller skjul adgangskode",
```

```diff
diff --git a/ui/lang/config/common/de.json b/ui/lang/config/common/de.json
--- a/ui/lang/config/common/de.json
+++ b/ui/lang/config/common/de.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "Der Agent kürzt eine längere Anfrage auf diese Länge. Die Einstellung für das längste Video gilt zusätzlich. Zwischen 15 und 3600.",
   "config.storymaker.agent_max_daily_jobs": "Agent-Aufträge pro Tag",
   "config.storymaker.agent_max_daily_jobs_help": "Neue Filme und Überarbeitungen aus App und Chat, dazu Exporte aus dem Chat. Zwischen 1 und 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Illustrierte Textabenteuer auf dem Desktop. Jede Geschichte lässt sich ohne Sprachmodell spielen. Mit einem Modell entstehen kurze Szenen zwischen den Kapiteln, Personen antworten auf freie Rede, und mehr getippte Sätze werden verstanden.",
+  "config.aura_saga.ai_enabled": "KI-Erzähler",
+  "config.aura_saga.ai_help": "Erlaubt AuraSaga, ein Sprachmodell aufzurufen. Aus heißt: Die Geschichten laufen nur mit ihrem geschriebenen Text.",
+  "config.aura_saga.ai_provider": "Anbieter des Erzählers",
+  "config.aura_saga.ai_provider_help": "Der LLM-Anbieter für AuraSaga. Haupt-LLM nutzt die Hauptroute mit ihrem eingerichteten Failover. Ein gewählter Anbieter wird ohne Failover genutzt. Ein Administrator kann das Modell auch im Spielmenü wählen.",
+  "config.aura_saga.ai_provider_main": "Haupt-LLM",
+  "config.aura_saga.ai_model": "Modell des Erzählers (optional)",
+  "config.aura_saga.ai_model_help": "Ersetzt das Modell für AuraSaga. Leer heißt: das Modell des Anbieters.",
+  "config.aura_saga.ai_max_calls": "Modellaufrufe pro Tag",
+  "config.aura_saga.ai_max_calls_help": "Alle Modellaufrufe von AuraSaga an einem Tag. Danach laufen die Geschichten bis zum nächsten Tag mit ihrem geschriebenen Text weiter. Zwischen 0 und 100000; 0 schaltet den KI-Erzähler aus.",
+  "config.aura_saga.narrator_enabled": "Erzählstimme",
+  "config.aura_saga.narrator_help": "Erlaubt es, Geschichtentext mit der Sprachausgabe von AuraGo vorlesen zu lassen. Die Stimme schaltet jeder in den Spieleinstellungen selbst ein.",
+  "config.aura_saga.narrator_cache": "Zwischenspeicher der Erzählstimme (MB)",
+  "config.aura_saga.narrator_cache_help": "Gesprochene Zeilen bleiben auf der Festplatte, sodass eine schon gesprochene Zeile nichts kostet. Zwischen 0 und 5000; 0 behält nichts.",
+  "config.aura_saga.narrator_cloud_chars": "Zeichen für Cloud-Stimmen pro Tag",
+  "config.aura_saga.narrator_cloud_chars_help": "Eine Cloud-Stimme stoppt für den Tag nach so vielen Zeichen. Lokale Stimmen haben kein Limit. Zwischen 0 und 5000000; 0 erlaubt nur lokale Stimmen.",
   "config.refresh.load_error": "Dieser Bereich konnte nicht geladen werden.",
   "config.refresh.retry": "Erneut versuchen",
   "config.refresh.toggle_password": "Passwort ein- oder ausblenden",
```

```diff
diff --git a/ui/lang/config/common/el.json b/ui/lang/config/common/el.json
--- a/ui/lang/config/common/el.json
+++ b/ui/lang/config/common/el.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "Ο πράκτορας συντομεύει ένα μεγαλύτερο αίτημα σε αυτή τη διάρκεια. Ισχύει επίσης η ρύθμιση για το μεγαλύτερο βίντεο. Από 15 έως 3600.",
   "config.storymaker.agent_max_daily_jobs": "Εργασίες πράκτορα ανά ημέρα",
   "config.storymaker.agent_max_daily_jobs_help": "Νέες ταινίες και αναθεωρήσεις από την εφαρμογή και τη συνομιλία, καθώς και εξαγωγές από τη συνομιλία. Από 1 έως 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Εικονογραφημένες περιπέτειες κειμένου στην επιφάνεια εργασίας. Κάθε ιστορία παίζεται χωρίς γλωσσικό μοντέλο. Με μοντέλο γράφονται σύντομες σκηνές ανάμεσα στα κεφάλαια, τα πρόσωπα απαντούν σε ελεύθερο λόγο και γίνονται κατανοητές περισσότερες προτάσεις.",
+  "config.aura_saga.ai_enabled": "Αφηγητής ΤΝ",
+  "config.aura_saga.ai_help": "Επιτρέπει στο AuraSaga να καλεί ένα γλωσσικό μοντέλο. Ανενεργό σημαίνει ότι οι ιστορίες παίζουν μόνο με το γραμμένο κείμενό τους.",
+  "config.aura_saga.ai_provider": "Πάροχος αφηγητή",
+  "config.aura_saga.ai_provider_help": "Ο πάροχος LLM για το AuraSaga. Το κύριο LLM χρησιμοποιεί την κύρια διαδρομή με το ρυθμισμένο failover της. Ένας επιλεγμένος πάροχος χρησιμοποιείται χωρίς failover. Ένας διαχειριστής μπορεί να επιλέξει το μοντέλο και από το μενού του παιχνιδιού.",
+  "config.aura_saga.ai_provider_main": "Κύριο LLM",
+  "config.aura_saga.ai_model": "Μοντέλο αφηγητή (προαιρετικό)",
+  "config.aura_saga.ai_model_help": "Αντικαθιστά το μοντέλο για το AuraSaga. Κενό σημαίνει το μοντέλο του παρόχου.",
+  "config.aura_saga.ai_max_calls": "Κλήσεις μοντέλου ανά ημέρα",
+  "config.aura_saga.ai_max_calls_help": "Όλες οι κλήσεις μοντέλου του AuraSaga μέσα σε μία ημέρα. Έπειτα οι ιστορίες συνεχίζουν με το γραμμένο κείμενό τους ως την επόμενη ημέρα. Από 0 έως 100000· το 0 απενεργοποιεί τον αφηγητή ΤΝ.",
+  "config.aura_saga.narrator_enabled": "Φωνή αφηγητή",
+  "config.aura_saga.narrator_help": "Επιτρέπει στους παίκτες να ακούν το κείμενο της ιστορίας με τη φωνητική έξοδο του AuraGo. Κάθε παίκτης ενεργοποιεί τη φωνή στις ρυθμίσεις του παιχνιδιού.",
+  "config.aura_saga.narrator_cache": "Κρυφή μνήμη αφήγησης (MB)",
+  "config.aura_saga.narrator_cache_help": "Οι εκφωνημένες γραμμές μένουν στον δίσκο, ώστε μια γραμμή που έχει ήδη εκφωνηθεί να μην κοστίζει τίποτα. Από 0 έως 5000· το 0 δεν κρατά τίποτα.",
+  "config.aura_saga.narrator_cloud_chars": "Χαρακτήρες φωνών cloud ανά ημέρα",
+  "config.aura_saga.narrator_cloud_chars_help": "Μια φωνή cloud σταματά για την υπόλοιπη ημέρα μετά από αυτόν τον αριθμό χαρακτήρων. Οι τοπικές φωνές δεν έχουν όριο. Από 0 έως 5000000· το 0 επιτρέπει μόνο τοπικές φωνές.",
   "config.refresh.load_error": "Δεν ήταν δυνατή η φόρτωση αυτής της ενότητας.",
   "config.refresh.retry": "Δοκιμή ξανά",
   "config.refresh.toggle_password": "Εμφάνιση ή απόκρυψη κωδικού",
```

```diff
diff --git a/ui/lang/config/common/en.json b/ui/lang/config/common/en.json
--- a/ui/lang/config/common/en.json
+++ b/ui/lang/config/common/en.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "The agent shortens a longer request to this length. The longest video setting also applies. Between 15 and 3600.",
   "config.storymaker.agent_max_daily_jobs": "Agent jobs per day",
   "config.storymaker.agent_max_daily_jobs_help": "New films and revisions from the app and chat, plus exports from chat. Between 1 and 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Illustrated text adventures on the desktop. Every story plays without a language model. With one, short scenes are written between the chapters, people answer free speech, and more typed sentences are understood.",
+  "config.aura_saga.ai_enabled": "AI storyteller",
+  "config.aura_saga.ai_help": "Lets AuraSaga call a language model. Off means the stories play with their written text only.",
+  "config.aura_saga.ai_provider": "Storyteller provider",
+  "config.aura_saga.ai_provider_help": "The LLM provider for AuraSaga. Main LLM uses the main route with its configured failover. A chosen provider is used without failover. An administrator can also choose the model in the game menu.",
+  "config.aura_saga.ai_provider_main": "Main LLM",
+  "config.aura_saga.ai_model": "Storyteller model (optional)",
+  "config.aura_saga.ai_model_help": "Replaces the model for AuraSaga. Empty means the model of the provider.",
+  "config.aura_saga.ai_max_calls": "Model calls per day",
+  "config.aura_saga.ai_max_calls_help": "All model calls of AuraSaga in one day. After that the stories go on with their written text until the next day. Between 0 and 100000; 0 switches the AI storyteller off.",
+  "config.aura_saga.narrator_enabled": "Narrator voice",
+  "config.aura_saga.narrator_help": "Lets players have story text read aloud with AuraGo's speech output. Each player switches the voice on in the game settings.",
+  "config.aura_saga.narrator_cache": "Narration cache (MB)",
+  "config.aura_saga.narrator_cache_help": "Spoken lines are kept on disk, so a line that was spoken before costs nothing. Between 0 and 5000; 0 keeps nothing.",
+  "config.aura_saga.narrator_cloud_chars": "Cloud voice characters per day",
+  "config.aura_saga.narrator_cloud_chars_help": "A cloud voice stops for the day after this many characters. Local voices have no limit. Between 0 and 5000000; 0 allows local voices only.",
   "config.refresh.load_error": "This section could not be loaded.",
   "config.refresh.retry": "Try again",
   "config.refresh.toggle_password": "Show or hide password",
```

```diff
diff --git a/ui/lang/config/common/es.json b/ui/lang/config/common/es.json
--- a/ui/lang/config/common/es.json
+++ b/ui/lang/config/common/es.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "El agente acorta una petición más larga a esta duración. También se aplica el ajuste del vídeo más largo. Entre 15 y 3600.",
   "config.storymaker.agent_max_daily_jobs": "Trabajos del agente por día",
   "config.storymaker.agent_max_daily_jobs_help": "Películas nuevas y revisiones desde la aplicación y el chat, además de exportaciones desde el chat. Entre 1 y 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Aventuras de texto ilustradas en el escritorio. Cada historia se puede jugar sin un modelo de lenguaje. Con un modelo se escriben escenas breves entre los capítulos, los personajes responden a lo que se les dice libremente y se entienden más frases escritas.",
+  "config.aura_saga.ai_enabled": "Narrador con IA",
+  "config.aura_saga.ai_help": "Permite que AuraSaga llame a un modelo de lenguaje. Desactivado significa que las historias solo usan su texto escrito.",
+  "config.aura_saga.ai_provider": "Proveedor del narrador",
+  "config.aura_saga.ai_provider_help": "El proveedor de LLM para AuraSaga. LLM principal usa la ruta principal con su failover configurado. Un proveedor elegido se usa sin failover. Un administrador también puede elegir el modelo en el menú del juego.",
+  "config.aura_saga.ai_provider_main": "LLM principal",
+  "config.aura_saga.ai_model": "Modelo del narrador (opcional)",
+  "config.aura_saga.ai_model_help": "Sustituye el modelo para AuraSaga. Vacío significa el modelo del proveedor.",
+  "config.aura_saga.ai_max_calls": "Llamadas al modelo por día",
+  "config.aura_saga.ai_max_calls_help": "Todas las llamadas al modelo de AuraSaga en un día. Después las historias siguen con su texto escrito hasta el día siguiente. Entre 0 y 100000; 0 desactiva el narrador con IA.",
+  "config.aura_saga.narrator_enabled": "Voz del narrador",
+  "config.aura_saga.narrator_help": "Permite que el texto de la historia se lea en voz alta con la salida de voz de AuraGo. Cada jugador activa la voz en los ajustes del juego.",
+  "config.aura_saga.narrator_cache": "Caché de narración (MB)",
+  "config.aura_saga.narrator_cache_help": "Las líneas habladas se guardan en el disco, así que una línea ya hablada no cuesta nada. Entre 0 y 5000; 0 no guarda nada.",
+  "config.aura_saga.narrator_cloud_chars": "Caracteres de voces en la nube por día",
+  "config.aura_saga.narrator_cloud_chars_help": "Una voz en la nube se detiene por hoy tras este número de caracteres. Las voces locales no tienen límite. Entre 0 y 5000000; 0 solo permite voces locales.",
   "config.refresh.load_error": "No se pudo cargar esta sección.",
   "config.refresh.retry": "Volver a intentar",
   "config.refresh.toggle_password": "Mostrar u ocultar contraseña",
```

```diff
diff --git a/ui/lang/config/common/fr.json b/ui/lang/config/common/fr.json
--- a/ui/lang/config/common/fr.json
+++ b/ui/lang/config/common/fr.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "L'agent ramène une demande plus longue à cette durée. Le réglage de la vidéo la plus longue s'applique aussi. Entre 15 et 3600.",
   "config.storymaker.agent_max_daily_jobs": "Tâches de l'agent par jour",
   "config.storymaker.agent_max_daily_jobs_help": "Nouveaux films et révisions depuis l'application et le chat, ainsi que les exports depuis le chat. Entre 1 et 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Aventures textuelles illustrées sur le bureau. Chaque histoire se joue sans modèle de langage. Avec un modèle, de courtes scènes s'écrivent entre les chapitres, les personnages répondent à la parole libre et davantage de phrases saisies sont comprises.",
+  "config.aura_saga.ai_enabled": "Conteur IA",
+  "config.aura_saga.ai_help": "Permet à AuraSaga d'appeler un modèle de langage. Désactivé signifie que les histoires n'utilisent que leur texte écrit.",
+  "config.aura_saga.ai_provider": "Fournisseur du conteur",
+  "config.aura_saga.ai_provider_help": "Le fournisseur LLM d'AuraSaga. LLM principal utilise la route principale avec son failover configuré. Un fournisseur choisi est utilisé sans failover. Un administrateur peut aussi choisir le modèle dans le menu du jeu.",
+  "config.aura_saga.ai_provider_main": "LLM principal",
+  "config.aura_saga.ai_model": "Modèle du conteur (facultatif)",
+  "config.aura_saga.ai_model_help": "Remplace le modèle d'AuraSaga. Vide signifie le modèle du fournisseur.",
+  "config.aura_saga.ai_max_calls": "Appels au modèle par jour",
+  "config.aura_saga.ai_max_calls_help": "Tous les appels au modèle d'AuraSaga en une journée. Ensuite, les histoires continuent avec leur texte écrit jusqu'au lendemain. Entre 0 et 100000 ; 0 désactive le conteur IA.",
+  "config.aura_saga.narrator_enabled": "Voix du narrateur",
+  "config.aura_saga.narrator_help": "Permet aux joueurs de faire lire le texte de l'histoire par la sortie vocale d'AuraGo. Chaque joueur active la voix dans les réglages du jeu.",
+  "config.aura_saga.narrator_cache": "Cache de narration (Mo)",
+  "config.aura_saga.narrator_cache_help": "Les lignes prononcées restent sur le disque : une ligne déjà prononcée ne coûte rien. Entre 0 et 5000 ; 0 ne garde rien.",
+  "config.aura_saga.narrator_cloud_chars": "Caractères de voix cloud par jour",
+  "config.aura_saga.narrator_cloud_chars_help": "Une voix cloud s'arrête pour la journée après ce nombre de caractères. Les voix locales n'ont pas de limite. Entre 0 et 5000000 ; 0 n'autorise que les voix locales.",
   "config.refresh.load_error": "Impossible de charger cette section.",
   "config.refresh.retry": "Réessayer",
   "config.refresh.toggle_password": "Afficher ou masquer le mot de passe",
```

```diff
diff --git a/ui/lang/config/common/hi.json b/ui/lang/config/common/hi.json
--- a/ui/lang/config/common/hi.json
+++ b/ui/lang/config/common/hi.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "एजेंट लंबे अनुरोध को इस अवधि तक छोटा करता है। सबसे लंबे वीडियो की सेटिंग भी लागू होती है। 15 से 3600 के बीच।",
   "config.storymaker.agent_max_daily_jobs": "प्रति दिन एजेंट जॉब",
   "config.storymaker.agent_max_daily_jobs_help": "ऐप और चैट से नई फ़िल्में और संशोधन, साथ ही चैट से एक्सपोर्ट। 1 से 1000 के बीच।",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "डेस्कटॉप पर चित्रों वाली टेक्स्ट एडवेंचर कहानियाँ। हर कहानी बिना भाषा मॉडल के खेली जा सकती है। मॉडल के साथ अध्यायों के बीच छोटे दृश्य लिखे जाते हैं, पात्र खुली बात का उत्तर देते हैं, और टाइप किए गए अधिक वाक्य समझे जाते हैं।",
+  "config.aura_saga.ai_enabled": "AI कथाकार",
+  "config.aura_saga.ai_help": "AuraSaga को भाषा मॉडल बुलाने देता है। बंद का अर्थ है कि कहानियाँ केवल अपने लिखे हुए पाठ से चलती हैं।",
+  "config.aura_saga.ai_provider": "कथाकार का प्रदाता",
+  "config.aura_saga.ai_provider_help": "AuraSaga के लिए LLM प्रदाता। मुख्य LLM अपने सेट किए गए failover के साथ मुख्य रूट का उपयोग करता है। चुना हुआ प्रदाता बिना failover के उपयोग होता है। व्यवस्थापक मॉडल को खेल के मेन्यू में भी चुन सकता है।",
+  "config.aura_saga.ai_provider_main": "मुख्य LLM",
+  "config.aura_saga.ai_model": "कथाकार का मॉडल (वैकल्पिक)",
+  "config.aura_saga.ai_model_help": "AuraSaga के लिए मॉडल बदलता है। ख़ाली का अर्थ है प्रदाता का मॉडल।",
+  "config.aura_saga.ai_max_calls": "प्रति दिन मॉडल कॉल",
+  "config.aura_saga.ai_max_calls_help": "एक दिन में AuraSaga के सभी मॉडल कॉल। उसके बाद कहानियाँ अगले दिन तक अपने लिखे हुए पाठ से चलती रहती हैं। 0 से 100000 तक; 0 AI कथाकार को बंद कर देता है।",
+  "config.aura_saga.narrator_enabled": "कथावाचक की आवाज़",
+  "config.aura_saga.narrator_help": "खिलाड़ियों को कहानी का पाठ AuraGo के वाक्-आउटपुट से सुनने देता है। हर खिलाड़ी आवाज़ को खेल की सेटिंग्स में स्वयं चालू करता है।",
+  "config.aura_saga.narrator_cache": "वाचन कैश (MB)",
+  "config.aura_saga.narrator_cache_help": "बोली गई पंक्तियाँ डिस्क पर रखी जाती हैं, इसलिए पहले बोली गई पंक्ति की कोई लागत नहीं होती। 0 से 5000 तक; 0 कुछ नहीं रखता।",
+  "config.aura_saga.narrator_cloud_chars": "प्रति दिन क्लाउड आवाज़ के अक्षर",
+  "config.aura_saga.narrator_cloud_chars_help": "क्लाउड आवाज़ इतने अक्षरों के बाद उस दिन के लिए रुक जाती है। लोकल आवाज़ों की कोई सीमा नहीं है। 0 से 5000000 तक; 0 केवल लोकल आवाज़ों की अनुमति देता है।",
   "config.refresh.load_error": "यह अनुभाग लोड नहीं हो सका।",
   "config.refresh.retry": "फिर कोशिश करें",
   "config.refresh.toggle_password": "पासवर्ड दिखाएँ या छिपाएँ",
```

```diff
diff --git a/ui/lang/config/common/it.json b/ui/lang/config/common/it.json
--- a/ui/lang/config/common/it.json
+++ b/ui/lang/config/common/it.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "L'agente riduce una richiesta più lunga a questa durata. Vale anche l'impostazione del video più lungo. Tra 15 e 3600.",
   "config.storymaker.agent_max_daily_jobs": "Processi dell'agente al giorno",
   "config.storymaker.agent_max_daily_jobs_help": "Nuovi film e revisioni dall'app e dalla chat, più le esportazioni dalla chat. Tra 1 e 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Avventure testuali illustrate sul desktop. Ogni storia si gioca senza un modello linguistico. Con un modello vengono scritte brevi scene tra i capitoli, i personaggi rispondono al discorso libero e vengono capite più frasi digitate.",
+  "config.aura_saga.ai_enabled": "Narratore IA",
+  "config.aura_saga.ai_help": "Permette ad AuraSaga di chiamare un modello linguistico. Disattivato significa che le storie usano solo il loro testo scritto.",
+  "config.aura_saga.ai_provider": "Provider del narratore",
+  "config.aura_saga.ai_provider_help": "Il provider LLM per AuraSaga. LLM principale usa il percorso principale con il failover configurato. Un provider scelto viene usato senza failover. Un amministratore può scegliere il modello anche nel menu del gioco.",
+  "config.aura_saga.ai_provider_main": "LLM principale",
+  "config.aura_saga.ai_model": "Modello del narratore (facoltativo)",
+  "config.aura_saga.ai_model_help": "Sostituisce il modello per AuraSaga. Vuoto significa il modello del provider.",
+  "config.aura_saga.ai_max_calls": "Chiamate al modello al giorno",
+  "config.aura_saga.ai_max_calls_help": "Tutte le chiamate al modello di AuraSaga in un giorno. Poi le storie proseguono con il loro testo scritto fino al giorno dopo. Tra 0 e 100000; 0 disattiva il narratore IA.",
+  "config.aura_saga.narrator_enabled": "Voce del narratore",
+  "config.aura_saga.narrator_help": "Permette ai giocatori di farsi leggere il testo della storia con l'uscita vocale di AuraGo. Ogni giocatore attiva la voce nelle impostazioni del gioco.",
+  "config.aura_saga.narrator_cache": "Cache della narrazione (MB)",
+  "config.aura_saga.narrator_cache_help": "Le righe pronunciate restano sul disco, così una riga già pronunciata non costa nulla. Tra 0 e 5000; 0 non conserva nulla.",
+  "config.aura_saga.narrator_cloud_chars": "Caratteri delle voci cloud al giorno",
+  "config.aura_saga.narrator_cloud_chars_help": "Una voce cloud si ferma per la giornata dopo questo numero di caratteri. Le voci locali non hanno limiti. Tra 0 e 5000000; 0 consente solo le voci locali.",
   "config.refresh.load_error": "Impossibile caricare questa sezione.",
   "config.refresh.retry": "Riprova",
   "config.refresh.toggle_password": "Mostra o nascondi password",
```

```diff
diff --git a/ui/lang/config/common/ja.json b/ui/lang/config/common/ja.json
--- a/ui/lang/config/common/ja.json
+++ b/ui/lang/config/common/ja.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "これより長い依頼はこの長さに短縮します。動画の最大長の設定も適用されます。15〜3600。",
   "config.storymaker.agent_max_daily_jobs": "1 日あたりのエージェントジョブ",
   "config.storymaker.agent_max_daily_jobs_help": "アプリとチャットからの新規作品と修正、およびチャットからの書き出しです。1〜1000。",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "デスクトップで遊ぶ挿絵つきのテキストアドベンチャーです。どの物語も言語モデルなしで遊べます。モデルがあると、章のあいだに短い場面が書かれ、人物が自由な言葉に答え、入力した文がより多く通じます。",
+  "config.aura_saga.ai_enabled": "AIの語り手",
+  "config.aura_saga.ai_help": "AuraSaga が言語モデルを呼び出せるようにします。オフにすると、物語は書かれた文章だけで進みます。",
+  "config.aura_saga.ai_provider": "語り手のプロバイダー",
+  "config.aura_saga.ai_provider_help": "AuraSaga の LLM プロバイダーです。メイン LLM は設定済みのフェイルオーバーを含むメインルートを使います。選んだプロバイダーはフェイルオーバーなしで使われます。管理者はゲームのメニューでもモデルを選べます。",
+  "config.aura_saga.ai_provider_main": "メイン LLM",
+  "config.aura_saga.ai_model": "語り手のモデル (任意)",
+  "config.aura_saga.ai_model_help": "AuraSaga のモデルを置き換えます。空欄ならプロバイダーのモデルを使います。",
+  "config.aura_saga.ai_max_calls": "1 日あたりのモデル呼び出し",
+  "config.aura_saga.ai_max_calls_help": "AuraSaga の 1 日のモデル呼び出しの合計です。上限に達すると、物語は翌日まで書かれた文章だけで続きます。0〜100000。0 は AI の語り手をオフにします。",
+  "config.aura_saga.narrator_enabled": "朗読",
+  "config.aura_saga.narrator_help": "物語の文章を AuraGo の音声出力で読み上げられるようにします。音声は各プレイヤーがゲームの設定でオンにします。",
+  "config.aura_saga.narrator_cache": "朗読のキャッシュ (MB)",
+  "config.aura_saga.narrator_cache_help": "読み上げた行はディスクに保存されるので、一度読み上げた行に費用はかかりません。0〜5000。0 は何も保存しません。",
+  "config.aura_saga.narrator_cloud_chars": "1 日のクラウド音声の文字数",
+  "config.aura_saga.narrator_cloud_chars_help": "クラウド音声はこの文字数に達すると、その日は停止します。ローカル音声に上限はありません。0〜5000000。0 はローカル音声だけを許可します。",
   "config.refresh.load_error": "このセクションを読み込めませんでした。",
   "config.refresh.retry": "再試行",
   "config.refresh.toggle_password": "パスワードを表示または非表示",
```

```diff
diff --git a/ui/lang/config/common/nl.json b/ui/lang/config/common/nl.json
--- a/ui/lang/config/common/nl.json
+++ b/ui/lang/config/common/nl.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "De agent kort een langer verzoek in tot deze lengte. De instelling voor de langste video geldt ook. Tussen 15 en 3600.",
   "config.storymaker.agent_max_daily_jobs": "Agenttaken per dag",
   "config.storymaker.agent_max_daily_jobs_help": "Nieuwe films en herzieningen vanuit de app en de chat, plus exports vanuit de chat. Tussen 1 en 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Geïllustreerde tekstavonturen op het bureaublad. Elk verhaal is te spelen zonder taalmodel. Met een model worden korte scènes tussen de hoofdstukken geschreven, antwoorden personen op vrije woorden en worden meer getypte zinnen begrepen.",
+  "config.aura_saga.ai_enabled": "AI-verteller",
+  "config.aura_saga.ai_help": "Laat AuraSaga een taalmodel aanroepen. Uit betekent dat de verhalen alleen hun geschreven tekst gebruiken.",
+  "config.aura_saga.ai_provider": "Provider van de verteller",
+  "config.aura_saga.ai_provider_help": "De LLM-provider voor AuraSaga. Hoofd-LLM gebruikt de hoofdroute met de ingestelde failover. Een gekozen provider wordt zonder failover gebruikt. Een beheerder kan het model ook in het spelmenu kiezen.",
+  "config.aura_saga.ai_provider_main": "Hoofd-LLM",
+  "config.aura_saga.ai_model": "Model van de verteller (optioneel)",
+  "config.aura_saga.ai_model_help": "Vervangt het model voor AuraSaga. Leeg betekent het model van de provider.",
+  "config.aura_saga.ai_max_calls": "Modelaanroepen per dag",
+  "config.aura_saga.ai_max_calls_help": "Alle modelaanroepen van AuraSaga op één dag. Daarna gaan de verhalen tot de volgende dag verder met hun geschreven tekst. Tussen 0 en 100000; 0 zet de AI-verteller uit.",
+  "config.aura_saga.narrator_enabled": "Vertelstem",
+  "config.aura_saga.narrator_help": "Laat spelers de verhaaltekst voorlezen met de spraakuitvoer van AuraGo. Elke speler zet de stem zelf aan in de spelinstellingen.",
+  "config.aura_saga.narrator_cache": "Cache voor voorlezen (MB)",
+  "config.aura_saga.narrator_cache_help": "Gesproken regels blijven op de schijf staan, zodat een regel die al is gesproken niets kost. Tussen 0 en 5000; 0 bewaart niets.",
+  "config.aura_saga.narrator_cloud_chars": "Tekens voor cloudstemmen per dag",
+  "config.aura_saga.narrator_cloud_chars_help": "Een cloudstem stopt voor die dag na dit aantal tekens. Lokale stemmen hebben geen limiet. Tussen 0 en 5000000; 0 staat alleen lokale stemmen toe.",
   "config.refresh.load_error": "Dit onderdeel kon niet worden geladen.",
   "config.refresh.retry": "Opnieuw proberen",
   "config.refresh.toggle_password": "Wachtwoord tonen of verbergen",
```

```diff
diff --git a/ui/lang/config/common/no.json b/ui/lang/config/common/no.json
--- a/ui/lang/config/common/no.json
+++ b/ui/lang/config/common/no.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "Agenten korter ned en lengre forespørsel til denne lengden. Innstillingen for lengste video gjelder også. Mellom 15 og 3600.",
   "config.storymaker.agent_max_daily_jobs": "Agentjobber per dag",
   "config.storymaker.agent_max_daily_jobs_help": "Nye filmer og revisjoner fra appen og chatten, pluss eksporter fra chatten. Mellom 1 og 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Illustrerte teksteventyr på skrivebordet. Hver historie kan spilles uten en språkmodell. Med en modell skrives korte scener mellom kapitlene, personer svarer på fri tale, og flere skrevne setninger blir forstått.",
+  "config.aura_saga.ai_enabled": "KI-forteller",
+  "config.aura_saga.ai_help": "Lar AuraSaga kalle en språkmodell. Av betyr at historiene bare bruker sin skrevne tekst.",
+  "config.aura_saga.ai_provider": "Fortellerens leverandør",
+  "config.aura_saga.ai_provider_help": "LLM-leverandøren for AuraSaga. Hoved-LLM bruker hovedruten med den oppsatte failoveren. En valgt leverandør brukes uten failover. En administrator kan også velge modellen i spillets meny.",
+  "config.aura_saga.ai_provider_main": "Hoved-LLM",
+  "config.aura_saga.ai_model": "Fortellerens modell (valgfritt)",
+  "config.aura_saga.ai_model_help": "Erstatter modellen for AuraSaga. Tom betyr leverandørens modell.",
+  "config.aura_saga.ai_max_calls": "Modellkall per dag",
+  "config.aura_saga.ai_max_calls_help": "Alle modellkall fra AuraSaga på én dag. Deretter fortsetter historiene med sin skrevne tekst til neste dag. Mellom 0 og 100000; 0 slår av KI-fortelleren.",
+  "config.aura_saga.narrator_enabled": "Fortellerstemme",
+  "config.aura_saga.narrator_help": "Lar spillere få historieteksten lest opp med AuraGos taleutgang. Hver spiller slår på stemmen selv i spillets innstillinger.",
+  "config.aura_saga.narrator_cache": "Hurtigbuffer for opplesning (MB)",
+  "config.aura_saga.narrator_cache_help": "Oppleste linjer lagres på disken, så en linje som er lest opp før, koster ingenting. Mellom 0 og 5000; 0 lagrer ingenting.",
+  "config.aura_saga.narrator_cloud_chars": "Tegn for skytjenestestemmer per dag",
+  "config.aura_saga.narrator_cloud_chars_help": "En skytjenestestemme stopper for resten av dagen etter dette antallet tegn. Lokale stemmer har ingen grense. Mellom 0 og 5000000; 0 tillater bare lokale stemmer.",
   "config.refresh.load_error": "Denne delen kunne ikke lastes inn.",
   "config.refresh.retry": "Prøv igjen",
   "config.refresh.toggle_password": "Vis eller skjul passord",
```

```diff
diff --git a/ui/lang/config/common/pl.json b/ui/lang/config/common/pl.json
--- a/ui/lang/config/common/pl.json
+++ b/ui/lang/config/common/pl.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "Agent skraca dłuższe polecenie do tej długości. Obowiązuje też ustawienie najdłuższego wideo. Od 15 do 3600.",
   "config.storymaker.agent_max_daily_jobs": "Zadania agenta dziennie",
   "config.storymaker.agent_max_daily_jobs_help": "Nowe filmy i poprawki z aplikacji i czatu oraz eksporty z czatu. Od 1 do 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Ilustrowane przygody tekstowe na pulpicie. W każdą historię można grać bez modelu językowego. Z modelem między rozdziałami powstają krótkie sceny, postacie odpowiadają na swobodną mowę, a gra rozumie więcej wpisanych zdań.",
+  "config.aura_saga.ai_enabled": "Narracja AI",
+  "config.aura_saga.ai_help": "Pozwala AuraSaga wywoływać model językowy. Wyłączone oznacza, że historie korzystają tylko ze swojego napisanego tekstu.",
+  "config.aura_saga.ai_provider": "Dostawca narracji",
+  "config.aura_saga.ai_provider_help": "Dostawca LLM dla AuraSaga. Główny LLM używa głównej trasy ze skonfigurowanym failoverem. Wybrany dostawca jest używany bez failovera. Administrator może wybrać model także w menu gry.",
+  "config.aura_saga.ai_provider_main": "Główny LLM",
+  "config.aura_saga.ai_model": "Model narracji (opcjonalnie)",
+  "config.aura_saga.ai_model_help": "Zastępuje model dla AuraSaga. Puste pole oznacza model dostawcy.",
+  "config.aura_saga.ai_max_calls": "Wywołania modelu na dzień",
+  "config.aura_saga.ai_max_calls_help": "Wszystkie wywołania modelu z AuraSaga w ciągu jednego dnia. Potem historie do następnego dnia toczą się dalej ze swoim napisanym tekstem. Od 0 do 100000; 0 wyłącza narrację AI.",
+  "config.aura_saga.narrator_enabled": "Głos narratora",
+  "config.aura_saga.narrator_help": "Pozwala graczom słuchać tekstu historii czytanego przez wyjście głosowe AuraGo. Każdy gracz sam włącza głos w ustawieniach gry.",
+  "config.aura_saga.narrator_cache": "Pamięć podręczna narracji (MB)",
+  "config.aura_saga.narrator_cache_help": "Wypowiedziane wiersze zostają na dysku, więc wiersz wypowiedziany wcześniej nic nie kosztuje. Od 0 do 5000; 0 nie przechowuje niczego.",
+  "config.aura_saga.narrator_cloud_chars": "Znaki głosów w chmurze na dzień",
+  "config.aura_saga.narrator_cloud_chars_help": "Głos w chmurze zatrzymuje się na resztę dnia po tej liczbie znaków. Głosy lokalne nie mają limitu. Od 0 do 5000000; 0 dopuszcza tylko głosy lokalne.",
   "config.refresh.load_error": "Nie udało się załadować tej sekcji.",
   "config.refresh.retry": "Spróbuj ponownie",
   "config.refresh.toggle_password": "Pokaż lub ukryj hasło",
```

```diff
diff --git a/ui/lang/config/common/pt.json b/ui/lang/config/common/pt.json
--- a/ui/lang/config/common/pt.json
+++ b/ui/lang/config/common/pt.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "O agente encurta um pedido mais longo para esta duração. A configuração do vídeo mais longo também se aplica. Entre 15 e 3600.",
   "config.storymaker.agent_max_daily_jobs": "Tarefas do agente por dia",
   "config.storymaker.agent_max_daily_jobs_help": "Filmes novos e revisões do aplicativo e do chat, além de exportações do chat. Entre 1 e 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Aventuras de texto ilustradas no ambiente de trabalho. Cada história joga-se sem um modelo de linguagem. Com um modelo, escrevem-se cenas curtas entre os capítulos, as personagens respondem à fala livre e mais frases escritas são compreendidas.",
+  "config.aura_saga.ai_enabled": "Narrador com IA",
+  "config.aura_saga.ai_help": "Permite ao AuraSaga chamar um modelo de linguagem. Desligado significa que as histórias usam apenas o seu texto escrito.",
+  "config.aura_saga.ai_provider": "Provedor do narrador",
+  "config.aura_saga.ai_provider_help": "O provedor de LLM para o AuraSaga. LLM principal usa a rota principal com o failover configurado. Um provedor escolhido é usado sem failover. Um administrador também pode escolher o modelo no menu do jogo.",
+  "config.aura_saga.ai_provider_main": "LLM principal",
+  "config.aura_saga.ai_model": "Modelo do narrador (opcional)",
+  "config.aura_saga.ai_model_help": "Substitui o modelo do AuraSaga. Vazio significa o modelo do provedor.",
+  "config.aura_saga.ai_max_calls": "Chamadas ao modelo por dia",
+  "config.aura_saga.ai_max_calls_help": "Todas as chamadas ao modelo do AuraSaga num dia. Depois disso, as histórias continuam com o seu texto escrito até ao dia seguinte. Entre 0 e 100000; 0 desliga o narrador com IA.",
+  "config.aura_saga.narrator_enabled": "Voz do narrador",
+  "config.aura_saga.narrator_help": "Permite aos jogadores ouvir o texto da história lido pela saída de voz do AuraGo. Cada jogador liga a voz nas definições do jogo.",
+  "config.aura_saga.narrator_cache": "Cache de narração (MB)",
+  "config.aura_saga.narrator_cache_help": "As linhas faladas ficam no disco, pelo que uma linha já falada não custa nada. Entre 0 e 5000; 0 não guarda nada.",
+  "config.aura_saga.narrator_cloud_chars": "Caracteres de vozes na nuvem por dia",
+  "config.aura_saga.narrator_cloud_chars_help": "Uma voz na nuvem para durante o dia depois deste número de caracteres. As vozes locais não têm limite. Entre 0 e 5000000; 0 só permite vozes locais.",
   "config.refresh.load_error": "Não foi possível carregar esta seção.",
   "config.refresh.retry": "Tentar novamente",
   "config.refresh.toggle_password": "Mostrar ou ocultar palavra-passe",
```

```diff
diff --git a/ui/lang/config/common/sv.json b/ui/lang/config/common/sv.json
--- a/ui/lang/config/common/sv.json
+++ b/ui/lang/config/common/sv.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "Agenten kortar en längre begäran till den här längden. Inställningen för längsta video gäller också. Mellan 15 och 3600.",
   "config.storymaker.agent_max_daily_jobs": "Agentjobb per dag",
   "config.storymaker.agent_max_daily_jobs_help": "Nya filmer och revideringar från appen och chatten, plus exporter från chatten. Mellan 1 och 1000.",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "Illustrerade textäventyr på skrivbordet. Varje berättelse går att spela utan språkmodell. Med en modell skrivs korta scener mellan kapitlen, personer svarar på fritt tal och fler skrivna meningar förstås.",
+  "config.aura_saga.ai_enabled": "AI-berättare",
+  "config.aura_saga.ai_help": "Låter AuraSaga anropa en språkmodell. Av betyder att berättelserna bara använder sin skrivna text.",
+  "config.aura_saga.ai_provider": "Berättarens leverantör",
+  "config.aura_saga.ai_provider_help": "LLM-leverantören för AuraSaga. Huvud-LLM använder huvudrutten med dess inställda failover. En vald leverantör används utan failover. En administratör kan också välja modellen i spelets meny.",
+  "config.aura_saga.ai_provider_main": "Huvud-LLM",
+  "config.aura_saga.ai_model": "Berättarens modell (valfritt)",
+  "config.aura_saga.ai_model_help": "Ersätter modellen för AuraSaga. Tomt betyder leverantörens modell.",
+  "config.aura_saga.ai_max_calls": "Modellanrop per dag",
+  "config.aura_saga.ai_max_calls_help": "Alla modellanrop från AuraSaga under en dag. Därefter fortsätter berättelserna med sin skrivna text till nästa dag. Mellan 0 och 100000; 0 stänger av AI-berättaren.",
+  "config.aura_saga.narrator_enabled": "Berättarröst",
+  "config.aura_saga.narrator_help": "Låter spelare få berättelsens text uppläst med AuraGos talutmatning. Varje spelare slår själv på rösten i spelets inställningar.",
+  "config.aura_saga.narrator_cache": "Cache för uppläsning (MB)",
+  "config.aura_saga.narrator_cache_help": "Upplästa rader sparas på disken, så en rad som redan lästs upp kostar ingenting. Mellan 0 och 5000; 0 sparar ingenting.",
+  "config.aura_saga.narrator_cloud_chars": "Tecken för molnröster per dag",
+  "config.aura_saga.narrator_cloud_chars_help": "En molnröst stannar för resten av dagen efter så här många tecken. Lokala röster har ingen gräns. Mellan 0 och 5000000; 0 tillåter bara lokala röster.",
   "config.refresh.load_error": "Det gick inte att läsa in det här avsnittet.",
   "config.refresh.retry": "Försök igen",
   "config.refresh.toggle_password": "Visa eller dölj lösenord",
```

```diff
diff --git a/ui/lang/config/common/zh.json b/ui/lang/config/common/zh.json
--- a/ui/lang/config/common/zh.json
+++ b/ui/lang/config/common/zh.json
@@ -89,6 +89,23 @@
   "config.storymaker.agent_max_length_help": "智能体会把更长的请求缩短到此时长。最长视频设置同样适用。范围 15 到 3600。",
   "config.storymaker.agent_max_daily_jobs": "每天的智能体任务数",
   "config.storymaker.agent_max_daily_jobs_help": "来自应用和聊天的新影片与修改，以及来自聊天的导出。范围 1 到 1000。",
+  "config.aura_saga.title": "AuraSaga",
+  "config.aura_saga.help": "桌面上的插图文字冒险。每个故事不用语言模型也能玩。有了模型，章节之间会写出短场景，人物会回应自由的话语，也能听懂更多输入的句子。",
+  "config.aura_saga.ai_enabled": "AI 讲述者",
+  "config.aura_saga.ai_help": "允许 AuraSaga 调用语言模型。关闭后，故事只使用写好的文本。",
+  "config.aura_saga.ai_provider": "讲述者提供商",
+  "config.aura_saga.ai_provider_help": "AuraSaga 使用的 LLM 提供商。主 LLM 使用主路由及其已配置的故障转移。选定的提供商不带故障转移。管理员也可以在游戏菜单中选择模型。",
+  "config.aura_saga.ai_provider_main": "主 LLM",
+  "config.aura_saga.ai_model": "讲述者模型（可选）",
+  "config.aura_saga.ai_model_help": "替换 AuraSaga 使用的模型。留空表示使用提供商的模型。",
+  "config.aura_saga.ai_max_calls": "每天的模型调用次数",
+  "config.aura_saga.ai_max_calls_help": "AuraSaga 一天内的全部模型调用。用完后，故事在第二天之前只用写好的文本继续。范围 0 到 100000；0 表示关闭 AI 讲述者。",
+  "config.aura_saga.narrator_enabled": "旁白朗读",
+  "config.aura_saga.narrator_help": "允许玩家用 AuraGo 的语音输出朗读故事文本。每位玩家在游戏设置中自行开启语音。",
+  "config.aura_saga.narrator_cache": "朗读缓存（MB）",
+  "config.aura_saga.narrator_cache_help": "朗读过的句子保存在磁盘上，再次朗读不产生费用。范围 0 到 5000；0 表示不保存。",
+  "config.aura_saga.narrator_cloud_chars": "每天的云端语音字符数",
+  "config.aura_saga.narrator_cloud_chars_help": "云端语音达到此字符数后当天停止。本地语音没有上限。范围 0 到 5000000；0 表示只允许本地语音。",
   "config.refresh.load_error": "无法加载此部分。",
   "config.refresh.retry": "重试",
   "config.refresh.toggle_password": "显示或隐藏密码",
```

```diff
diff --git a/ui/lang/meta.json b/ui/lang/meta.json
--- a/ui/lang/meta.json
+++ b/ui/lang/meta.json
@@ -166,6 +166,10 @@
     "provider_ref": true,
     "empty_label_key": "config.storymaker.agent_provider_main"
   },
+  "help.aura_saga.ai.provider": {
+    "provider_ref": true,
+    "empty_label_key": "config.aura_saga.ai_provider_main"
+  },
   "help.video_studio.plan.agent_provider": {
     "provider_ref": true,
     "empty_label_key": "config.video_studio.plan_agent_provider_main"
```

- [ ] **Step 5: Run the new guards and the neighbours they share files with**

The plain pattern `ConfigStorymaker` would also start a browser test; the pattern above names the two static tests only.

Run: `go test ./ui -run "(?i)(ConfigAuraSaga|ConfigStorymaker(BlockIsWired|Translations)|TestConfigI18n)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 6: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/config_aura_saga_test.go ui/cfg/virtual_desktop.js ui/lang/meta.json ui/lang/config/common/cs.json ui/lang/config/common/da.json ui/lang/config/common/de.json ui/lang/config/common/el.json ui/lang/config/common/en.json ui/lang/config/common/es.json ui/lang/config/common/fr.json ui/lang/config/common/hi.json ui/lang/config/common/it.json ui/lang/config/common/ja.json ui/lang/config/common/nl.json ui/lang/config/common/no.json ui/lang/config/common/pl.json ui/lang/config/common/pt.json ui/lang/config/common/sv.json ui/lang/config/common/zh.json
git diff --cached --name-only
git commit -m "feat(aura-saga): AuraSaga block on the Virtual Desktop config page" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/config_aura_saga_test.go ui/cfg/virtual_desktop.js ui/lang/meta.json ui/lang/config/common/cs.json ui/lang/config/common/da.json ui/lang/config/common/de.json ui/lang/config/common/el.json ui/lang/config/common/en.json ui/lang/config/common/es.json ui/lang/config/common/fr.json ui/lang/config/common/hi.json ui/lang/config/common/it.json ui/lang/config/common/ja.json ui/lang/config/common/nl.json ui/lang/config/common/no.json ui/lang/config/common/pl.json ui/lang/config/common/pt.json ui/lang/config/common/sv.json ui/lang/config/common/zh.json
```
