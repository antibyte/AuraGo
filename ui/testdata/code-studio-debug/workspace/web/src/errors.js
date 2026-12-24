// One error that is handled and one that is not.
function parse(text) {
  return JSON.parse(text); // throws
}

try {
  parse('no json');
} catch (problem) {
  console.log('handled:', problem.name);
}
parse('again');
