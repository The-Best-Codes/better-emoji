import { defineConfig, type Plugin } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";

const data = JSON.parse(
  fs.readFileSync(new URL("./src/data.json", import.meta.url), "utf8"),
);
process.env.VITE_DATA_HASH = data.hash;

function inlineCss(): Plugin {
  return {
    name: "inline-css",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const html = bundle["index.html"];
      if (!html || html.type !== "asset") return;
      let src = String(html.source);
      for (const [name, chunk] of Object.entries(bundle)) {
        if (chunk.type !== "asset" || !name.endsWith(".css")) continue;
        const re = new RegExp(
          `<link rel="stylesheet" crossorigin href="[^"]*${name}">`,
        );
        if (!re.test(src))
          throw new Error(`stylesheet link for ${name} not found`);
        src = src.replace(re, () => `<style>${String(chunk.source)}</style>`);
        delete bundle[name];
      }
      html.source = src;
    },
  };
}

const LAZY_UI =
  /\/src\/ui\/|\/node_modules\/(@kobalte|@solid-primitives|solid-sonner)\//;
const STORE_FACADE = "\0lazy-ui-solid";

function lazyStore(): Plugin {
  return {
    name: "lazy-store",
    apply: "build",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "solid-js" && importer && LAZY_UI.test(importer))
        return STORE_FACADE;
    },
    load(id) {
      if (id === STORE_FACADE)
        return `export * from "solid-js";
export { createStore, createProjection, createOptimisticStore } from "@solidjs/signals";`;
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [lazyStore(), solid(), tailwindcss(), inlineCss()],
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  build: {
    target: "es2022",
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
  },
});
