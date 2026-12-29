import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import tailwindcss from "@tailwindcss/vite";

/**
 * The journal page may only run its own scripts and only talk to its own
 * server, so nothing that sneaks onto the page can send entries elsewhere.
 * The slip checker needs three of these: WebAssembly to run, "self" to fetch
 * its engine from this site, and a blob worker, which obeys this same policy.
 * Build only: the dev server's live reload needs inline scripts.
 */
function journalPolicy(api: string): Plugin {
  const policy = [
    "default-src 'none'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src blob:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data:",
    `connect-src 'self' ${api}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  return {
    name: "journal-policy",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (html, { path: page }) =>
        page.startsWith("/journal/")
          ? html.replace(/(<meta charset="UTF-8" \/>)/, `$1\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`)
          : html,
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, "VITE_");
  return {
    plugins: [react(), tailwindcss(), journalPolicy(env.VITE_JOURNAL_API ?? "https://api.bhawargujral.com")],
    base: "/",
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    // Harper has a Node-only import inside; an inline worker has to be a single file.
    worker: { rollupOptions: { output: { inlineDynamicImports: true } } },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, "index.html"),
          journal: path.resolve(__dirname, "journal/index.html"),
        },
      },
    },
  };
});
