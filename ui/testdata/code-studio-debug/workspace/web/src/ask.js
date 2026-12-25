// Reads its input to the end.
console.log('Your name?');
process.stdin.on('data', (data) => console.log('hello', String(data).trim()));
process.stdin.on('end', () => console.log('end of the input'));
