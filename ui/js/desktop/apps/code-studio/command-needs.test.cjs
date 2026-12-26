const assert = require('node:assert/strict');
const { test } = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const { packagesOfCommand, compilerOf, programsOf } = pureModel('command-needs.js');

test('only a command that needs the packages of its project waits for them', () => {
    const table = {
        node: ['npm run dev', 'npm start', 'npm test -- --watch', 'pnpm dev', 'yarn dev', 'bun run dev', 'yarn run "a b"', 'npx vitest', 'node server.js', 'node ./scripts/a.mjs --port 80', 'node --watch server.js', 'node --env-file .env server.js',
            'node --test', 'node --test-reporter=spec --test tests/', 'PORT=3000 npm run dev', 'env PORT=3000 node server.js', 'exec node server.js', './node_modules/.bin/vite', 'go generate ./... && npm run build', 'npm run build; go run .', 'bun test'],
        python: ['python3 app.py', 'python app/main.py --x', '.venv/bin/python app.py', '.venv/bin/uvicorn main:app', 'python3 -m uvicorn main:app', 'python3 -m unittest', 'python3 -u -X dev app.py', 'uvicorn main:app', 'pytest', 'poetry run app', 'FLASK_ENV=dev flask run'],
        '': ['go run .', "go run './cmd/a b'", 'make', 'make npm', 'sh run.sh', './run.sh', 'cargo run', 'echo npm run dev', "echo 'x; npm run dev'", 'npm install', 'npm ci && npm run dev', 'npm create vite', 'yarn', 'yarn install', 'pnpm add vite',
            'npm --version', 'npm --prefix web run dev', 'pnpm --filter web dev', 'cd web && npm run dev', 'node', 'node --version', "node -e 'console.log(1)'", 'node /usr/lib/tool.js', 'node ../other/a.js', 'npx --yes serve', 'python3', 'python3 --version',
            'python3 -c "print(1)"', 'python3 -m venv .venv', 'python3 -m http.server', 'python3 -m pip install -r requirements.txt && python3 app.py', '.venv/bin/pip install x', 'uv run app.py', 'python3 /opt/x.py', '', '(npm run dev)', 'docker compose up', 'nodemon']
    };
    Object.entries(table).forEach(([need, lines]) => lines.forEach(line => assert.equal(packagesOfCommand(line), need, line)));
});

test('the programs of a line, whatever stands in front of them', () => {
    const table = {
        'npm ci && PORT=1 go run .': ['npm', 'go'], 'env A=1 cross-env B=2 node a.js': ['node'], './run.sh': ['./run.sh'], '': [], 'cd web && npm run dev': ['cd', 'npm']
    };
    Object.entries(table).forEach(([line, programs]) => assert.deepEqual([...programsOf(line)], programs, line));
});

test('who compiles before the program says a word', () => {
    const table = {
        Go: ['go run .', "go run './cmd/a b'", 'PORT=1 go run .', 'cd api && go run ./cmd/server', 'go test -json ./...', 'time go build && ./app'],
        Cargo: ['cargo run --bin api', 'cargo test', 'env RUST_LOG=info cargo r'],
        '': ['go version', 'go', 'cargo', 'cargo --version', 'npm run dev', 'echo go run', 'echo "x; go run ."', './go run', '', undefined, 'python3 main.py']
    };
    Object.entries(table).forEach(([tool, lines]) => lines.forEach(line => assert.equal(compilerOf(line), tool, line)));
});
