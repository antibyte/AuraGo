package dockerhost

import "testing"

func TestSystemGuardHostAccess(t *testing.T) {
	fe := newFakeEngine(t)
	c := fe.client(t)
	for _, tc := range []struct {
		body string
		want HostAccess
		fail bool
	}{
		{`{"HostConfig":{"Privileged":true},"Mounts":[{"Type":"bind","Source":"/var/run/docker.sock","RW":false},{"Type":"bind","Source":"/","RW":true}],"Config":{"Env":["private fixture"]}}`, HostAccess{Privileged: true, Socket: true, SensitiveBind: true, Writable: true}, false},
		{`{"HostConfig":{"Privileged":false},"Mounts":[{"Type":"bind","Source":"/etc","RW":false},{"Type":"volume","Source":"/var/lib/docker/volumes/id","RW":true}]}`, HostAccess{SensitiveBind: true}, false},
		{`{"HostConfig":{"Privileged":false},"Mounts":[{"Type":"bind","Source":"/etc/localtime","RW":false},{"Type":"bind","Source":"/srv/app","RW":true}]}`, HostAccess{}, false},
		{`{"HostConfig":{"Privileged":false},"Mounts":[{"Type":"npipe","Source":"//./pipe/docker_engine"}]}`, HostAccess{Socket: true}, false},
		{`{"HostConfig":{"Privileged":false},"Mounts":[{"Type":"bind","Source":"/etc/hosts","RW":false},{"Type":"bind","Source":"/etc/ssl/certs","RW":false},{"Type":"bind","Source":"/home/user/data","RW":true}]}`, HostAccess{}, false},
		{`{"HostConfig":{"Privileged":false},"Mounts":[{"Type":"bind","Source":"/etc/hosts","RW":true}]}`, HostAccess{SensitiveBind: true, Writable: true}, false},
		{`{"HostConfig":{"Privileged":false},"Mounts":[{"Type":"bind","Source":"/home/user/.ssh","RW":false}]}`, HostAccess{SensitiveBind: true}, false},
		{`{}`, HostAccess{}, true},
		{`{"HostConfig":{"Privileged":true}}`, HostAccess{Privileged: true}, true},
		{`{"Mounts":[{"Type":"bind","Source":"/run/docker.sock","RW":true}]}`, HostAccess{Socket: true}, true},
	} {
		fe.json("GET", "/containers/abc/json", 200, tc.body)
		got, err := InspectHostAccess(t.Context(), c, "abc")
		if (err != nil) != tc.fail || got != tc.want {
			t.Fatalf("got %+v, %v want %+v", got, err, tc.want)
		}
	}
	if _, err := InspectHostAccess(t.Context(), c, "../other"); err == nil {
		t.Fatal("accepted invalid ID")
	}
}
