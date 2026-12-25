// The rules for files and texts with credentials. The cases are those of internal/codehistory/sensitive_test.go and
// key_excerpt_test.go; where the Go package lies beside the page, the last test finds what one side has and the other not.
// Run: node --test ui/js/desktop/apps/code-studio/sensitive-model.test.cjs
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const loaded = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'sensitive-model.js'), 'utf8'), { module: loaded });
const S = loaded.exports;
const goFile = name => path.join(__dirname, '../../../../../internal/codehistory', name);

const SAMPLES = {
    sensitiveSamples: [
        '/workspace/.env', '/workspace/app/.env.local', '/workspace/.envrc', '/workspace/.ENV', '/workspace/prod.env', '/workspace/deploy/Staging.ENV', '/workspace/.npmrc',
        '/workspace/.pypirc', '/workspace/.netrc', '/workspace/.pgpass', '/workspace/.git-credentials', '/workspace/.dockercfg', '/workspace/.ssh/config',
        '/workspace/home/.aws/config', '/workspace/.gnupg/pubring.kbx', '/workspace/.kube/config', '/workspace/.docker/config.json', '/workspace/.git/config',
        '/workspace/.git/hooks/pre-commit', '/workspace/.ssh', '\\workspace\\.ssh\\known_hosts', '/workspace/id_rsa', '/workspace/id_rsa.pub', '/workspace/id_dsa',
        '/workspace/id_ecdsa_sk', '/workspace/id_ed25519', '/workspace/tls/server.pem', '/workspace/tls/server.key', '/workspace/a.p12', '/workspace/a.PFX', '/workspace/a.jks',
        '/workspace/a.keystore', '/workspace/a.kdbx', '/workspace/a.ppk', '/workspace/a.gpg', '/workspace/a.asc', '/workspace/terraform.tfstate',
        '/workspace/terraform.tfstate.backup', '/workspace/client_secret.json', '/workspace/Secrets.yaml', '/workspace/app-secret.yml', '/workspace/secrets.toml',
        '/workspace/secret.ini', '/workspace/secret.conf', '/workspace/secret.txt', '/workspace/secret.env', '/workspace/secret.properties', '/workspace/credentials',
        '/workspace/.credentials', '/workspace/.secrets.json', 'credentials.json', '/workspace/infra/prod.tfvars', '/workspace/terraform.tfvars.json', '/workspace/web/.htpasswd',
        '/workspace/registry/htpasswd', '/workspace/site.htpasswd', '/workspace/kubeconfig', '/workspace/kubeconfig.yaml', '/workspace/prod-kubeconfig',
        '/workspace/staging.kubeconfig', '/workspace/blog/wp-config.php', '/workspace/blog/wp-config.php.bak', '/workspace/blog/wp-config.php~', '/workspace/.vault_pass',
        '/workspace/ansible/.vault_pass.txt', '/workspace/vault-password', '/workspace/.vault-token', '/workspace/.config/gh/hosts.yml', '/workspace/gh/hosts.yml',
        '/workspace/.config/glab-cli/config.yml', '/workspace/.m2/settings.xml', '/workspace/.m2/settings-security.xml', '/workspace/.gradle/gradle.properties',
        '/workspace/auth.json', 'auth.json', '/workspace/.composer/auth.json', '/workspace/home/.config/composer/auth.json', '/workspace/.codex/auth.json',
        '/workspace/.config/containers/auth.json', '/workspace/.local/share/opencode/auth.json', '/workspace/.gemini/oauth_creds.json', '/workspace/.my.cnf', '/workspace/.s3cfg',
        '/workspace/.config/rclone/rclone.conf', '/workspace/.env.local.bak', '/workspace/tls/server.key.old', '/workspace/credentials.json.orig', '/workspace/.docker',
        '/workspace/.docker/contexts/tls/a/ca.crt', '/workspace/.aws/sso/cache/1f.json', '/workspace/.aws/credentials',
        '/workspace/_netrc', '/workspace/home/_NETRC', '/workspace/.boto', '/workspace/office.ovpn', '/workspace/vpn/client.ovpn.bak', '/workspace/wg0.conf',
        '/workspace/etc/wireguard/wg-home.conf', '/workspace/wg.conf', '/workspace/wg0.conf.old', '/workspace/a.PPK', '/workspace/.config/sops/age/keys.txt',
        '/workspace/.config/age/keys.txt', '/workspace/.age/keys.txt', '/workspace/sops/keys.txt~'
    ],
    ordinarySamples: [
        '', '/workspace', '/workspace/main.go', '/workspace/.env.example', '/workspace/.env.sample', '/workspace/web/.env.template', '/workspace/.gitignore',
        '/workspace/.gitattributes', '/workspace/.github/workflows/ci.yml', '/workspace/.dockerignore', '/workspace/docker/config.json', '/workspace/git/config',
        '/workspace/secret_store.go', '/workspace/credential-form.tsx', '/workspace/test_secrets.py', '/workspace/secrets.md', '/workspace/secrets/main.go', '/workspace/keys.json',
        '/workspace/key', '/workspace/environment.ts', '/workspace/env', '/workspace/config.environment', '/workspace/my_id_rsa_notes.md', '/workspace/tfstate.go',
        '/workspace/infra/prod.tfvars.example', '/workspace/infra/variables.tf', '/workspace/tfvars.go', '/workspace/htpasswd.py', '/workspace/kubeconfig.go',
        '/workspace/docs/kubeconfig.md', '/workspace/create_kubeconfig.sh', '/workspace/blog/wp-config-sample.php', '/workspace/vault_pass.py', '/workspace/ansible/vault.yml',
        '/workspace/src/hosts.yml', '/workspace/inventory/hosts.yml', '/workspace/config.yml', '/workspace/settings.xml', '/workspace/gradle.properties',
        '/workspace/gradle/wrapper/gradle-wrapper.properties', '/workspace/testdata/auth.json', '/workspace/locales/en/auth.json', '/workspace/src/containers/auth.json',
        '/workspace/auth.ts', '/workspace/.docker/php/Dockerfile', '/workspace/.docker/nginx/default.conf', '/workspace/.docker/entrypoint.sh',
        '/workspace/.docker/docker-compose.yml', '/workspace/.aws/task-definition.json', '/workspace/.env.dist', '/workspace/.env.example.bak', '/workspace/main.go.orig',
        '/workspace/~',
        '/workspace/netrc.go', '/workspace/my_netrc', '/workspace/boto.py', '/workspace/boto/config.py', '/workspace/ovpn.go', '/workspace/docs/ovpn.md',
        '/workspace/wg0.conf.example', '/workspace/wg.go', '/workspace/wg/nginx.conf', '/workspace/awg.conf', '/workspace/shaders/wgsl.conf.js', '/workspace/keys.txt',
        '/workspace/i18n/keys.txt', '/workspace/storage/keys.txt', '/workspace/age/ages.txt', '/workspace/age/keys.txt.go'
    ]
};

