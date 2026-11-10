// Starts the Next.js standalone server on WEB_CONCURRENCY processes (default 1).
// Node renders pages on one thread; extra workers let concurrent renders use more cores.
// The workers share port $PORT through node:cluster.
const cluster = require('node:cluster');

const workers = Math.max(1, Number.parseInt(process.env.WEB_CONCURRENCY ?? '1', 10) || 1);

if (workers === 1 || !cluster.isPrimary) {
  require('./server.js');
} else {
  let stopping = false;
  const recentExits = [];
  for (let i = 0; i < workers; i++) cluster.fork();

  cluster.on('exit', (worker, code, signal) => {
    if (stopping) {
      if (Object.keys(cluster.workers ?? {}).length === 0) process.exit(0);
      return;
    }
    const now = Date.now();
    recentExits.push(now);
    while (recentExits.length && now - recentExits[0] > 60_000) recentExits.shift();
    if (recentExits.length > workers * 3) {
      console.error('[cluster] workers keep exiting; stopping so the container restarts');
      process.exit(1);
    }
    console.error(`[cluster] worker ${worker.process.pid} exited (${signal ?? code}); starting a new one`);
    cluster.fork();
  });

  const stop = (signal) => {
    stopping = true;
    for (const w of Object.values(cluster.workers ?? {})) w?.process.kill(signal);
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}
