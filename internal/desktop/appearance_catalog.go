package desktop

import (
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"time"

	"aurago/internal/security"
)

// The browser selects an id. Both the public destination and the expected bytes
// come from the same reviewed revision; opening the catalog does no network I/O.
type AppearanceSource struct {
	ID               string `json:"id"`
	Name             string `json:"name"`
	Kind             string `json:"kind"`
	License          string `json:"license"`
	Source           string `json:"source"`
	Bytes            int    `json:"bytes"`
	theme, url, hash string
}

func iconSource(id, name, theme, license, repo, rev string, size int, hash string) AppearanceSource {
	return AppearanceSource{ID: id, Name: name, Kind: "icons", License: license, Bytes: size, theme: theme,
		Source: "https://github.com/" + repo + "/tree/" + rev,
		url:    "https://codeload.github.com/" + repo + "/tar.gz/" + rev, hash: hash}
}

func fontSource(id, name, file string, size int, hash string) AppearanceSource {
	const rev = "d50d12f162efc7bde4ce60f64b03949c56c9f317"
	project := rev + "/ofl/" + id
	return AppearanceSource{ID: id, Name: name, Kind: "font", License: "OFL-1.1", Bytes: size,
		Source: "https://github.com/google/fonts/tree/" + project,
		url:    "https://raw.githubusercontent.com/google/fonts/" + project + "/" + url.PathEscape(file), hash: hash}
}

var appearanceCatalog = []AppearanceSource{
	iconSource("numix-circle", "Numix Circle", "Numix-Circle", "GPL-3.0", "numixproject/numix-icon-theme-circle", "6d4a4aad60994e688ab9dc8f021cb4ec86e9e532", 2642061, "f50002ec67dca65b253121aff62eaff57418ef0ac51f728598323b0dcab3d6da"),
	iconSource("la-capitaine", "La Capitaine", "", "GPL-3.0-or-later", "keeferrourke/la-capitaine-icon-theme", "8370e7c8f1fbbfdb66f08a325a6c1cd8b932afb3", 11092056, "3b21767b95b2c227b278a93958983dd89efc681f49b1c3880ed9a45866b7231a"),
	iconSource("paper", "Paper", "Paper", "CC BY-SA 4.0", "snwh/paper-icon-theme", "aa3e8af7a1f0831a51fd7e638a4acb077a1e5188", 48552738, "ad76f45266693666df43fab5a381a60899de99e21a85961fa24d60f4cb639b27"),
	iconSource("moka", "Moka", "Moka", "CC BY-SA 4.0", "snwh/moka-icon-theme", "c0355ea31e5cfdb6b44d8108f602d66817546a09", 67601276, "52ce43c5047fc8b3d41f34a6e60c526533eb55d59c5e3d4edf7779ef4d069356"),
	fontSource("manrope", "Manrope", "Manrope[wght].ttf", 164700, "3ae11c49db0455a3cc33e37d380f20fdb8c7f8b41dc07625c177e3d87a9d6ae6"),
	fontSource("lora", "Lora", "Lora[wght].ttf", 212196, "822a6621ccbe8d97d20ac88c1c41f5615c9c2c202eaa75f272cd452aac6475a7"),
	fontSource("jetbrainsmono", "JetBrains Mono", "JetBrainsMono[wght].ttf", 187208, "48715a42ec242c21e9f02692891e147d022299a52e48d5e413e1a942193ffeda"),
	fontSource("caveat", "Caveat", "Caveat[wght].ttf", 403648, "0bdb6b660482d31531b3945849fba5916b3ef8695da7024a9e6b9ee3c4157988"),
	fontSource("atkinsonhyperlegible", "Atkinson Hyperlegible", "AtkinsonHyperlegible-Regular.ttf", 54348, "7fb917c89019896d0b52ee84b7cbb3304c18cb90b19a62f5e32712bd23e97669"),
	fontSource("spacegrotesk", "Space Grotesk", "SpaceGrotesk[wght].ttf", 136676, "acad6de1fc93436f5c0f1f4137751ef04f1aea3063e7036535970ffcfbd79f72"),
	fontSource("nunito", "Nunito", "Nunito[wght].ttf", 276932, "bb55a5ca5c2042335b3991af27c4d0705d0ef41cac6164ac737fd8f2a1e85207"),
	fontSource("fraunces", "Fraunces", "Fraunces[SOFT,WONK,opsz,wght].ttf", 360440, "177ff6c0f14e5550a3c624247cd1189611d4eb65d000b14944c63d967958abbb"),
	fontSource("firacode", "Fira Code", "FiraCode[wght].ttf", 260364, "9335b082b3c7850d98a64b584f3417f65355f3471278bb5eeb8c6c0e8657aeeb"),
	fontSource("lobster", "Lobster", "Lobster-Regular.ttf", 406076, "d6568e697fd50cedc0be04d8aae4127fe95add607e7bff954ca88604be80c205"),
	fontSource("playfairdisplay", "Playfair Display", "PlayfairDisplay[wght].ttf", 300724, "c40f2293766a503bc70cce9e512ef844a4ccb7cbcde792fe2ea31d191917d8d6"),
	fontSource("dmsans", "DM Sans", "DMSans[opsz,wght].ttf", 240164, "8cd08d97e89c24d0aa92edd2f0f4c8ee6195eee9b7c9f154865a58b02f0c1c0d"),
	fontSource("ibmplexmono", "IBM Plex Mono", "IBMPlexMono-Regular.ttf", 135580, "6a3412f058c7d8dfd9170c41e85ade48e5156ecb89356110ca57a0a27734af46"),
	fontSource("notosansdevanagari", "Noto Sans Devanagari", "NotoSansDevanagari[wdth,wght].ttf", 641944, "14ec4af41f27482216d1c2229f417ff9b1425e1babb014e57d1d40d03229853e"),
	fontSource("sourceserif4", "Source Serif 4", "SourceSerif4[opsz,wght].ttf", 1209508, "97b2d4da6e3cb494b5a1e66ae176914d852ccabef49e0c02c0df25f3e39aca0b"),
	fontSource("notosans", "Noto Sans", "NotoSans[wdth,wght].ttf", 2049096, "bfb7bb691513f12e734dc346c03a03f784912432d7e3fa8e56efcf906fe86b3d"),
}

