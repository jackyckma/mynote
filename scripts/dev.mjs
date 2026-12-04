import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = spawn(process.execPath, ["--experimental-strip-types", "--watch", "apps/server/src/index.ts"], {
  cwd: root,
  stdio: "inherit",
});
const web = spawn(process.execPath, [path.join(root, "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1"], {
  cwd: path.join(root, "apps/web"),
  stdio: "inherit",
});

function stop() {
  server.kill();
  web.kill();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of [server, web]) {
  child.on("exit", (code) => {
    stop();
    process.exit(code ?? 0);
  });
}
