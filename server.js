const { DatabaseSync } = require("node:sqlite");
const { readFileSync } = require("node:fs");
const db = new DatabaseSync(process.env.DB || "lager.db");
db.exec(
  "CREATE TABLE IF NOT EXISTS items(code TEXT PRIMARY KEY,name TEXT,place TEXT,qty INTEGER,version TEXT)",
);
const insert = db.prepare("INSERT INTO items VALUES(?,?,?,?,?)");
function replace(rows) {
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM items");
    for (const row of rows) insert.run(...row, crypto.randomUUID());
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
if (!db.prepare("SELECT 1 FROM items").get()) {
  const names = [
    "Versandkarton M",
    "Packband transparent 50 mm",
    "Luftpolsterfolie 50 m",
    "Etikettenrolle 100 × 150 mm",
    "Stretchfolie schwarz",
    "Versandtasche C4",
    "Packpapier 80 g",
    "Versandkarton L",
    "Klebebandabroller",
    "Füllmaterial Papier",
    "Palettenhaube",
    "Dokumententasche A5",
  ];
  replace(
    names.map((name, i) => [
      String(4006381333931 + i * 10),
      name,
      "ABC"[Math.floor(i / 4)] + "-0" + ((i % 4) + 1),
      [48, 120, null, 36, null, 72, 12][i] ?? null,
    ]),
  );
}
const files = {
  "/": "index.html",
  "/app.js": "app.js",
  "/style.css": "style.css",
  "/boxes.svg": "boxes.svg",
  "/icons.js": "node_modules/lucide/dist/umd/lucide.min.js",
  "/camera.js": "node_modules/@zxing/browser/umd/zxing-browser.min.js",
  "/excel.js": "node_modules/exceljs/dist/exceljs.min.js",
  "/inter.woff2":
    "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
};
// Single Node instance: choose and reserve synchronously before another request runs.
const reservations = new Map();
const leaseMs = 90000;
function expireReservations() {
  const now = Date.now();
  for (const [token, lease] of reservations)
    if (lease.until <= now) reservations.delete(token);
}
setInterval(expireReservations, 15000).unref();
function reserve(code) {
  expireReservations();
  let item;
  if (code === undefined) {
    const taken = new Set(Array.from(reservations.values(), (r) => r.code));
    const open = db
      .prepare("SELECT * FROM items WHERE qty IS NULL ORDER BY rowid")
      .iterate();
    let waiting = false;
    for (const row of open) {
      if (!taken.has(row.code)) {
        item = row;
        break;
      }
      waiting = true;
    }
    if (!item) return { waiting };
  } else {
    item = db.prepare("SELECT * FROM items WHERE code=?").get(code);
    if (!item || item.qty !== null) return { item };
  }
  const token = crypto.randomUUID();
  reservations.set(token, { code: item.code, until: Date.now() + leaseMs });
  return { item, token };
}
const clients = new Set();
setInterval(() => {
  for (const c of clients) c.write(": alive\n\n");
}, 15000);
const list = () => db.prepare("SELECT * FROM items ORDER BY rowid").all();
const snapshot = () =>
  JSON.stringify({
    revision: db
      .prepare("SELECT version FROM items ORDER BY rowid")
      .all()
      .map((r) => r.version)
      .join(""),
  });
const revision = () =>
  require("node:crypto").createHash("sha256").update(snapshot()).digest("hex");
const valid = (q) => q === null || (Number.isSafeInteger(q) && q >= 0);
require("node:http")
  .createServer(async (req, res) => {
    const path = req.url.split("?", 1)[0];
    const send = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(body));
    };
    try {
      if (Object.hasOwn(files, path)) {
        const type = {
          html: "text/html",
          css: "text/css",
          js: "text/javascript",
          svg: "image/svg+xml",
          woff2: "font/woff2",
        }[files[path].split(".").pop()];
        let data = readFileSync(files[path]);
        if (path === "/") {
          // A changed stylesheet or client gets its own URL on the next visit.
          data = data
            .toString()
            .replace(/"(\/(?:app\.js|style\.css))"/g, (_, asset) => {
              const hash = require("node:crypto")
                .createHash("sha256")
                .update(readFileSync(files[asset]))
                .digest("hex")
                .slice(0, 12);
              return `"${asset}?v=${hash}"`;
            });
        }
        res.writeHead(200, {
          "Content-Type": type,
          "Cache-Control": path === "/" ? "no-store" : "no-cache",
        });
        return res.end(data);
      }
      if (path === "/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          "X-Accel-Buffering": "no",
        });
        clients.add(res);
        res.on("close", () => clients.delete(res));
        return res.write("data: ready\n\n");
      }
      if (path === "/items")
        return send(200, { items: list(), revision: revision() });
      if (
        req.method !== "POST" ||
        req.headers["content-type"] !== "application/json"
      )
        return send(404, "Unbekannte Anfrage");
      let body = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        body += part;
        if (body.length > 10000000) return send(413, "Liste zu groß");
      }
      const { rows, code, qty, version, base, token } = JSON.parse(body);
      if (path === "/reserve") return send(200, reserve(code));
      if (path === "/release") return send(200, reservations.delete(token));
      if (path === "/renew") {
        expireReservations();
        const lease = reservations.get(token);
        if (lease) lease.until = Date.now() + leaseMs;
        return send(200, Boolean(lease));
      }
      if (path === "/import") {
        if (base !== revision())
          return send(409, "Liste wurde geändert. Bitte Import erneut prüfen.");
        if (
          !Array.isArray(rows) ||
          !rows.length ||
          rows.some(
            (r) =>
              !Array.isArray(r) ||
              r.length !== 4 ||
              !r[0] ||
              !r[1] ||
              r
                .slice(0, 3)
                .some((s) => typeof s !== "string" || s.length > 500) ||
              !valid(r[3]),
          )
        )
          return send(400, "Ungültige Artikeldaten");
        if (new Set(rows.map((r) => r[0])).size !== rows.length)
          return send(400, "Doppelte Barcodes in der Datei");
        replace(rows);
        reservations.clear();
      } else if (path === "/count" && valid(qty) && qty !== null) {
        if (
          !db
            .prepare(
              "UPDATE items SET qty=?,version=? WHERE code=? AND version=?",
            )
            .run(qty, crypto.randomUUID(), code, version).changes
        )
          return send(409, "Parallel geändert. Bitte aktuellen Wert prüfen.");
        for (const [key, lease] of reservations)
          if (lease.code === code) reservations.delete(key);
      } else return send(400, "Ungültige Eingabe");
      send(200, true);
      for (const c of clients) c.write("data: update\n\n");
    } catch (e) {
      send(400, "Anfrage konnte nicht verarbeitet werden");
    }
  })
  .listen(process.env.PORT || 3000, "0.0.0.0");
