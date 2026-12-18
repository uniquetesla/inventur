const $ = (id) => document.getElementById(id);
const scan = $("scan"),
  modal = $("modal"),
  searchBox = $("search");
let items = [],
  revision,
  filter = 0,
  page = 0,
  current,
  controls,
  session = 0,
  busy = false,
  pendingRefresh = Promise.resolve();
const icons = () => lucide.createIcons();
const escapeHTML = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const openItems = () => items.filter((i) => i.qty === null);
function render() {
  const n = items.length,
    left = openItems().length,
    total = n - left;
  const percent = Math.round((total * 100) / (n || 1));
  $("stats").innerHTML = `<b>${percent}%</b>`;
  $("stats").style.setProperty("--filled", percent + "%");
  $("summary").textContent = `${total} von ${n} gezählt`;
  $("remaining").textContent = left
    ? `${left} offen`
    : "Inventur abgeschlossen";
  $("guide").disabled = !left;
  $("filters").innerHTML = ["Alle", "Offen", "Gezählt"]
    .map(
      (name, i) =>
        `<button class="${filter === i ? "active" : ""}" data-index="${i}">${name}<span>${[n, left, total][i]}</span></button>`,
    )
    .join("");
  const term = searchBox.value.trim().toLowerCase();
  const matches = items.filter(
    (i) =>
      (!filter || (filter === 1) === (i.qty === null)) &&
      [i.name, i.code, i.place].some((s) => s.toLowerCase().includes(term)),
  );
  const last = Math.max(0, Math.ceil(matches.length / 30) - 1);
  page = Math.min(page, last);
  const visible = matches.slice(page * 30, page * 30 + 30);
  $("rows").innerHTML = visible
    .map((i) => {
      const [name, code, place] = [i.name, i.code, i.place].map(escapeHTML);
      return `<tr tabindex="0"><td><i data-lucide="package"></i>${name}<small>${code}${place ? " · " + place : ""}</small></td><td>${code}</td><td>${place || "–"}</td><td>${i.qty ?? "–"}</td><td><span class="badge ${i.qty === null ? "" : "done"}">${i.qty === null ? "Offen" : "Gezählt"}</span></td><td><i data-lucide="chevron-right"></i></td></tr>`;
    })
    .join("");
  Array.from($("rows").children).forEach((row, i) => {
    row.onclick = () => count(visible[i]);
    row.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        row.click();
      }
    };
  });
  $("pages").innerHTML =
    matches.length +
    " Artikel" +
    (last
      ? `<button id="prev" ${page ? "" : "disabled"}>←</button>${page + 1} / ${last + 1}<button id="next" ${page === last ? "disabled" : ""}>→</button>`
      : "");
  if (last) {
    $("prev").onclick = () => {
      page--;
      render();
    };
    $("next").onclick = () => {
      page++;
      render();
    };
  }
  icons();
}
$("filters").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) {
    filter = +b.dataset.index;
    page = 0;
    render();
  }
};
searchBox.oninput = () => {
  page = 0;
  render();
};
function focusScan() {
  if (!modal.open && document.activeElement !== searchBox)
    scan.focus({ preventScroll: true });
}
window.onfocus = focusScan;
document.addEventListener("click", (e) => {
  if (!e.target.closest("label,dialog")) focusScan();
});
// Keyboard scanners send a burst of characters followed by Enter or Tab.
// Preserve the current search when the burst matches an article number.
const scannerGap = 80;
let burst = null;
document.addEventListener("focusin", () => { burst = null; });
window.addEventListener("blur", () => { burst = null; });
document.addEventListener("keydown", (e) => {
  if (modal.open || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.repeat) {
    burst = null;
    return;
  }
  if (e.key === "Shift") return;
  if (burst && e.timeStamp - burst.last > scannerGap) burst = null;
  if (e.target === searchBox && e.key.length === 1) {
    burst ??= { code: "", original: searchBox.value, page };
    burst.code += e.key;
    burst.last = e.timeStamp;
    return;
  }
  const candidate = burst;
  burst = null;
  if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
    if (e.target === searchBox && candidate?.code.length >= 3 &&
        items.some(item => item.code === candidate.code)) {
      e.preventDefault();
      searchBox.value = candidate.original;
      page = candidate.page;
      render();
      lookup(candidate.code);
    } else if (e.target === scan && scan.value.trim()) {
      e.preventDefault();
      lookup(scan.value);
    }
    return;
  }
  if (e.key === "Escape") {
    searchBox.blur();
    focusScan();
  }
  if (e.key.length === 1 && e.target !== scan && e.key !== " ") {
    // Capture the first character even if the focused control is a button.
    e.preventDefault();
    focusScan();
    scan.value = e.key;
  }
}, true);
let retryGuide;
async function reservation(action, body) {
  const response = await fetch("/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: action === "release",
  });
  if (!response.ok) throw Error();
  return response.json();
}
function release(token) {
  if (token) reservation("release", { token }).catch(() => {});
}
function renew() {
  const token = current?.token;
  if (!token || busy) return;
  reservation("renew", { token })
    .then((active) => {
      if (!active && token === current?.token && !busy) {
        if (current.guided) guide();
        else refresh().catch(offline);
      }
    })
    .catch(offline);
}
setInterval(renew, 20000);
window.addEventListener("pagehide", () => release(current?.token));
window.addEventListener("pageshow", (e) => {
  if (e.persisted && current) closeMenu();
});
function stop() {
  clearTimeout(retryGuide);
  release(current?.token);
  session++;
  controls?.stop();
  controls = null;
  current = null;
}
function show(title, html) {
  stop();
  modal.className = "";
  $("heading").textContent = title;
  $("content").innerHTML = html;
  $("error").textContent = "";
  if (!modal.open) modal.showModal();
  icons();
}
function closeMenu() {
  stop();
  modal.close();
  focusScan();
}
$("closeBtn").onclick = () => {
  if (!busy) closeMenu();
};
modal.oncancel = (e) => {
  e.preventDefault();
  if (!busy) closeMenu();
};
function info(message) {
  show(message, '<button class="primary" id="ok">Weiter</button>');
  $("ok").onclick = closeMenu;
  $("ok").focus();
}
function lookup(value) {
  const found = items.find((i) => i.code === value.trim());
  scan.value = "";
  if (found) count(found);
  else info("Keine passende Artikelnummer gefunden");
}
$("scanner").onsubmit = (e) => {
  e.preventDefault();
  if (scan.value.trim()) lookup(scan.value);
};
function guide() {
  return count();
}
$("guide").onclick = guide;
async function count(selected) {
  const guided = !selected;
  show(
    guided ? "Geführte Zählung" : selected.name,
    '<p id="loading">Artikel wird geladen …</p>',
  );
  const id = session;
  let result;
  try {
    result = await reservation("reserve", { code: selected?.code });
  } catch {
    if (session === id)
      info("Verbindung unterbrochen. Bitte erneut versuchen.");
    return;
  }
  const { item, token, waiting } = result;
  if (session !== id) return release(token);
  if (waiting) {
    $("loading").textContent =
      "Alle offenen Artikel sind in Bearbeitung. Sobald einer frei wird, geht es automatisch weiter.";
    retryGuide = setTimeout(guide, 2000);
    return;
  }
  if (!item)
    return info(guided ? "Alle Artikel gezählt" : "Artikel nicht gefunden");
  show(
    item.name,
    `<p id="details"></p><label for="qty">Stückzahl</label>
    <input id="qty" inputmode="none" autocomplete="off" maxlength="15">
    <div id="pad">${["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"].map((k) => "<button>" + k + "</button>").join("")}</div>
    <button class="primary" id="save">${guided ? "Speichern und weiter" : "Speichern"} <i data-lucide="corner-down-left"></i></button>`,
  );
  current = { ...item, guided, token };
  updateDetails();
  const q = $("qty");
  q.focus();
  q.oninput = () => (q.value = q.value.replace(/\D/g, ""));
  $("pad").onclick = (e) => {
    if (e.target.tagName !== "BUTTON") return;
    const k = e.target.textContent;
    q.value =
      k === "C"
        ? ""
        : k === "⌫"
          ? q.value.slice(0, -1)
          : (q.value + k).slice(0, 15);
    q.focus();
  };
  q.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      $("save").click();
    }
  };
  $("save").onclick = async () => {
    if (busy) return;
    if (!q.value) {
      if (current.qty === null) {
        $("error").textContent = "Bitte Stückzahl eingeben.";
        q.focus();
        return;
      }
      return guided ? guide() : closeMenu();
    }
    await submit(
      "/count",
      { code: item.code, qty: Number(q.value), version: current.version },
      guided,
    );
  };
}
function updateDetails() {
  modal.classList.toggle("repeat", !current.guided && current.qty !== null);
  $("details").textContent = [
    current.place,
    current.code,
    current.guided ? "Geführt · " + openItems().length + " offen" : "",
    current.qty === null ? "" : "Zuletzt " + current.qty + " Stück",
  ]
    .filter(Boolean)
    .join(" · ");
  $("qty").placeholder = current.qty ?? "–";
}
// A save must wait for its own snapshot even when an SSE update arrives.
function refresh() {
  pendingRefresh = pendingRefresh.then(loadItems, loadItems);
  return pendingRefresh;
}
async function loadItems() {
  const data = await (await fetch("/items")).json();
  items = data.items;
  revision = data.revision;
  render();
  if (current) {
    const fresh = items.find((i) => i.code === current.code);
    if (!fresh || fresh.name !== current.name || fresh.place !== current.place)
      return info("Artikelliste geändert");
    if (current.guided && fresh.qty !== null) {
      if (!busy) guide();
      return;
    }
    if (current.version !== fresh.version) {
      if (!$("qty").value) Object.assign(current, fresh);
      else current.qty = fresh.qty;
      updateDetails();
    }
  }
}
async function submit(path, payload, guided = false) {
  busy = true;
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const message = await response.json();
    await refresh();
    if (
      guided &&
      response.status === 409 &&
      items.some((i) => i.code === payload.code && i.qty !== null)
    )
      return guide();
    if (!response.ok) {
      if (current && response.status === 409)
        current.version = items.find((i) => i.code === current.code)?.version;
      $("error").textContent = message;
      return;
    }
    guided ? guide() : closeMenu();
  } catch {
    $("error").textContent = "Verbindung unterbrochen. Bitte Bestand prüfen.";
  } finally {
    busy = false;
  }
}
const events = new EventSource("/events");
function offline() {
  $("live").className = "";
  $("live").textContent = "Getrennt";
}
events.onerror = offline;
events.onmessage = async () => {
  try {
    await refresh();
    $("live").className = "ok";
    $("live").textContent = "Live-Sync";
  } catch {
    offline();
  }
};
refresh().catch(offline);
document.onvisibilitychange = () => {
  if (!document.hidden) {
    renew();
    refresh().catch(offline);
    focusScan();
  }
};
$("camera").onclick = async () => {
  show(
    "Barcode oder QR-Code",
    `
    <div class="viewfinder"><video id="video" muted playsinline></video></div>
    <p>Richte die Kamera auf den Code mit der Artikelnummer.</p>
    <button id="choose"><i data-lucide="image"></i>Bild auswählen</button>
    <input id="photo" type="file" accept="image/*" hidden>`,
  );
  const id = session;
  const photo = $("photo");
  $("choose").onclick = () => photo.click();
  photo.onchange = async () => {
    const file = photo.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const reader = new ZXingBrowser.BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(url);
      if (session === id) lookup(result.getText());
    } catch {
      if (session === id)
        $("error").textContent =
          "Kein lesbarer Code im Bild. Bitte ein anderes Bild wählen.";
    } finally {
      URL.revokeObjectURL(url);
      photo.value = "";
    }
  };
  try {
    if (!navigator.mediaDevices) throw Error();
    const reader = new ZXingBrowser.BrowserMultiFormatReader();
    const stream = await reader.decodeFromConstraints(
      {
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      },
      $("video"),
      (result, err, c) => {
        if (id !== session) return c.stop();
        if (result) {
          c.stop();
          lookup(result.getText());
        }
      },
    );
    if (id === session) controls = stream;
    else stream.stop();
  } catch {
    if (id === session) {
      $("video").parentElement.hidden = true;
      $("error").textContent =
        "Kamera nicht verfügbar. Bitte HTTPS und Kamerafreigabe prüfen.";
    }
  }
};
async function download(template = false) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Inventur");
  const headers = ["Artikelnummer", "Artikelname"];
  if (!template) headers.push("Menge");
  sheet.addRow(headers);
  if (!template) {
    for (const i of items) sheet.addRow([i.code, i.name, i.qty]);
  }
  sheet.columns.forEach((c, i) => (c.width = [24, 42, 16][i]));
  sheet.getColumn(1).numFmt = "@";
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF6643E7" },
  };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
  a.download = template ? "Inventur-Artikelvorlage.xlsx" : "Inventur.xlsx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
