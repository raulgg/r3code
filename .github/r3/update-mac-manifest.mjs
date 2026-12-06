// Rewrites sha512 and size in electron-builder's latest-mac.yml for the
// re-signed zip and DMG next to it, and drops blockMapSize (blockmaps removed).
// Usage: node update-mac-manifest.mjs <path/to/latest-mac.yml>
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const manifestPath = process.argv[2];
const dir = NodePath.dirname(manifestPath);
const digest = (name) =>
  NodeCrypto.createHash("sha512")
    .update(NodeFS.readFileSync(NodePath.join(dir, name)))
    .digest("base64");

const out = [];
let current; // file named by the closest `url:` or `path:` above
for (const line of NodeFS.readFileSync(manifestPath, "utf8").split("\n")) {
  const named = /^(\s*-?\s*)(url|path): (.+)$/u.exec(line);
  if (named) {
    current = named[3].trim().replace(/^['"]|['"]$/gu, "");
    out.push(line);
    continue;
  }
  if (/^\s*blockMapSize:/u.test(line)) continue;
  const sha = /^(\s*)sha512: /u.exec(line);
  if (sha && current) {
    out.push(`${sha[1]}sha512: ${digest(current)}`);
    continue;
  }
  const size = /^(\s*)size: /u.exec(line);
  if (size && current) {
    out.push(`${size[1]}size: ${NodeFS.statSync(NodePath.join(dir, current)).size}`);
    continue;
  }
  out.push(line);
}
NodeFS.writeFileSync(manifestPath, out.join("\n"));
console.log(out.join("\n"));
