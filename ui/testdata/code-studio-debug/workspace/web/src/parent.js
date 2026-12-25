// Starts another Node process and waits for it.
const { fork } = require('node:child_process');

const child = fork(`${__dirname}/child.js`, ['hubble']);
child.on('message', (message) => console.log('the child says', message.text)); // stop in the parent
child.on('close', (code) => console.log('the child ended with', code));
