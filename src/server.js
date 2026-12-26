const http = require('http');
const createApp = require('./app');
const store = require('./store');
const auth = require('./auth');
const hub = require('./hub');
const { createSimulator } = require('./simulator');

async function main() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
  await store.init();
  await auth.seedUsers();
  await store.prune();
  const simulator = await createSimulator('demo');
  const server = http.createServer(createApp(simulator));
  hub.attach(server);
  const port = process.env.PORT || 4000;
  server.listen(port, () => {
    console.log(`Krikbuzz on port ${port}`);
    simulator.start();
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
