package desktop

import (
	"context"
	"slices"
	"strings"
)

const (
	codeContainerHome = "/home/developer"
	// codeContainerOldCargoHome is what containers got before the home folder. Nothing is
	// there unless the image brings its own Rust.
	codeContainerOldCargoHome = "/usr/local/cargo"
	// dockerDefaultPath is the PATH of a container whose image sets none.
	dockerDefaultPath = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
)

// CodeDockerImage is what Code Studio needs to know about an image on the host.
type CodeDockerImage struct {
	ID  string
	Env []string
}

// CodeContainerImages is the part of a Docker backend that looks at images. It never
// loads one.
type CodeContainerImages interface {
	// LocalImage returns the image with this name, or false if the host does not have it.
	LocalImage(ctx context.Context, name string) (CodeDockerImage, bool, error)
}

func codeContainerEnv() []string {
	return []string{
		"HOME=" + codeContainerHome,
		"USER=developer",
		"GOPATH=" + codeContainerHome + "/go",
	}
}

// newContainerEnv is the environment of a new container. If nobody can say what PATH the
// image has, the container keeps it, and CodeContainerRustEnv helps each process.
func (s *CodeContainerService) newContainerEnv(ctx context.Context, image string) []string {
	images, ok := s.docker.(CodeContainerImages)
	if !ok {
		return codeContainerEnv()
	}
	found, ok, err := images.LocalImage(ctx, image)
	if err != nil || !ok {
		s.logger.Warn("code studio could not read the environment of its image", "image", image, "found", ok, "error", err)
		return codeContainerEnv()
	}
	return append(codeContainerEnv(), CodeContainerRustEnv(found.Env)...)
}

// CodeContainerRustEnv returns the variables that a container with the environment env
// lacks, so that rustup installs into the home folder and its programs are found there.
// An image with a Rust of its own keeps it: its folders stay, and its PATH comes first.
func CodeContainerRustEnv(env []string) []string {
	path, _ := codeContainerEnvValue(env, "PATH")
	if path == "" {
		path = dockerDefaultPath
	}
	folders := strings.Split(path, ":")
	var missing []string
	cargo, _ := codeContainerEnvValue(env, "CARGO_HOME")
	if cargo == "" || cargo == codeContainerOldCargoHome && !slices.Contains(folders, codeContainerOldCargoHome+"/bin") {
		missing = append(missing, "CARGO_HOME="+codeContainerHome+"/.cargo")
	}
	if rustup, _ := codeContainerEnvValue(env, "RUSTUP_HOME"); rustup == "" {
		missing = append(missing, "RUSTUP_HOME="+codeContainerHome+"/.rustup")
	}
	if bin := codeContainerHome + "/.cargo/bin"; !slices.Contains(folders, bin) {
		missing = append(missing, "PATH="+path+":"+bin)
	}
	return missing
}

func codeContainerEnvValue(env []string, name string) (string, bool) {
	for _, entry := range env {
		if key, value, _ := strings.Cut(entry, "="); key == name {
			return value, true
		}
	}
	return "", false
}
