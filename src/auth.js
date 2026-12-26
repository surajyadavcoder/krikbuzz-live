const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { query } = require('./store');

function secret() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
  return process.env.JWT_SECRET;
}

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role });
const session = (u) => ({ token: jwt.sign(publicUser(u), secret(), { expiresIn: '7d' }), user: publicUser(u) });

async function createUser(email, password, name, role = 'fan') {
  const hash = await bcrypt.hash(password, 10);
  const { rows } = await query(
    'INSERT INTO users (email, password_hash, name, role) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING *',
    [email.toLowerCase(), hash, name, role],
  );
  return rows[0] || null;
}

async function checkLogin(email, password) {
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
  return rows[0] && (await bcrypt.compare(password, rows[0].password_hash)) ? rows[0] : null;
}

function requireUser(req, res, next) {
  try {
    req.user = jwt.verify((req.headers.authorization || '').replace(/^Bearer /, ''), secret());
    next();
  } catch {
    res.status(401).json({ error: 'Please log in' });
  }
}

const requireAdmin = (req, res, next) =>
  req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admins only' });

// Demo accounts come from environment variables, so no password lives in the code.
async function seedUsers() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, FAN_EMAIL, FAN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) await createUser(ADMIN_EMAIL, ADMIN_PASSWORD, 'Admin', 'admin');
  if (FAN_EMAIL && FAN_PASSWORD) await createUser(FAN_EMAIL, FAN_PASSWORD, 'Demo Fan');
}

module.exports = { session, createUser, checkLogin, requireUser, requireAdmin, seedUsers };
