import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [{
    name: "pocket-receipt-offline-shell",
    apply: "build",
    writeBundle({ dir = "dist" }) {
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
        .filter((file) => file !== "sw.js")
        .sort();
      const worker = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
      const hash = createHash("sha256").update(worker).update(JSON.stringify(files));
      for (const file of files) hash.update(readFileSync(join(dir, file)));
      const version = hash.digest("hex").slice(0, 16);
      const indexHash = createHash("sha256").update(readFileSync(join(dir, "index.html"))).digest("hex");
      writeFileSync(join(dir, "sw.js"),
        `const CACHE = "pocket-receipt-${version}";\nconst FILES = ${JSON.stringify(files)};\nconst INDEX_HASH = "${indexHash}";\n${worker}`);
    },
  }],
});
