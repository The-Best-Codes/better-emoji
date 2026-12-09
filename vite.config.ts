import { defineConfig, type Plugin } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { cn } from "cn/vite";
import fs from "node:fs";

const data = JSON.parse(
  fs.readFileSync(new URL("./src/data.json", import.meta.url), "utf8"),
);
process.env.VITE_DATA_HASH = data.hash;

function inlineAll(): Plugin {
  return {
    name: "inline-all",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const html = bundle["index.html"];
      if (!html || html.type !== "asset") return;
      let src = String(html.source);
      for (const [name, chunk] of Object.entries(bundle)) {
        if (chunk.type === "chunk" && chunk.isEntry) {
          const re = new RegExp(
            `<script type="module" crossorigin src="[^"]*${name}"></script>`,
          );
          const code = chunk.code.replace(/<\/script/g, "<\\/script");
          src = src.replace(re, () => `<script type="module">${code}</script>`);
          delete bundle[name];
        } else if (chunk.type === "asset" && name.endsWith(".css")) {
          const re = new RegExp(
            `<link rel="stylesheet" crossorigin href="[^"]*${name}">`,
          );
          src = src.replace(re, () => `<style>${String(chunk.source)}</style>`);
          delete bundle[name];
        }
      }
      html.source = src;
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [
    cn({
      content: ["src/**/*.{ts,tsx}"],
      out: "src/lib/cn-tables.ts",
      css: "src/index.css",
    }),
    solid(),
    tailwindcss(),
    inlineAll(),
  ],
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  build: {
    target: "es2022",
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
  },
});