$("download").onclick = () => download();
$("upload").onclick = () => {
  show(
    "Excel-Import",
    `<p>So sieht die erste Zeile der Excel-Vorlage aus.</p>
  <div class="columns"><b>Artikelnummer</b><b>Artikelname</b></div>
  <button id="template"><i data-lucide="file-spreadsheet"></i>Vorlage herunterladen (.xlsx)</button>
  <p>Artikelnummern als Text speichern, damit führende Nullen erhalten bleiben. Der Export ergänzt die Menge.</p>
  <p><strong>Der Import ersetzt die gesamte Liste.</strong> Enthält die Datei Mengen, werden sie übernommen.</p>
  <input id="file" type="file" accept=".xlsx"><button id="apply" class="primary" disabled>Liste ersetzen</button>`,
  );
  const base = revision,
    id = session;
  $("template").onclick = () => download(true);
  const apply = $("apply"),
    input = $("file");
  input.onchange = async () => {
    apply.disabled = true;
    $("error").textContent = "";
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    try {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(await file.arrayBuffer());
      const sheet = book.worksheets[0],
        headers = {};
      sheet
        .getRow(1)
        .eachCell((cell, n) => (headers[cell.text.trim().toLowerCase()] = n));
      const code = headers.artikelnummer || headers.barcode || headers.ean;
      const name =
        headers.artikelname || headers.artikel || headers.bezeichnung;
      if (!code || !name)
        throw Error(
          "Artikelnummer oder Artikelname fehlen oder sind falsch benannt.",
        );
      const rows = [];
      sheet.eachRow((row, n) => {
        if (n === 1) return;
        const value = (c) => (c ? row.getCell(c).text.trim() : "");
        const q = value(headers.menge);
        if (!value(code) || !value(name) || !/^\d*$/.test(q))
          throw Error("Ungültige Daten in Zeile " + n);
        rows.push([
          value(code),
          value(name),
          value(headers.lagerplatz),
          q === "" ? null : Number(q),
        ]);
      });
      if (!rows.length) throw Error("Keine Artikel gefunden");
      apply.textContent = "Liste durch " + rows.length + " Artikel ersetzen";
      apply.disabled = false;
      apply.onclick = () => {
        if (!busy) submit("/import", { rows, base });
      };
    } catch (e) {
      if (session === id)
        $("error").textContent = "Import fehlgeschlagen. " + e.message;
    } finally {
      input.disabled = false;
    }
  };
};
icons();
focusScan();
