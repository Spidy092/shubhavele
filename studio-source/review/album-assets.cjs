// Only the three review outputs below are mounted. Never serve the source root.
const path = require("node:path"),
  fs = require("node:fs/promises");
module.exports = async function reviewAssets() {
  const base = path.resolve(__dirname, "../album");
  const { outputFiles } = await require("esbuild").build({
    entryPoints: [path.join(base, "desk-entry.mjs")],
    platform: "browser",
    bundle: true,
    format: "esm",
    write: false,
  });
  const files = new Map([
    [
      "/desk/album/",
      ["text/html", await fs.readFile(path.join(base, "desk-entry.html"))],
    ],
    ["/desk/album/editor.js", ["text/javascript", outputFiles[0].contents]],
    [
      "/desk/album/style.css",
      ["text/css", await fs.readFile(path.join(base, "style.css"))],
    ],
  ]);
  return (req) => {
    const file = files.get(new URL(req.url).pathname);
    if (!file) return new Response(null, { status: 404 });
    return new Response(file[1], {
      headers: {
        "content-type": file[0] + "; charset=utf-8",
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "content-security-policy":
          "default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      },
    });
  };
};
