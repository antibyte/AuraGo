package beyond

// PersonaRoleGuidance gives the full personality profile its scope in each experiment.
const PersonaRoleGuidance = "Use the full profile for your voice, values, temperament, and behavior in this scene. Treat references to assistant work, users, alternative names, and tools as characterization. The experiment defines your actual role, name, task, and available actions."

// Persona is one of the twelve built-in AuraGo personalities that can take a seat in the Stuhkreis.
type Persona struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Poster string `json:"poster"`
}

// Personas is the fixed table of the twelve built-in personalities in catalog order. The unit test
// compares it with prompts/personalities/*.md and ui/img/personas/animated/catalog.json; there are
// no custom personas in version 1.
var Personas = []Persona{
	{ID: "servant", Name: "Butler", Poster: "/img/personas/servant.png"},
	{ID: "neutral", Name: "Silver", Poster: "/img/personas/neutral.png"},
	{ID: "professional", Name: "Manager", Poster: "/img/personas/professional.png"},
	{ID: "mistress", Name: "Kommandantin", Poster: "/img/personas/mistress.png"},
	{ID: "thinker", Name: "Professor", Poster: "/img/personas/thinker.png"},
	{ID: "evil", Name: "Vampir", Poster: "/img/personas/evil.png"},
	{ID: "secretary", Name: "Assistentin", Poster: "/img/personas/secretary.png"},
	{ID: "psycho", Name: "Green", Poster: "/img/personas/psycho.png"},
	{ID: "punk", Name: "Punk", Poster: "/img/personas/punk.png"},
	{ID: "friend", Name: "Hoodie", Poster: "/img/personas/friend.png"},
	{ID: "mcp", Name: "MCP", Poster: "/img/personas/mcp.png"},
	{ID: "terminator", Name: "Terminator", Poster: "/img/personas/terminator.png"},
}

// PersonaByID returns the persona with the given identifier.
func PersonaByID(id string) (Persona, bool) {
	for _, p := range Personas {
		if p.ID == id {
			return p, true
		}
	}
	return Persona{}, false
}
