import { createServer } from "node:http"
import { createReadStream, statSync } from "node:fs"
import { extname, resolve, sep } from "node:path"

const contentTypes = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".woff2": "font/woff2",
  ".zip": "application/zip", ".svg": "image/svg+xml",
}

export function staticServer(root, base = "") {
  const directory = resolve(root)
  return createServer((request, response) => {
    try {
      const url = new URL(request.url, "http://localhost")
      const pathname = decodeURIComponent(url.pathname)
      const relative = pathname.startsWith(base + "/") ? pathname.slice(base.length) : pathname
      const file = resolve(directory, "." + (relative.endsWith("/") ? relative + "index.html" : relative))
      if (!file.startsWith(directory + sep) || !statSync(file).isFile()) throw new Error("Missing")
      response.setHeader("Content-Type", contentTypes[extname(file)] ?? "application/octet-stream")
      createReadStream(file).pipe(response)
    } catch {
      response.statusCode = 404
      response.end("Not found")
    }
  })
}

if (process.argv[1]?.endsWith("serve.js")) {
  staticServer("dist", "/studio").listen(4174, "127.0.0.1")
}
