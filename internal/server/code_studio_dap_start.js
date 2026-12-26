// Starts js-debug: node -e <this> <dapDebugServer.js> <socket> [host]
//
// js-debug knows no login: whoever reaches it starts programs as its user. It therefore
// listens on a socket in a folder that only this user can open, see codeStudioDAPJSDebug.
// "host" says that this is a computer of its own, reached over SSH. No backslash pairs in
// here: a fish login shell changes them.
{
  const [, server, socket, place] = process.argv;
  const children = require('child_process');
  const net = require('net');
  const os = require('os');
  const path = require('path');
  const { Transform } = require('stream');

  // Node 24 can no longer print the errors of js-debug as they are: the print fails, and a
  // program that does not start leaves the page without an answer.
  const complain = console.error;
  console.error = (error, ...more) => complain(error instanceof Error ? error.stack : error, ...more);

  // The first line says that js-debug listens. After it, stdout belongs to the relay.
  const say = console.log;
  console.log = (...line) => {
    console.log = console.error;
    say(...line);
  };

  // js-debug talks to the processes of the program through sockets in the temporary folder.
  // The program itself keeps the temporary folder it has.
  const folder = path.dirname(socket);
  os.tmpdir = () => folder;

  // Node opens a port for the debugger in every process of the program. Whoever knows its
  // address, which has a random part, controls the process. js-debug has it published on that
  // port; here it goes to stderr of the process and not on to the page.
  const { spawn } = children;
  const address = /^(Debugger (listening|ending) on ws:[/][/]127[.]0[.]0[.]1:.*|For help, see: https:[/][/]nodejs[.]org[/].*)\n/gm;
  children.spawn = (file, argv, options, ...more) => {
    const wanted = options?.env?.NODE_OPTIONS ?? '';
    const quiet = wanted.replaceAll('--inspect-publish-uid=http', '--inspect-publish-uid=stderr');
    if (quiet === wanted) return spawn(file, argv, options, ...more);
    const child = spawn(file, argv, { ...options, env: { ...options.env, NODE_OPTIONS: quiet } }, ...more);
    if (child.stderr) {
      child.stderr = child.stderr.pipe(new Transform({
        transform(chunk, _, done) {
          const text = Buffer.from(chunk.toString('latin1').replace(address, ''), 'latin1');
          done(null, text.length ? text : undefined);
        },
      }));
    }
    return child;
  };

  // The relay: connections to the socket over stdin and stdout, for a host that forwards no
  // sockets. A frame is a letter, the number of the connection and the length of the data
  // (four bytes each, big endian), then the data. "o" opens a connection and answers when it
  // is open, "d" carries data, "x" closes a connection or says that it is closed.
  const connections = new Map();
  const put = (kind, id, data = Buffer.alloc(0)) => {
    const head = Buffer.alloc(9);
    head.write(kind);
    head.writeUInt32BE(id, 1);
    head.writeUInt32BE(data.length, 5);
    process.stdout.write(Buffer.concat([head, data]));
  };
  const take = (kind, id, data) => {
    const connection = connections.get(id);
    if (kind === 'd') connection?.write(data);
    if (kind === 'x') connection?.end(() => connection.destroy());
    if (kind !== 'o' || connection) return;
    const opened = net.connect(socket, () => put('o', id));
    connections.set(id, opened);
    opened.on('data', (part) => put('d', id, part));
    opened.on('error', () => {}); // "close" follows
    opened.on('close', () => {
      connections.delete(id);
      put('x', id);
    });
  };
  let waiting = Buffer.alloc(0);
  process.stdin.on('data', (chunk) => {
    waiting = Buffer.concat([waiting, chunk]);
    while (waiting.length >= 9) {
      const end = 9 + waiting.readUInt32BE(5);
      if (waiting.length < end) return;
      take(String.fromCharCode(waiting[0]), waiting.readUInt32BE(1), waiting.subarray(9, end));
      waiting = waiting.subarray(end);
    }
  });
  // An AuraGo that has gone without a word ends nothing on the host any more. The program of
  // this session then ends here, and the shell that waits for this process removes the folder.
  if (place === 'host') process.stdin.on('end', () => process.kill(0, 'SIGTERM'));

  require(server);
}
