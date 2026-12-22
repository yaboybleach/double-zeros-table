// Browsers slow down a page nobody is looking at. This keeps a hosted mission running for everyone else.
setInterval(() => postMessage(0), 50);
