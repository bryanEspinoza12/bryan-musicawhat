// Imprime 1 si hay que volver a preparar la web (no hay build o el código cambió), si no 0.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
let built = 0;
try {
  built = fs.statSync(path.join(root, ".next-prod", "BUILD_ID")).mtimeMs;
} catch {
  process.stdout.write("1");
  process.exit(0);
}

let newest = 0;
function walk(p) {
  let st;
  try {
    st = fs.statSync(p);
  } catch {
    return;
  }
  if (st.isDirectory()) for (const f of fs.readdirSync(p)) walk(path.join(p, f));
  else newest = Math.max(newest, st.mtimeMs);
}
for (const p of ["app", "components", "lib", "remotion", "next.config.mjs", ".env.local", "package.json"]) walk(path.join(root, p));

process.stdout.write(newest > built ? "1" : "0");
