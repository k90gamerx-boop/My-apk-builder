import { createStudioServer } from './src/server/appServer.mjs';

const port = parseInt(process.env.PORT || '4173', 10);
const host = process.env.HOST || '127.0.0.1';

const { server, getCapabilities } = await createStudioServer();

server.listen(port, host, () => {
  const addr = server.address();
  const caps = getCapabilities();
  console.log(`Web2APK Studio running at http://${host}:${addr.port}`);
  console.log(
    `Capabilities -> Node ${caps.node} | PHP CLI: ${caps.php.available ? 'ready' : 'basic fallback'} | esbuild: ${caps.esbuild.available ? 'ready' : 'built-in TSX'} | Local Android SDK: ${caps.androidLocalTools.ready ? 'ready' : 'cloud build / zip export'}`
  );
});

const shutdown = () => {
  server.close(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