test('files that hold credentials are known by their paths, and ordinary ones stay usable', () => {
    assert.deepEqual(SAMPLES.sensitiveSamples.filter(file => !S.isSensitivePath(file)), []);
    assert.deepEqual(SAMPLES.ordinarySamples.filter(file => S.isSensitivePath(file)), []);
});

// Put together here, so that a search for secrets does not report this file.
const mark = (word, label) => `-----${word} ${label}-----`;

test('a whole file holds a key when it shows its BEGIN line', () => {
    for (const label of ['PRIVATE KEY', 'RSA PRIVATE KEY', 'EC PRIVATE KEY', 'DSA PRIVATE KEY', 'OPENSSH PRIVATE KEY', 'ENCRYPTED PRIVATE KEY', 'PGP PRIVATE KEY BLOCK']) {
        assert.equal(S.hasPrivateKey('key = `' + mark('BEGIN', label) + '\nMIIE\n`'), true, label);
    }
    for (const text of ['', 'PRIVATE KEY', mark('BEGIN', 'PUBLIC KEY'), mark('BEGIN', 'CERTIFICATE'), mark('BEGIN', 'a PRIVATE KEY'), mark('END', 'PRIVATE KEY')]) {
        assert.equal(S.hasPrivateKey(text), false, text);
    }
});

