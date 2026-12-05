package svggen

import (
	"context"
	"os"
	"path/filepath"

	"aurago/internal/onnxrt"
)

const modelRevision = "5af350dc5e7b836ba2c0aafde1afc21fa713f354"
const modelURL = "https://huggingface.co/Nairod785/Unlimited-SVG-GGUF/resolve/" + modelRevision + "/"

var modelAssets = [...]onnxrt.AssetSpec{
	{ID: "unlimited-svg-q4-k-m", Kind: onnxrt.AssetFile,
		FileName: "Unlimited-SVG-Q4_K_M.gguf", URL: modelURL + "Unlimited-SVG-Q4_K_M.gguf",
		Size: 1_950_175_168, SHA256: "fa2dd9aec897b611ec4cfc68e2d23c52fddeeb236b90bf1e497b1bc419bffad5"},
	{ID: "unlimited-svg-mmproj-bf16", Kind: onnxrt.AssetFile,
		FileName: "mmproj-Unlimited-SVG-BF16.gguf", URL: modelURL + "mmproj-Unlimited-SVG-BF16.gguf",
		Size: 867_581_952, SHA256: "a75fccc2c7f877e69dd0f7a6d1f00f12ad93a703aa5302f2db569b2891ac3dea"},
}

func modelRoot(dataDir string) string {
	return filepath.Join(dataDir, "svg_generator", modelRevision)
}

func modelsPresent(dataDir string) bool {
	for _, asset := range modelAssets {
		info, err := os.Lstat(filepath.Join(modelRoot(dataDir), asset.FileName))
		if err != nil || !info.Mode().IsRegular() || info.Size() != asset.Size {
			return false
		}
	}
	return true
}

func installModels(ctx context.Context, dataDir string, progress func(onnxrt.DownloadStatus), current func(string)) error {
	root := modelRoot(dataDir)
	cache := onnxrt.NewAssetCache(root, "AuraGo/svg-generator", progress)
	for _, asset := range modelAssets {
		current(asset.ID)
		if err := cache.EnsureFile(ctx, asset, filepath.Join(root, asset.FileName)); err != nil {
			return err
		}
	}
	return nil
}
