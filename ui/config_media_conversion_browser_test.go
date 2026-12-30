package ui

import (
	"encoding/json"
	"testing"
	"time"
)

func TestConfigMediaConversionFormatLabels(t *testing.T) {
	for _, locale := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		var messages map[string]string
		if err := json.Unmarshal(mustReadUIFile(t, "lang/config/media_conversion/"+locale+".json"), &messages); err != nil {
			t.Fatal(err)
		}
		for _, label := range []string{"output_formats", "unknown_formats", "no_formats", "missing_av", "missing_image"} {
			if messages["config.media_conversion."+label] == "" {
				t.Errorf("missing %s for %s", label, locale)
			}
		}
	}
}

func TestConfigMediaConversionFormatsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#overview").Timeout(45 * time.Second)
	defer page.MustClose()
	page.MustWaitLoad()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustEval(`async () => {
		configData.tools ||= {};
		configData.tools.media_conversion = {enabled: true};
		await selectSection('media_conversion', {scrollBehavior:'auto'});
		const nativeFetch = window.fetch.bind(window);
		const ffmpeg = {available: true, version: 'ffmpeg version 8.0.1 Copyright', output_formats: ['wav','mp4']};
		const imagemagick = {available: true, version:'Version: ImageMagick 7.1.2-18 Q16', output_formats: ['png','jpg']};
		const replies = [
			{status:'success', ffmpeg, imagemagick},
			{status:'warning', ffmpeg, imagemagick: {available:false}},
			{status:'success', ffmpeg:{available:true, output_formats:null}, imagemagick:{available:true, output_formats:[]}}
		];
		window.fetch = async (input, init = {}) => {
			if (new URL(input.url || input, location.href).pathname !== '/api/media-conversion/test') return nativeFetch(input, init);
			return new Response(JSON.stringify(replies.shift()), {headers:{'Content-Type':'application/json'}});
		};
	}`)
	for _, check := range []string{
		`line.dataset.state === 'success' && text.includes('8.0.1') && text.includes('7.1.2-18') && text.includes('Ausgabeformate wav, mp4') && text.includes('png, jpg') && !text.includes('Copyright')`,
		`line.dataset.state === 'warning' && text.includes('wav, mp4') && text.includes(t('config.media_conversion.missing_image'))`,
		`line.dataset.state === 'warning' && text.includes(t('config.media_conversion.unknown_formats')) && text.includes(t('config.media_conversion.no_formats'))`,
	} {
		page.MustElement("#mc-test-btn").MustClick()
		waitForJSBool(t, page, `() => {const line = document.querySelector('#mc-test-result'), text = line.textContent; return `+check+`;}`)
	}
}
