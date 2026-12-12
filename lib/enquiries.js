// Enquiry storage: a JSON array on disk (writes serialised through a promise queue,
// done atomically via temp file + rename), or MongoDB when MONGODB_URI is set.
// Pattern copied from gym-demo-bot/lib/leads.js.
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const USE_MONGO = !!process.env.MONGODB_URI;
const MAX_FILE_RECORDS = 2000;
const STATUSES = ['new', 'contacted', 'closed'];

let collPromise;
function collection() {
  if (!collPromise) {
    const { MongoClient } = require('mongodb');
    collPromise = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 }).connect()
      .then(async (client) => {
        const c = client.db(process.env.MONGODB_DB || 'agency_site').collection('enquiries');
        await c.createIndex({ createdAt: -1 });
        await c.createIndex({ id: 1 }, { unique: true });
        return c;
      })
      .catch((err) => { collPromise = undefined; throw err; });
  }
  return collPromise;
}

const FILE = path.resolve(process.env.ENQUIRIES_FILE || path.join(__dirname, '..', 'data', 'enquiries.json'));

let queue = Promise.resolve();
// Run fn after every previously queued operation, so reads never see a half-done write.
function enqueue(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function readAll() {
  let raw;
  try {
    raw = await fs.readFile(FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    // Keep the corrupt file for manual recovery instead of overwriting it.
    const backup = `${FILE}.corrupt-${Date.now()}`;
    await fs.rename(FILE, backup);
    console.warn(`[enquiries] ${FILE} was not valid JSON - moved to ${backup}`);
    return [];
  }
}

async function writeAll(items) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(items, null, 2));
  await fs.rename(tmp, FILE);
}

/** Indian mobile: strip spaces/dashes, +91/91/0 prefix; must be 10 digits starting 6-9. Returns null if invalid. */
function normalizePhone(input) {
  let digits = String(input || '').replace(/[\s\-().]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** Save an already-validated enquiry. */
function add(fields) {
  const record = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    name: fields.name,
    businessName: fields.businessName,
    businessType: fields.businessType,
    phone: fields.phone,
    services: fields.services || [],
    message: fields.message,
    status: 'new',
    userAgent: String(fields.userAgent || '').slice(0, 200),
    ipHash: fields.ipHash,
  };
  return enqueue(async () => {
    if (USE_MONGO) { await (await collection()).insertOne({ ...record }); return record; }
    const items = await readAll();
    items.push(record);
    if (items.length > MAX_FILE_RECORDS) {
      console.warn(`[enquiries] file store over ${MAX_FILE_RECORDS} records - dropping the oldest. Set MONGODB_URI to keep everything.`);
      items.splice(0, items.length - MAX_FILE_RECORDS);
    }
    await writeAll(items);
    return record;
  });
}

/** All enquiries, newest first. */
function list() {
  return enqueue(async () => {
    const items = USE_MONGO
      ? await (await collection()).find({}, { projection: { _id: 0 } }).toArray()
      : await readAll();
    return items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  });
}

/** Returns the updated record, or null if no enquiry has that id. Caller validates status. */
function setStatus(id, status) {
  return enqueue(async () => {
    if (USE_MONGO) {
      const c = await collection();
      const r = await c.findOneAndUpdate({ id }, { $set: { status } }, { returnDocument: 'after', projection: { _id: 0 } });
      return r || null;
    }
    const items = await readAll();
    const item = items.find((e) => e.id === id);
    if (!item) return null;
    item.status = status;
    await writeAll(items);
    return item;
  });
}

const CSV_FIELDS = ['createdAt', 'status', 'name', 'businessName', 'businessType', 'phone', 'services', 'message', 'id'];
function csvCell(v) {
  let s = Array.isArray(v) ? v.join('; ') : String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // block spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
}
function toCSV(items) {
  return [CSV_FIELDS.join(','), ...items.map((e) => CSV_FIELDS.map((f) => csvCell(e[f])).join(','))].join('\r\n') + '\r\n';
}

module.exports = { USE_MONGO, FILE, STATUSES, normalizePhone, add, list, setStatus, toCSV };
