package desktop

import (
	"context"
	"errors"
	"slices"
	"testing"
)

func TestCodeContainerRustEnv(t *testing.T) {
	const home = "/home/developer/.cargo"
	for name, tc := range map[string]struct{ env, want []string }{
		"the default image": {[]string{"PATH=/usr/local/go/bin:/usr/bin", "LANG=C"},
			[]string{"CARGO_HOME=" + home, "RUSTUP_HOME=/home/developer/.rustup", "PATH=/usr/local/go/bin:/usr/bin:" + home + "/bin"}},
		"an image without a PATH": {nil,
			[]string{"CARGO_HOME=" + home, "RUSTUP_HOME=/home/developer/.rustup", "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:" + home + "/bin"}},
		"a container of an earlier AuraGo": {[]string{"CARGO_HOME=/usr/local/cargo", "PATH=/usr/bin"},
			[]string{"CARGO_HOME=" + home, "RUSTUP_HOME=/home/developer/.rustup", "PATH=/usr/bin:" + home + "/bin"}},
		"an image with its own Rust": {[]string{"RUSTUP_HOME=/usr/local/rustup", "CARGO_HOME=/usr/local/cargo", "PATH=/usr/local/cargo/bin:/usr/bin"},
			[]string{"PATH=/usr/local/cargo/bin:/usr/bin:" + home + "/bin"}},
		"another folder of an image": {[]string{"CARGO_HOME=/opt/cargo", "PATH=/opt/cargo/bin:/usr/bin"},
			[]string{"RUSTUP_HOME=/home/developer/.rustup", "PATH=/opt/cargo/bin:/usr/bin:" + home + "/bin"}},
	} {
		got := CodeContainerRustEnv(tc.env)
		if !slices.Equal(got, tc.want) {
			t.Errorf("%s: got %q, want %q", name, got, tc.want)
		}
		if again := CodeContainerRustEnv(append(got, tc.env...)); len(again) > 0 {
			t.Errorf("%s: a container that was created with it still lacks %q", name, again)
		}
	}
}

// codeContainerDockerWithImage also says what is in the image.
type codeContainerDockerWithImage struct {
	fakeCodeContainerDocker
	image CodeDockerImage
	found bool
	err   error
}

func (f *codeContainerDockerWithImage) LocalImage(context.Context, string) (CodeDockerImage, bool, error) {
	return f.image, f.found, f.err
}

func TestCodeContainerGetsTheEnvironmentForRust(t *testing.T) {
	image := CodeDockerImage{ID: "sha256:1", Env: []string{"PATH=/usr/local/go/bin:/usr/bin"}}
	for name, tc := range map[string]struct {
		docker CodeContainerDocker
		want   []string
	}{
		"image known": {&codeContainerDockerWithImage{image: image, found: true},
			[]string{"CARGO_HOME=/home/developer/.cargo", "RUSTUP_HOME=/home/developer/.rustup", "PATH=/usr/local/go/bin:/usr/bin:/home/developer/.cargo/bin"}},
		// A guessed PATH would hide the Go of the image.
		"image unknown":            {&codeContainerDockerWithImage{}, nil},
		"Docker does not answer":   {&codeContainerDockerWithImage{err: errors.New("timeout")}, nil},
		"a backend without images": {&fakeCodeContainerDocker{}, nil},
	} {
		t.Run(name, func(t *testing.T) {
			svc := NewCodeContainerService(Config{WorkspaceDir: t.TempDir(), CodeStudio: CodeStudioConfig{Enabled: true}}, nil)
			svc.SetDockerClient(tc.docker)
			if err := svc.EnsureStarted(t.Context()); err != nil {
				t.Fatal(err)
			}
			fake, ok := tc.docker.(*fakeCodeContainerDocker)
			if !ok {
				fake = &tc.docker.(*codeContainerDockerWithImage).fakeCodeContainerDocker
			}
			want := append([]string{"HOME=/home/developer", "USER=developer", "GOPATH=/home/developer/go"}, tc.want...)
			if got := fake.creates[0].Env; !slices.Equal(got, want) {
				t.Errorf("environment = %q, want %q", got, want)
			}
		})
	}
}