test('the keys of age, PuTTY and WireGuard count, and code that looks for them does not', () => {
    // Made up at run time, as above.
    const age = 'AGE-SECRET-KEY-' + '1' + 'QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L'.repeat(2).slice(0, 58);
    const putty = 'PuTTY-User-Key-File-3: ssh-ed25519\r\nEncryption: none\r\nComment: a\r\nPublic-Lines: 1\r\nAAAA\r\nPrivate-Lines: 1\r\n' + 'aB3/'.repeat(12) + '\r\nPrivate-MAC: ' + '0a'.repeat(32) + '\r\n';
    const guard = 'aB3/'.repeat(10) + 'aB8=';
    const keys = {
        'age': `# public key: age1abc\n${age}\n`, 'age in code': `key := "${age}"`, 'age, hybrid': age.replace('KEY-1', 'KEY-PQ-1'), 'PuTTY': putty, 'PuTTY in JSON': putty.replaceAll('\r\n', '\\r\\n'),
        'WireGuard': `[Interface]\nAddress = 10.0.0.2/32\nPrivateKey = ${guard}\n`, 'WireGuard, Windows': `privatekey=${guard}\r\n[Peer]\r\n`,
        'WireGuard, shared': `[Peer]\n  PresharedKey = ${guard} # of the office`, 'WireGuard, switched off': `#PrivateKey = ${guard}`
    };
    for (const [name, text] of Object.entries(keys)) assert.deepEqual([S.hasPrivateKey(text), S.showsPrivateKey(text)], [true, true], name);
    assert.equal(S.showsPrivateKey(putty.split('Private-Lines: 1\r\n')[1]), true, 'the end of a PuTTY key says what stands before it');
    for (const text of ['if strings.HasPrefix(line, "AGE-SECRET-KEY-1") {', 'AGE-SECRET-KEY-1...', 'const agePattern = /AGE-SECRET-KEY-1[A-Z0-9]{58}/',
        'strings.Contains(text, "PuTTY-User-Key-File-") && strings.Contains(text, "Private-Lines: ")', 'Private-Lines: 14\n<base64>', 'PrivateKey = <your key>', 'PrivateKey = ',
        `PublicKey = ${guard}`, `PrivateKey: "${guard}",`, `PrivateKey = load(${guard})`, 'privateKey = crypto.createPrivateKey(options)']) {
        assert.equal(S.hasPrivateKey(text), false, text);
    }
});

