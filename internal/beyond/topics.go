package beyond

import "fmt"

// Topic is one of the ten fixed discussion topics. The texts are not stored here: the server reads
// them localised from the desktop table with i18n.T(locale, Key).
type Topic struct {
	ID       string `json:"id"`
	Level    int    `json:"level"`
	Category string `json:"category"`
	Key      string `json:"-"`
}

// Topic categories; the UI shows them through desktop.beyond_topic_cat_<category>.
const (
	CategoryEveryday   = "everyday"
	CategorySocial     = "social"
	CategorySociety    = "society"
	CategoryTech       = "tech"
	CategoryPhilosophy = "philosophy"
	CategoryDeep       = "deep"
	CategoryAbsurd     = "absurd"
	CategoryCrazy      = "crazy"
)

// Topics are the ten topics in rising order: everyday, then social and societal questions, then
// philosophical and finally absurd ones.
var Topics = []Topic{
	{ID: "1", Level: 1, Category: CategoryEveryday},
	{ID: "2", Level: 2, Category: CategoryEveryday},
	{ID: "3", Level: 3, Category: CategorySocial},
	{ID: "4", Level: 4, Category: CategorySociety},
	{ID: "5", Level: 5, Category: CategoryTech},
	{ID: "6", Level: 6, Category: CategoryPhilosophy},
	{ID: "7", Level: 7, Category: CategoryPhilosophy},
	{ID: "8", Level: 8, Category: CategoryDeep},
	{ID: "9", Level: 9, Category: CategoryAbsurd},
	{ID: "10", Level: 10, Category: CategoryCrazy},
}

func init() {
	for i := range Topics {
		Topics[i].Key = TopicKey(Topics[i].Level)
	}
}

// TopicKey is the desktop table key of the topic with the given level.
func TopicKey(level int) string {
	return fmt.Sprintf("desktop.beyond_topic_%d", level)
}

// TopicByID returns the topic with the given identifier.
func TopicByID(id string) (Topic, bool) {
	for _, t := range Topics {
		if t.ID == id {
			return t, true
		}
	}
	return Topic{}, false
}

// TopicByLevel returns the topic with the given level.
func TopicByLevel(level int) (Topic, bool) {
	if level < 1 || level > len(Topics) {
		return Topic{}, false
	}
	return Topics[level-1], true
}
