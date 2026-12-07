package beyond

import (
	"fmt"
	"testing"
)

func TestTopicsAreTenRisingLevels(t *testing.T) {
	if len(Topics) != 10 {
		t.Fatalf("got %d topics, want 10", len(Topics))
	}
	seen := make(map[string]bool, len(Topics))
	for i, topic := range Topics {
		level := i + 1
		if topic.Level != level {
			t.Errorf("topic %d: level %d, want %d", i, topic.Level, level)
		}
		if topic.ID != fmt.Sprint(level) {
			t.Errorf("topic %d: id %q, want %q", i, topic.ID, fmt.Sprint(level))
		}
		if want := fmt.Sprintf("desktop.beyond_topic_%d", level); topic.Key != want {
			t.Errorf("topic %d: key %q, want %q", i, topic.Key, want)
		}
		if seen[topic.ID] {
			t.Errorf("topic id %s listed twice", topic.ID)
		}
		seen[topic.ID] = true
		switch topic.Category {
		case CategoryEveryday, CategorySocial, CategorySociety, CategoryTech, CategoryPhilosophy,
			CategoryDeep, CategoryAbsurd, CategoryCrazy:
		default:
			t.Errorf("topic %d: unknown category %q", i, topic.Category)
		}
	}
	// The order rises from everyday to absurd.
	if Topics[0].Category != CategoryEveryday || Topics[len(Topics)-1].Category != CategoryCrazy {
		t.Fatalf("categories do not rise: first %q, last %q", Topics[0].Category, Topics[len(Topics)-1].Category)
	}
}

func TestTopicLookup(t *testing.T) {
	topic, ok := TopicByID("7")
	if !ok || topic.Level != 7 || topic.Category != CategoryPhilosophy {
		t.Fatalf("topic 7 = %+v (%v)", topic, ok)
	}
	if _, ok := TopicByID("11"); ok {
		t.Error("topic 11 exists")
	}
	if _, ok := TopicByID(""); ok {
		t.Error("the empty id resolved to a topic")
	}
	if _, ok := TopicByID("1 "); ok {
		t.Error("a padded id resolved to a topic")
	}
	if topic, ok := TopicByLevel(10); !ok || topic.ID != "10" {
		t.Fatalf("level 10 = %+v (%v)", topic, ok)
	}
	for _, level := range []int{0, 11, -1} {
		if _, ok := TopicByLevel(level); ok {
			t.Errorf("level %d resolved to a topic", level)
		}
	}
	if TopicKey(3) != "desktop.beyond_topic_3" {
		t.Fatalf("TopicKey(3) = %q", TopicKey(3))
	}
}
