const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";
const DB_PATH = path.join(__dirname, "licenses.json");

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

function loadDb() {
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify({ licenses: [], bannedHwids: [] }, null, 2));
  }

  const db = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));

  if (!Array.isArray(db.licenses)) db.licenses = [];
  if (!Array.isArray(db.bannedHwids)) db.bannedHwids = [];

  return db;
}

function saveDb(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function isExpired(expiresAt) {
  if (!expiresAt || expiresAt === "never") return false;
  return expiresAt < todayISO();
}

function makeKey() {
  const raw = crypto.randomBytes(12).toString("hex").toUpperCase();
  return raw.match(/.{1,4}/g).join("-");
}

function requireAdmin(req, res, next) {
  const pass = req.query.pass || req.body.pass || req.headers["x-admin-password"];
  if (pass !== ADMIN_PASSWORD) {
    return res.status(401).send("Brak dostępu. Dodaj ?pass=twoje_haslo_admina");
  }
  next();
}

function shortHwid(hwid) {
  if (!hwid) return "-";
  return hwid.length > 24 ? hwid.slice(0, 24) + "..." : hwid;
}

function isHwidBanned(db, hwid) {
  return db.bannedHwids.some(b => b.hwid === hwid);
}

app.get("/", (req, res) => {
  res.send(`
    <h2>Fanfax License Server</h2>
    <p>API działa.</p>
    <p>Panel: <code>/admin?pass=HASLO</code></p>
  `);
});

app.post("/api/verify", (req, res) => {
  const { licenseKey, hwid, modVersion } = req.body || {};

  if (!licenseKey || !hwid) {
    return res.json({
      valid: false,
      reason: "Brak licenseKey albo HWID"
    });
  }

  const db = loadDb();

  if (isHwidBanned(db, hwid)) {
    return res.json({
      valid: false,
      reason: "HWID zbanowany"
    });
  }

  const license = db.licenses.find(l => String(l.key).trim() === String(licenseKey).trim());

  if (!license) {
    return res.json({ valid: false, reason: "Licencja nie istnieje" });
  }

  if (!license.active) {
    return res.json({ valid: false, reason: "Licencja zablokowana" });
  }

  if (isExpired(license.expiresAt)) {
    return res.json({ valid: false, reason: "Licencja wygasła" });
  }

  if (!license.hwid) {
    license.hwid = hwid;
    license.firstUsedAt = new Date().toISOString();
    saveDb(db);
  }

  if (license.hwid !== hwid) {
    return res.json({ valid: false, reason: "HWID nie pasuje" });
  }

  license.lastCheckAt = new Date().toISOString();
  license.lastModVersion = modVersion || "";
  saveDb(db);

  return res.json({
    valid: true,
    user: license.user || "User",
    expiresAt: license.expiresAt || "never",
    reason: "OK"
  });
});

app.get("/admin", requireAdmin, (req, res) => {
  const db = loadDb();
  const pass = req.query.pass;

  const licenseRows = db.licenses.map(l => {
    const hwid = l.hwid || "";
    const banned = hwid && isHwidBanned(db, hwid);

    return `
      <tr>
        <td><code>${l.key}</code></td>
        <td>${l.user || ""}</td>
        <td>${l.active ? "ON" : "OFF"}</td>
        <td>${l.expiresAt || "never"}</td>
        <td title="${hwid}" style="max-width:260px;word-break:break-all">${shortHwid(hwid)}</td>
        <td>${banned ? "<b style='color:#ff6b6b'>BAN</b>" : "-"}</td>
        <td>
          <form method="POST" action="/admin/toggle" style="display:inline">
            <input type="hidden" name="pass" value="${pass}">
            <input type="hidden" name="key" value="${l.key}">
            <button>${l.active ? "Zablokuj licencję" : "Odblokuj licencję"}</button>
          </form>

          <form method="POST" action="/admin/reset-hwid" style="display:inline">
            <input type="hidden" name="pass" value="${pass}">
            <input type="hidden" name="key" value="${l.key}">
            <button>Reset HWID</button>
          </form>

          ${hwid ? `
          <form method="POST" action="/admin/ban-hwid" style="display:inline">
            <input type="hidden" name="pass" value="${pass}">
            <input type="hidden" name="hwid" value="${hwid}">
            <input type="hidden" name="reason" value="Ban z licencji ${l.key}">
            <button>Ban HWID</button>
          </form>
          ` : ""}

          <form method="POST" action="/admin/delete" style="display:inline" onsubmit="return confirm('Usunąć licencję?')">
            <input type="hidden" name="pass" value="${pass}">
            <input type="hidden" name="key" value="${l.key}">
            <button>Usuń</button>
          </form>
        </td>
      </tr>
    `;
  }).join("");

  const bannedRows = db.bannedHwids.map(b => `
    <tr>
      <td title="${b.hwid}" style="word-break:break-all"><code>${b.hwid}</code></td>
      <td>${b.reason || ""}</td>
      <td>${b.createdAt || ""}</td>
      <td>
        <form method="POST" action="/admin/unban-hwid" style="display:inline">
          <input type="hidden" name="pass" value="${pass}">
          <input type="hidden" name="hwid" value="${b.hwid}">
          <button>Unban HWID</button>
        </form>
      </td>
    </tr>
  `).join("");

  res.send(`
    <html>
    <head>
      <meta charset="UTF-8">
      <title>Fanfax License Admin</title>
      <style>
        body{font-family:Arial;background:#10131a;color:#e5e7eb;padding:30px}
        input,button{padding:8px;margin:4px;background:#1f2937;color:white;border:1px solid #374151}
        table{border-collapse:collapse;width:100%;margin-top:20px;margin-bottom:35px}
        th,td{border:1px solid #374151;padding:8px;text-align:left}
        th{background:#111827}
        button{cursor:pointer}
        .box{background:#111827;padding:16px;border:1px solid #374151;margin:14px 0}
        code{color:#93c5fd}
      </style>
    </head>
    <body>
      <h1>Fanfax License Admin</h1>

      <div class="box">
        <h3>Nowa licencja</h3>
        <form method="POST" action="/admin/create">
          <input type="hidden" name="pass" value="${pass}">
          <input name="user" placeholder="Nazwa usera" required>
          <input name="expiresAt" placeholder="YYYY-MM-DD albo never" value="2099-12-31">
          <button>Generuj</button>
        </form>
      </div>

      <div class="box">
        <h3>Ręczny ban HWID</h3>
        <form method="POST" action="/admin/ban-hwid">
          <input type="hidden" name="pass" value="${pass}">
          <input name="hwid" placeholder="HWID do bana" style="width:420px" required>
          <input name="reason" placeholder="Powód" value="Manual ban">
          <button>Ban HWID</button>
        </form>
      </div>

      <h2>Licencje</h2>
      <table>
        <tr>
          <th>Key</th><th>User</th><th>Status</th><th>Expires</th><th>HWID</th><th>HWID status</th><th>Akcje</th>
        </tr>
        ${licenseRows}
      </table>

      <h2>Zbanowane HWID</h2>
      <table>
        <tr>
          <th>HWID</th><th>Powód</th><th>Data</th><th>Akcje</th>
        </tr>
        ${bannedRows || "<tr><td colspan='4'>Brak banów HWID</td></tr>"}
      </table>
    </body>
    </html>
  `);
});

app.post("/admin/create", requireAdmin, (req, res) => {
  const db = loadDb();
  const key = makeKey();

  db.licenses.push({
    key,
    user: req.body.user || "User",
    active: true,
    hwid: "",
    expiresAt: req.body.expiresAt || "2099-12-31",
    createdAt: new Date().toISOString()
  });

  saveDb(db);
  res.redirect(`/admin?pass=${encodeURIComponent(req.body.pass)}`);
});

app.post("/admin/toggle", requireAdmin, (req, res) => {
  const db = loadDb();
  const license = db.licenses.find(l => l.key === req.body.key);
  if (license) license.active = !license.active;
  saveDb(db);
  res.redirect(`/admin?pass=${encodeURIComponent(req.body.pass)}`);
});

app.post("/admin/reset-hwid", requireAdmin, (req, res) => {
  const db = loadDb();
  const license = db.licenses.find(l => l.key === req.body.key);
  if (license) license.hwid = "";
  saveDb(db);
  res.redirect(`/admin?pass=${encodeURIComponent(req.body.pass)}`);
});

app.post("/admin/delete", requireAdmin, (req, res) => {
  const db = loadDb();
  db.licenses = db.licenses.filter(l => l.key !== req.body.key);
  saveDb(db);
  res.redirect(`/admin?pass=${encodeURIComponent(req.body.pass)}`);
});

app.post("/admin/ban-hwid", requireAdmin, (req, res) => {
  const db = loadDb();
  const hwid = String(req.body.hwid || "").trim();
  if (hwid && !isHwidBanned(db, hwid)) {
    db.bannedHwids.push({
      hwid,
      reason: req.body.reason || "HWID ban",
      createdAt: new Date().toISOString()
    });
  }
  saveDb(db);
  res.redirect(`/admin?pass=${encodeURIComponent(req.body.pass)}`);
});

app.post("/admin/unban-hwid", requireAdmin, (req, res) => {
  const db = loadDb();
  const hwid = String(req.body.hwid || "").trim();
  db.bannedHwids = db.bannedHwids.filter(b => b.hwid !== hwid);
  saveDb(db);
  res.redirect(`/admin?pass=${encodeURIComponent(req.body.pass)}`);
});

app.listen(PORT, () => {
  console.log(`Fanfax License Server działa na porcie ${PORT}`);
});
