// Calls a function again and again, at most for a minute.
function receive(n) {
  const twice = n * 2;
  return twice; // stop here
}

let n = 0;
let total = 0;
const timer = setInterval(() => {
  n += 1;
  total += receive(n);
  if (n < 1200) return;
  clearInterval(timer);
  console.log('total', total);
}, 50);
