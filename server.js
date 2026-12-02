const http = require('http');
const fs = require('fs');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb+srv://ajaysinghbisht2255_db_user:Sviren%40225@cluster0.vrrnd3e.mongodb.net/?appName=Cluster0';
const PUBLIC_DIR = path.join(__dirname, 'public');

let db;

async function connectDB() {
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  db = client.db('bugtrack');

  const adminUser = await db.collection('users').findOne({ username: 'admin' });
  if (!adminUser) {
    await db.collection('users').insertOne({
      name: 'System Administrator',
      username: 'admin',
      email: 'admin@bugtrack.local',
      password: 'admin123',
      role: 'Admin',
      active: true,
      createdAt: new Date()
    });
    console.log('✓ Default admin user created');
  }
  console.log('✓ Connected to MongoDB Atlas!');
}

function getContentType(filePath) {
  const ext = path.extname(filePath);
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.ico': 'image/x-icon' };
  return types[ext] || 'text/plain';
}

function sendJSON(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(data));
}

function cleanDoc(doc) {
  const { _id, ...rest } = doc;
  if (rest.id == null) rest.id = _id ? _id.toString() : null;
  return rest;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', d => body += d);
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

// Only allow known backlog fields into the database
function pickBacklogFields(b) {
  const out = {};
  ['title', 'desc', 'owner', 'client', 'priority', 'status', 'loggedDate',
   'expectedDate', 'closedDate', 'remark', 'createdBy'].forEach(k => {
    if (b[k] !== undefined) out[k] = typeof b[k] === 'string' ? b[k].trim() : b[k];
  });
  if (b.linkedIssue !== undefined) out.linkedIssue = b.linkedIssue === null || b.linkedIssue === '' ? null : Number(b.linkedIssue);
  if (b.dueRevisions !== undefined) out.dueRevisions = Number(b.dueRevisions) || 0;
  if (Array.isArray(b.updateLog)) out.updateLog = b.updateLog;
  return out;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE', 'Access-Control-Allow-Headers': 'Content-Type' });
    res.end(); return;
  }

  // ── ISSUES ──────────────────────────────────────────────

  if (pathname === '/api/issues' && req.method === 'GET') {
    const issues = await db.collection('issues').find({}).toArray();
    return sendJSON(res, 200, issues.map(cleanDoc));
  }

  if (pathname === '/api/issues' && req.method === 'POST') {
    let body = '';
    req.on('data', d => body += d);
    req.on('end', async () => {
      try {
        const issue = JSON.parse(body);
        const lastIssue = await db.collection('issues').find({ id: { $type: 'number' } }).sort({ id: -1 }).limit(1).toArray();
        const newId = lastIssue.length ? lastIssue[0].id + 1 : 1;
        const clientCount = await db.collection('issues').countDocuments({ client: issue.client });
        issue.id = newId;
        issue.sn = clientCount + 1;
        await db.collection('issues').insertOne(issue);
        sendJSON(res, 201, cleanDoc(issue));
      } catch (err) {
        console.error(err);
        sendJSON(res, 500, { error: 'Failed to create issue' });
      }
    });
    return;
  }

  if (pathname.startsWith('/api/issues/') && req.method === 'PUT') {
    const id = parseInt(pathname.split('/').pop());
    let body = '';
    req.on('data', d => body += d);
    req.on('end', async () => {
      const update = JSON.parse(body);
      await db.collection('issues').updateOne({ id }, { $set: update });
      const updated = await db.collection('issues').findOne({ id });
      sendJSON(res, 200, cleanDoc(updated));
    });
    return;
  }

  if (pathname.startsWith('/api/issues/') && req.method === 'DELETE') {
    const id = parseInt(pathname.split('/').pop());
    await db.collection('issues').deleteOne({ id });
    sendJSON(res, 200, { deleted: id });
    return;
  }

  // ── BACKLOG (person-wise pending work with expected closing date) ──

  if (pathname === '/api/backlogs' && req.method === 'GET') {
    try {
      const items = await db.collection('backlogs').find({}).sort({ id: 1 }).toArray();
      return sendJSON(res, 200, items.map(cleanDoc));
    } catch (err) {
      console.error(err);
      return sendJSON(res, 500, { error: 'Failed to fetch backlog' });
    }
  }

  if (pathname === '/api/backlogs' && req.method === 'POST') {
    try {
      const data = pickBacklogFields(JSON.parse(await readBody(req)));
      if (!data.title || !data.owner || !data.expectedDate) {
        return sendJSON(res, 400, { error: 'Title, Assigned To and Expected Closing Date are required' });
      }
      const last = await db.collection('backlogs').find({ id: { $type: 'number' } }).sort({ id: -1 }).limit(1).toArray();
      data.id = last.length ? last[0].id + 1 : 1;
      data.createdAt = new Date().toISOString();
      await db.collection('backlogs').insertOne(data);
      return sendJSON(res, 201, cleanDoc(data));
    } catch (err) {
      console.error(err);
      return sendJSON(res, 500, { error: 'Failed to create backlog item' });
    }
  }

  if (pathname.startsWith('/api/backlogs/') && req.method === 'PUT') {
    try {
      const id = parseInt(pathname.split('/').pop());
      const data = pickBacklogFields(JSON.parse(await readBody(req)));
      if (!data.title || !data.owner || !data.expectedDate) {
        return sendJSON(res, 400, { error: 'Title, Assigned To and Expected Closing Date are required' });
      }
      await db.collection('backlogs').updateOne({ id }, { $set: data });
      const updated = await db.collection('backlogs').findOne({ id });
      if (!updated) return sendJSON(res, 404, { error: 'Backlog item not found' });
      return sendJSON(res, 200, cleanDoc(updated));
    } catch (err) {
      console.error(err);
      return sendJSON(res, 500, { error: 'Failed to update backlog item' });
    }
  }

  if (pathname.startsWith('/api/backlogs/') && req.method === 'DELETE') {
    try {
      const id = parseInt(pathname.split('/').pop());
      await db.collection('backlogs').deleteOne({ id });
      return sendJSON(res, 200, { deleted: id });
    } catch (err) {
      console.error(err);
      return sendJSON(res, 500, { error: 'Failed to delete backlog item' });
    }
  }

  // ── USERS ────────────────────────────────────────────────

  if (pathname === '/api/users' && req.method === 'GET') {
    try {
      const users = await db.collection('users').find({}, { projection: { password: 0 } }).toArray();
      return sendJSON(res, 200, users);
    } catch (err) {
      return sendJSON(res, 500, { error: 'Failed to fetch users' });
    }
  }

  if (pathname === '/api/users' && req.method === 'POST') {
    let body = '';
    req.on('data', d => body += d);
    req.on('end', async () => {
      try {
        const { name, username, email, password, role } = JSON.parse(body);
        if (!username || !password || !role) return sendJSON(res, 400, { success: false, message: 'Missing required fields' });
        const existing = await db.collection('users').findOne({ username });
        if (existing) return sendJSON(res, 409, { success: false, message: 'Username already exists' });
        const result = await db.collection('users').insertOne({ name, username, email, password, role, active: true, createdAt: new Date() });
        return sendJSON(res, 201, { success: true, message: 'User created successfully', userId: result.insertedId });
      } catch (err) {
        return sendJSON(res, 500, { success: false, message: 'Failed to create user' });
      }
    });
    return;
  }

  // PUT update user
  if (pathname.startsWith('/api/users/') && req.method === 'PUT') {
    let body = '';
    req.on('data', d => body += d);
    req.on('end', async () => {
      try {
        const id = pathname.split('/').pop();
        const { name, username, email, password, role } = JSON.parse(body);
        const updateFields = { name, username, email, role };
        if (password && password.trim()) updateFields.password = password.trim();
        await db.collection('users').updateOne({ _id: new ObjectId(id) }, { $set: updateFields });
        return sendJSON(res, 200, { success: true, message: 'User updated successfully' });
      } catch (err) {
        return sendJSON(res, 500, { success: false, message: 'Failed to update user' });
      }
    });
    return;
  }

  if (pathname.startsWith('/api/users/') && req.method === 'DELETE') {
    try {
      const id = pathname.split('/').pop();
      await db.collection('users').deleteOne({ _id: new ObjectId(id) });
      return sendJSON(res, 200, { success: true, message: 'User deleted' });
    } catch (err) {
      return sendJSON(res, 500, { error: 'Failed to delete user' });
    }
  }

  // ── LOGIN ─────────────────────────────────────────────────

  if (pathname === '/api/login' && req.method === 'POST') {
    let body = '';
    req.on('data', d => body += d);
    req.on('end', async () => {
      try {
        const { username, password } = JSON.parse(body);
        const user = await db.collection('users').findOne({ username, password, active: true });
        if (!user) return sendJSON(res, 401, { success: false, message: 'Invalid username or password' });
        return sendJSON(res, 200, { success: true, user: { username: user.username, name: user.name, role: user.role } });
      } catch (err) {
        return sendJSON(res, 500, { success: false, message: 'Login failed' });
      }
    });
    return;
  }

  // ── STATIC FILES ─────────────────────────────────────────

  let filePath = pathname === '/' ? '/index.html' : pathname;
  filePath = path.join(PUBLIC_DIR, filePath);
  fs.readFile(filePath, (err, content) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': getContentType(filePath) });
    res.end(content);
  });
});

connectDB().then(() => {
  server.listen(PORT, () => {
    console.log('');
    console.log('  ╔══════════════════════════════════╗');
    console.log('  ║   BugTrack is running!           ║');
    console.log('  ║   Running on port: ' + PORT + '           ║');
    console.log('  ╚══════════════════════════════════╝');
    console.log('');
  });
}).catch(err => {
  console.error('MongoDB connection failed:', err);
  process.exit(1);
});
