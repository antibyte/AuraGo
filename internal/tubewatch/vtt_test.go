package tubewatch

import (
	"reflect"
	"strings"
	"testing"
)

const vttFixture = `WEBVTT
Kind: captions
Language: en

00:00:00.000 --> 00:00:02.390 align:start position:0%
 
hello<00:00:00.480><c> everyone</c>

00:00:02.390 --> 00:00:02.400 align:start position:0%
hello everyone
 

00:00:02.400 --> 00:00:05.110 align:start position:0%
hello everyone
welcome<00:00:02.560><c> to</c><00:00:02.800><c> the &amp; show</c>

NOTE a comment block

00:00:31.000 --> 00:00:33.000
[Music]

00:00:33.500 --> 00:00:36.000
<v Speaker>second part</v>

00:00:36.000 --> 00:00:38.000
second part
and more

00:00:40.000 --> 00:00:41.000
and more words

01:10.000 --> 01:12.000
third part
`

func TestTubeWatchVTTDropsRollingDuplicates(t *testing.T) {
	want := []Segment{
		{Start: 0, Text: "hello everyone welcome to the & show"},
		{Start: 33, Text: "second part and more words"},
		{Start: 70, Text: "third part"},
	}
	inputs := map[string]string{"lf": vttFixture, "crlf+bom": "\xef\xbb\xbf" + strings.ReplaceAll(vttFixture, "\n", "\r\n")}
	for name, input := range inputs {
		got, err := ParseVTT([]byte(input))
		if err != nil {
			t.Fatalf("%s: ParseVTT: %v", name, err)
		}
		if !reflect.DeepEqual(got.Segments, want) {
			t.Fatalf("%s: segments = %#v, want %#v", name, got.Segments, want)
		}
		if got.Text != "hello everyone welcome to the & show\nsecond part and more words\nthird part" {
			t.Fatalf("%s: text = %q", name, got.Text)
		}
	}
	if _, err := ParseVTT([]byte("1\n00:00:01,000 --> 00:00:02,000\nsrt")); err == nil {
		t.Fatal("non-WebVTT input was accepted")
	}
}
