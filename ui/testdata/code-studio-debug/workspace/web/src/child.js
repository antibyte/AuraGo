const text = `hello from ${process.argv[2]}`;
process.send({ text }); // stop in the child