// Bytes that look random and are the same in each run. No real key.
function someBytes(count, seed) {
    let value = seed;
    return Buffer.from(Array.from({ length: count }, () => {
        value = Math.imul(value ^ (value >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0;
        return (value ^ (value >>> 13)) & 255;
    }));
}

function keyLines(label, width) {
    return [mark('BEGIN', label), ...someBytes(1191, 7).toString('base64').match(new RegExp(`.{1,${width}}`, 'g')), mark('END', label)];
}

test('an excerpt can show a key without its BEGIN line', () => {
    for (const [label, width] of [['PRIVATE KEY', 64], ['RSA PRIVATE KEY', 64], ['ENCRYPTED PRIVATE KEY', 64], ['OPENSSH PRIVATE KEY', 70], ['PGP PRIVATE KEY BLOCK', 76]]) {
        const key = keyLines(label, width);
        const last = key.length - 1;
        const middle = key.slice(4, 9);
        const excerpts = {
            'whole': 'a := 1\n' + key.join('\n'),
            'beginning': key.slice(0, 4).join('\n'),
            'end': key.slice(last - 1).join('\n') + '\nb := 2',
            'end line alone': key[last],
            'middle': middle.join('\n'),
            'middle, first line cut': key[4].slice(20) + '\n' + key.slice(5, 9).join('\n'),
            'middle, last line cut': key.slice(4, 7).join('\n') + '\n' + key[7].slice(0, 20),
            'middle, Windows': middle.join('\r\n') + '\r\n',
            'middle, indented': '    ' + middle.join('\n    '),
            'middle, concatenated': key.slice(5, 9).map(line => `\t"${line}\\n" +`).join('\n'),
            'middle, in one JSON line': middle.join('\\n'),
            'header cut': key[0].slice(12) + '\n' + key.slice(1, 5).join('\n'),
            'footer cut': key.slice(last - 4, last).join('\n') + '\n' + key[last].slice(0, 9)
        };
        for (const [name, excerpt] of Object.entries(excerpts)) assert.equal(S.showsPrivateKey(excerpt), true, `${label}, ${name}`);
    }

    const certificate = keyLines('CERTIFICATE', 64);
    const ordinary = {
        'nothing': '',
        'certificate': certificate.join('\n'),
        'end of a certificate': certificate.slice(4).join('\n'),
        'public key': keyLines('PUBLIC KEY', 64).slice(3).join('\n'),
        'code': 'func main() {\n\tprintln(1)\n}\n',
        'code behind Base64': certificate.slice(4, 9).join('\n') + '\n`\nfunc main() {}',
        'code before Base64': 'var data = `\n' + certificate.slice(4, 9).join('\n'),
        'hashes': Array.from({ length: 5 }, (_, i) => someBytes(32, i + 1).toString('hex')).join('\n'),
        'words': 'alpha\nbeta\ngamma',
        'long names': 'A'.repeat(64) + '\n' + 'A'.repeat(64),
        'one line of a signature': certificate[4]
    };
    for (const [name, excerpt] of Object.entries(ordinary)) assert.equal(S.showsPrivateKey(excerpt), false, name);
    assert.equal(S.hasPrivateKey(certificate.slice(1, -1).join('\n')), false, 'data in Base64 is no secret in a whole file');
});

test('a long line does not keep the page busy', () => {
    const started = process.hrtime.bigint();
    for (const line of ['+'.repeat(40000) + '!', 'a' + ' '.repeat(40000) + '!', ' '.repeat(40000) + 'a!', '"'.repeat(40000) + '!']) S.showsPrivateKey(line + '\n' + line);
    assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 250);
});

test('the server has the same cases and the same names', { skip: !fs.existsSync(goFile('sensitive.go')) && 'the Go package is not here' }, () => {
    const cases = fs.readFileSync(goFile('sensitive_test.go'), 'utf8');
    for (const [name, samples] of Object.entries(SAMPLES)) {
        const block = new RegExp(name + String.raw` = \[\]string\{([\s\S]*?)\n\t\}`).exec(cases)[1];
        const listed = [...block.matchAll(/"([^"]*)"|`([^`]*)`/g)].map(match => match[1] ?? match[2]);
        assert.deepEqual(samples, listed, name);
    }
    const rules = fs.readFileSync(goFile('sensitive.go'), 'utf8').split('func IsSensitivePath')[0].replace(/\/\/.*$/gm, '').split('package codehistory')[1].split(/^\)$/m)[1];
    const own = fs.readFileSync(path.join(__dirname, 'sensitive-model.js'), 'utf8');
    const names = [...rules.matchAll(/"([^"\n]*)"/g)].map(match => match[1]);
    assert.ok(names.length > 60, 'the lists are found');
    assert.deepEqual(names.filter(name => !own.includes(`'${name}'`)), []);
});
