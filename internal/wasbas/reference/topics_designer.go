package reference

var designerTopic = topic{
	ID:       "designer-components",
	Title:    "Designer components",
	Keywords: []string{"Chart", "DataSource", "Settings", "GuiAdd", "GuiSet", "GuiEvent", "HostCan"},
	Body: "The designer places visible controls on the form and keeps components in the tray below it. " +
		"Select a component to edit its properties. Select an event and open its procedure to add code. " +
		"The generated block binds events with AddHandler and removes the handlers when the main form closes. " +
		"Keep your procedures outside the marked block. Generated component operations are explicit. " +
		"Call Data1_Reload to load data, Settings1_Load and Settings1_Save to persist a choice, " +
		"and Http1_Start or Socket1_Open to start a connection. Check HostCan before database and document operations.\n" +
		"Camera1_Start and Mic1_Start request consent. Camera1_Snapshot and Mic1_RecordStop produce handles " +
		"for Describe1_Start and Transcribe1_Start. TextAI1_Load requests a local model and TextAI1_Start begins generation. " +
		"Poll events through the generated loop. Cancel jobs or call Stop to release resources. " +
		"Opening the designer never starts a device, connection or model.",
	Example: "GuiAdd \"Form\", \"Form1\", \"Measurements\", 0, 0, 480, 240\n" +
		"GuiAdd \"Chart\", \"Chart1\", \"\", 16, 16, 320, 160\n" +
		"GuiSet \"Chart1\", \"Series\", \"20|45|30|65\"\n" +
		"Print \"Chart updated\"\n",
}
