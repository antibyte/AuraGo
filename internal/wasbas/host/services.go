// Package host's service table is the single ABI definition for platform calls.
package host

// Service describes one wb_host function. Argument names starting with ? are
// optional strings, # denotes an integer handle. Jobs always return handles.
type Service struct {
	Basic, Name, Capability, English, German string
	Args                                     []string
	Result                                   ValType
	Job                                      bool
}

const FirstService = 265

var Services = []Service{
	{"HostCan", "host_can", "", "Checks availability for the current run.", "Prüft die Verfügbarkeit für diesen Lauf.", []string{"capability"}, VI32, false},
	{"HostMode", "host_mode", "", "Returns aurago, html, backend or offline.", "Liefert aurago, html, backend oder offline.", []string{}, VStr, false},
	{"HostVersion", "host_version", "", "Returns the host protocol version.", "Liefert die Version des Hostprotokolls.", []string{}, VStr, false},
	{"HostState", "host_state", "", "Reads pending, done, error or closed.", "Liest den Status pending, done, error oder closed.", []string{"#handle"}, VStr, false},
	{"HostResult", "host_result", "", "Reads the completed result as text.", "Liest das fertige Ergebnis als Text.", []string{"#handle"}, VStr, false},
	{"HostError", "host_error", "", "Reads the error code of a failed job.", "Liest den Fehlercode eines Auftrags.", []string{"#handle"}, VStr, false},
	{"HostClose", "host_close", "", "Cancels a pending job or releases its result.", "Bricht einen Auftrag ab oder gibt sein Ergebnis frei.", []string{"#handle"}, 0, false},
	{"AgentAsk", "agent_ask", "agent", "Asks the project agent or configured model.", "Fragt den Projektagenten oder das konfigurierte Modell.", []string{"prompt"}, VI32, true},
	{"Decide", "decide", "decisions", "Evaluates JSON questions and options.", "Wertet Fragen und Optionen im JSON-Format aus.", []string{"request"}, VI32, true},
	{"FileRead", "file_read", "files.read", "Reads a UTF-8 project file.", "Liest eine UTF-8-Projektdatei.", []string{"path"}, VI32, true},
	{"FileWrite", "file_write", "files.write", "Atomically writes UTF-8 text.", "Schreibt UTF-8-Text atomar.", []string{"path", "text"}, VI32, true},
	{"FileAppend", "file_append", "files.write", "Appends UTF-8 text.", "Hängt UTF-8-Text an.", []string{"path", "text"}, VI32, true},
	{"FileExists", "file_exists", "files.read", "Checks whether a project file exists.", "Prüft, ob eine Projektdatei existiert.", []string{"path"}, VI32, true},
	{"FileList", "file_list", "files.read", "Lists entries in a project folder.", "Listet Einträge eines Projektordners auf.", []string{"?path"}, VI32, true},
	{"FileDelete", "file_delete", "files.delete", "Deletes one data file.", "Löscht eine Datendatei.", []string{"path"}, VI32, true},
	{"FolderCreate", "folder_create", "files.write", "Creates a folder below data.", "Erstellt einen Ordner unter data.", []string{"path"}, VI32, true},
	{"FileReadBytes", "file_read_bytes", "files.read", "Reads file bytes as Base64.", "Liest Dateibytes als Base64.", []string{"path"}, VI32, true},
	{"FileWriteBytes", "file_write_bytes", "files.write", "Writes Base64-encoded bytes.", "Schreibt Base64-kodierte Bytes.", []string{"path", "base64"}, VI32, true},
	{"DbOpen", "db_open", "database.open", "Opens a named SQLite database and applies declared tables.", "Öffnet eine benannte SQLite-Datenbank und legt deklarierte Tabellen an.", []string{"database"}, VI32, true},
	{"DbClose", "db_close", "database.open", "Releases a database after use.", "Gibt eine Datenbank nach der Nutzung frei.", []string{"database"}, VI32, true},
	{"DbCreateTable", "db_create_table", "database.create", "Creates a table with a JSON column definition.", "Erstellt eine Tabelle mit JSON-Spaltendefinition.", []string{"database", "table", "columns"}, VI32, true},
	{"DbInsert", "db_insert", "database.insert", "Inserts a JSON object.", "Fügt ein JSON-Objekt ein.", []string{"database", "table", "row"}, VI32, true},
	{"DbSelect", "db_select", "database.read", "Selects rows matching a JSON filter.", "Liest Datensätze mit einem JSON-Filter.", []string{"database", "table", "?filter"}, VI32, true},
	{"DbUpdate", "db_update", "database.update", "Updates matching rows. A filter is required.", "Ändert passende Datensätze mit Pflichtfilter.", []string{"database", "table", "changes", "filter"}, VI32, true},
	{"DbDelete", "db_delete", "database.delete", "Deletes matching rows. A filter is required.", "Löscht passende Datensätze mit Pflichtfilter.", []string{"database", "table", "filter"}, VI32, true},
	{"DbQuery", "db_query", "database.named_queries", "Runs a named SELECT with bound parameters.", "Führt eine benannte Abfrage mit gebundenen Parametern aus.", []string{"database", "query", "?params"}, VI32, true},
	{"DocxCreate", "docx_create", "docx", "Creates a Writer document in data.", "Erstellt ein Writer-Dokument in data.", []string{"path", "document"}, VI32, true},
	{"XlsxCreate", "xlsx_create", "xlsx", "Creates a workbook in data.", "Erstellt eine Arbeitsmappe in data.", []string{"path", "workbook"}, VI32, true},
	{"PdfCreate", "pdf_create", "pdf", "Creates an offline PDF in data.", "Erstellt eine PDF-Datei ohne externe Inhalte in data.", []string{"path", "document"}, VI32, true},
	{"ServerCall", "server_call", "server", "Calls a declared BASIC action with JSON.", "Ruft eine deklarierte BASIC-Aktion mit JSON auf.", []string{"action", "?payload"}, VI32, true},
	{"ServerUser", "server_user", "", "Returns the current user name.", "Liefert den aktuellen Benutzernamen.", []string{}, VStr, false},
	{"ServerRole", "server_role", "", "Returns the authenticated role.", "Liefert die aktuelle Rolle.", []string{}, VStr, false},
	{"ServiceRequest", "service_request", "network.https", "Calls a configured HTTPS service.", "Ruft einen konfigurierten HTTPS-Dienst auf.", []string{"service", "?body"}, VI32, true},
	{"ServiceSocketOpen", "service_socket_open", "network.wss", "Opens a configured secure WebSocket.", "Öffnet einen konfigurierten sicheren WebSocket.", []string{"service"}, VI32, true},
	{"ServiceSocketSend", "service_socket_send", "network.wss", "Sends text to a service socket.", "Sendet Text an einen Dienst.", []string{"service", "message"}, VI32, true},
	{"ServiceSocketReceive", "service_socket_receive", "network.wss", "Polls the next service message.", "Liest die nächste Nachricht eines Dienstes.", []string{"service"}, VI32, true},
	{"ServiceSocketClose", "service_socket_close", "network.wss", "Closes the service socket.", "Schließt die Verbindung zum Dienst.", []string{"service"}, VI32, true},
	{"ChannelOpen", "channel_open", "channels", "Joins an authorized room.", "Betritt einen freigegebenen Raum.", []string{"room"}, VI32, true},
	{"ChannelSend", "channel_send", "channels", "Sends a message to the room handler.", "Sendet eine Nachricht an die Raumfunktion.", []string{"room", "message"}, VI32, true},
	{"ChannelReceive", "channel_receive", "channels", "Polls the next room message.", "Liest die nächste Nachricht im Raum.", []string{"room"}, VI32, true},
	{"ChannelBroadcast", "channel_broadcast", "channels.broadcast", "Publishes a room message from a server action.", "Veröffentlicht aus einer Serveraktion eine Nachricht im Raum.", []string{"room", "message"}, VI32, true},
	{"ChannelClose", "channel_close", "channels", "Leaves the room.", "Verlässt den Raum.", []string{"room"}, VI32, true},
}

func serviceImports() []Import {
	var rows []Import
	for _, s := range Services {
		im := Import{Module: "wb_host", Name: s.Name, JSFile: "host.js", Phase: 7, Doc: s.English}
		for _, a := range s.Args {
			if a[0] == '#' {
				im.Params = append(im.Params, VI32)
			} else {
				im.Params = append(im.Params, VStr)
			}
		}
		if s.Result != 0 {
			im.Results = []ValType{s.Result}
		}
		rows = append(rows, im)
	}
	return rows
}
