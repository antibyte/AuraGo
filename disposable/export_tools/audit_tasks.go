package main

import "encoding/json"

// These requests describe the runtime's operation and ownership semantics in
// both corpus languages. Arguments remain the curated sparse fixture values.
func auditTrainingTask(tool, operation, language string, arguments map[string]interface{}) string {
	phrases := map[string][2]string{
		"wasbas/check":              {"Prüfe mein BASIC-Programm in WasBas auf Syntaxfehler.", "Check my BASIC program for syntax errors in WasBas."},
		"wasbas/docs":               {"Erkläre mir die angegebene BASIC-Funktion anhand der WasBas-Hilfe.", "Look up this BASIC function in the WasBas reference."},
		"wasbas/open":               {"Öffne die angegebene BASIC-Datei in WasBas auf dem Desktop.", "Open the specified BASIC file in WasBas on the desktop."},
		"wasbas/run":                {"Führe das BASIC-Programm mit WasBas aus und zeige die Ausgabe.", "Run this BASIC program with WasBas and show its output."},
		"wasbas/save":               {"Speichere dieses BASIC-Programm unter dem angegebenen WasBas-Pfad.", "Save this BASIC program to the given WasBas path."},
		"forma_model/reference":     {"Zeige mir die Sprachreferenz für die 3D-Modellierung mit Forma.", "Show me the Forma language reference for 3D modelling."},
		"forma_model/list":          {"Suche in meiner Forma-Bibliothek nach passenden Modellen.", "Find matching models in my Forma library."},
		"forma_model/create":        {"Erstelle mit Forma ein neues Modell aus diesem Entwurf.", "Create a new Forma model from this design."},
		"forma_model/inspect":       {"Prüfe die Geometrie dieses Forma-Modells und nenne mir die Abmessungen.", "Inspect this Forma model's geometry and report its dimensions."},
		"forma_model/read":          {"Lies den Quelltext dieser Modellversion aus meiner Forma-Bibliothek.", "Read the source of this model revision from my Forma library."},
		"forma_model/revise":        {"Speichere diese Änderung als neue Version meines Forma-Modells.", "Save this change as a new revision of my Forma model."},
		"forma_model/export":        {"Exportiere diese Version meines Forma-Modells im angegebenen Format.", "Export this revision of my Forma model in the requested format."},
		"ecalc/search":              {"Suche passende Elektronikrechner im ECalc-Katalog.", "Search the ECalc catalog for matching electronics calculators."},
		"ecalc/describe":            {"Zeige Variablen, Einheiten und lösbare Eingabekombinationen dieses ECalc-Rechners.", "Describe this ECalc calculator's variables, units and solvable input sets."},
		"ecalc/calculate":           {"Berechne die fehlenden Größen mit ECalc aus diesen Werten mit Einheiten.", "Calculate the missing quantities with ECalc from these values with units."},
		"ecalc/open":                {"Öffne diesen Rechner mit den angegebenen Werten in der ECalc-Desktop-App.", "Open this calculator with the supplied values in the ECalc desktop app."},
		"co_agent/spawn":            {"Starte für diese Sitzung einen Co-Agenten für die angegebene Teilaufgabe.", "Start a co-agent for this session to perform the supplied subtask."},
		"co_agent/spawn_specialist": {"Starte für diese Sitzung den angegebenen Spezialisten für die Teilaufgabe.", "Start the specified specialist for this session to perform the subtask."},
		"co_agent/list":             {"Zeige die Co-Agenten dieser Sitzung und ihren Status.", "List the co-agents owned by this session and their status."},
		"co_agent/get_result":       {"Warte kurz auf den angegebenen Co-Agenten dieser Sitzung und hole sein Ergebnis oder seinen Status.", "Wait briefly for the specified co-agent owned by this session and retrieve its result or status."},
		"co_agent/stop":             {"Ich möchte den angegebenen Co-Agenten dieser Sitzung ausdrücklich abbrechen.", "I explicitly request cancellation of the specified co-agent owned by this session."},
		"co_agent/stop_all":         {"Ich möchte alle laufenden und wartenden Co-Agenten dieser Sitzung ausdrücklich abbrechen.", "I explicitly request cancellation of all running and queued co-agents owned by this session."},
	}
	index := 1
	if language == "de" {
		index = 0
	}
	args, _ := json.Marshal(arguments)
	return phrases[tool+"/"+operation][index] + " " + string(args)
}
