const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_FILE = path.join(__dirname, 'data.json');
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret-in-production';
const PORT = process.env.PORT || 3000;

// ---------- tiny JSON-file "database" ----------
// Fine for a handful of bars doing a few hundred writes/day. For heavier use,
// swap loadData/persist for a real database (see README "Scaling up").
function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    const initial = { bars: {}, brands: {}, days: {} };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}
let db = loadData();
let saveTimer = null;
function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
  }, 250);
}

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing token' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.barId = payload.barId;
    req.role = payload.role;
    if (!db.bars[req.barId]) return res.status(401).json({ error: 'Bar no longer exists' });
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}
function adminOnly(req, res, next) {
  if (req.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
}

// ---------- bars ----------
app.get('/api/bars', (req, res) => {
  res.json(Object.values(db.bars).map(b => ({ id: b.id, name: b.name })));
});

app.post('/api/bars', async (req, res) => {
  const { name, adminPin, cashierPin } = req.body;
  if (!name || !adminPin || !cashierPin) {
    return res.status(400).json({ error: 'name, adminPin and cashierPin are all required' });
  }
  if (String(adminPin).length < 4 || String(cashierPin).length < 4) {
    return res.status(400).json({ error: 'PINs should be at least 4 digits' });
  }
  const id = crypto.randomUUID();
  db.bars[id] = {
    id,
    name,
    adminPinHash: await bcrypt.hash(String(adminPin), 10),
    cashierPinHash: await bcrypt.hash(String(cashierPin), 10),
  };
  db.brands[id] = {};
  db.days[id] = {};
  persist();
  res.json({ id, name });
});

app.delete('/api/bars/:id', authMiddleware, adminOnly, (req, res) => {
  if (req.barId !== req.params.id) return res.status(403).json({ error: 'Can only remove the bar you are signed into' });
  delete db.bars[req.params.id];
  delete db.brands[req.params.id];
  delete db.days[req.params.id];
  persist();
  res.json({ ok: true });
});

// ---------- auth ----------
app.post('/api/auth/login', async (req, res) => {
  const { barId, role, pin } = req.body;
  const bar = db.bars[barId];
  if (!bar) return res.status(404).json({ error: 'Bar not found' });
  if (role !== 'admin' && role !== 'cashier') return res.status(400).json({ error: 'Invalid role' });
  const hash = role === 'admin' ? bar.adminPinHash : bar.cashierPinHash;
  const ok = await bcrypt.compare(String(pin || ''), hash);
  if (!ok) return res.status(401).json({ error: 'Incorrect PIN' });
  const token = jwt.sign({ barId, role }, JWT_SECRET, { expiresIn: '12h' });
  res.json({ token, barName: bar.name, role });
});

// ---------- brands ----------
app.get('/api/brands', authMiddleware, (req, res) => {
  res.json(Object.values(db.brands[req.barId] || {}));
});
app.post('/api/brands', authMiddleware, adminOnly, (req, res) => {
  const { name, size, category, rate } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const id = crypto.randomUUID();
  db.brands[req.barId][id] = { id, name, size: size || '750', category: category || 'Other', rate: Number(rate) || 0 };
  persist();
  res.json(db.brands[req.barId][id]);
});
app.patch('/api/brands/:id', authMiddleware, adminOnly, (req, res) => {
  const b = db.brands[req.barId][req.params.id];
  if (!b) return res.status(404).json({ error: 'Not found' });
  ['name', 'size', 'category'].forEach(k => { if (req.body[k] !== undefined) b[k] = req.body[k]; });
  if (req.body.rate !== undefined) b.rate = Number(req.body.rate) || 0;
  persist();
  res.json(b);
});
app.delete('/api/brands/:id', authMiddleware, adminOnly, (req, res) => {
  delete db.brands[req.barId][req.params.id];
  persist();
  res.json({ ok: true });
});

// ---------- daily entries ----------
function getDay(barId, date) {
  if (!db.days[barId][date]) {
    db.days[barId][date] = { entries: {}, collections: { cash: 0, food: 0, other: 0 }, savedAt: null };
  }
  return db.days[barId][date];
}
app.get('/api/day/:date', authMiddleware, (req, res) => {
  res.json(getDay(req.barId, req.params.date));
});
app.post('/api/day/:date/entry', authMiddleware, (req, res) => {
  const { brandId, sold } = req.body;
  const day = getDay(req.barId, req.params.date);
  day.entries[brandId] = Math.max(0, Number(sold) || 0);
  day.savedAt = new Date().toISOString();
  persist();
  res.json(day);
});
app.post('/api/day/:date/collections', authMiddleware, (req, res) => {
  const { cash, food, other } = req.body;
  const day = getDay(req.barId, req.params.date);
  day.collections = { cash: Number(cash) || 0, food: Number(food) || 0, other: Number(other) || 0 };
  day.savedAt = new Date().toISOString();
  persist();
  res.json(day);
});

// ---------- admin history / reporting ----------
app.get('/api/history', authMiddleware, adminOnly, (req, res) => {
  const limit = Number(req.query.limit) || 60;
  const dates = Object.keys(db.days[req.barId] || {}).sort().slice(-limit).reverse();
  const brands = db.brands[req.barId] || {};
  const out = dates.map(date => {
    const day = db.days[req.barId][date];
    let amount = 0, bottles = 0;
    Object.entries(day.entries).forEach(([bid, sold]) => {
      const b = brands[bid];
      if (b) { amount += sold * (b.rate || 0); bottles += sold; }
    });
    return { date, amount, bottles, collections: day.collections };
  });
  res.json(out);
});

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`Counter Ledger server running on port ${PORT}`));