func AppearanceCatalog() []AppearanceSource { return slices.Clone(appearanceCatalog) }

func (entry AppearanceSource) packID() string {
	return entry.Kind + "_" + entry.hash[:32]
}

func appearanceCatalogItem(id string) (AppearanceSource, bool) {
	for _, entry := range appearanceCatalog {
		if entry.ID == id {
			return entry, true
		}
	}
	return AppearanceSource{}, false
}

func (entry AppearanceSource) download(ctx context.Context) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	client, err := security.NewStrictPublicHTTPClientForURLContext(ctx, entry.url, 2*time.Minute)
	if err != nil {
		return nil, ErrAppearanceDownload
	}
	defer client.CloseIdleConnections()
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, entry.url, nil)
	if err != nil {
		return nil, ErrAppearanceDownload
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, ErrAppearanceDownload
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, ErrAppearanceDownload
	}
	return entry.verifiedBytes(resp.Body)
}

func (entry AppearanceSource) verifiedBytes(r io.Reader) ([]byte, error) {
	if entry.Bytes <= 0 || entry.Bytes > IconPackLimit {
		return nil, ErrAppearanceLimit
	}
	b := make([]byte, entry.Bytes+1)
	n, err := io.ReadFull(r, b)
	if err != io.ErrUnexpectedEOF && err != nil && err != io.EOF {
		return nil, ErrAppearanceDownload
	}
	if n != entry.Bytes || fmt.Sprintf("%x", sha256.Sum256(b[:n])) != entry.hash {
		return nil, ErrAppearanceIntegrity
	}
	return b[:n], nil
}
