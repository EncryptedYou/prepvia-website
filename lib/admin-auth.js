const crypto = require('crypto');

async function redis(command, ...args) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('Admin session storage is unavailable.');
  const path = [command, ...args.map(v => encodeURIComponent(String(v)))].join('/');
  const response = await fetch(url.replace(/\/$/, '') + '/' + path, {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!response.ok) throw new Error('Admin session storage is unavailable.');
  return response.json();
}

function cookieValue(req, name) {
  const raw = String(req.headers.cookie || '');
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return '';
}

function sameOrigin(req) {
  const origin = String(req.headers.origin || '');
  if (!origin) return true; // Non-browser server-to-server requests are allowed.
  try { return new URL(origin).host === String(req.headers.host || '').toLowerCase(); }
  catch (_) { return false; }
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

async function loginAdmin(req, res, suppliedSecret) {
  const expectedSecret = process.env.ADMIN_SECRET;
  if (!expectedSecret) {
    res.status(503).json({ message: 'Admin authentication is not configured.' });
    return false;
  }
  if (!sameOrigin(req)) {
    res.status(403).json({ message: 'Cross-origin request blocked.' });
    return false;
  }

  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const ipHash = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 32);
  const attemptsKey = 'security:admin-login-fail:' + ipHash;
  const count = await redis('incr', attemptsKey);
  if (Number(count.result) === 1) await redis('expire', attemptsKey, 900);
  if (Number(count.result) > 5) {
    res.setHeader('Retry-After', '900');
    res.status(429).json({ message: 'Too many login attempts. Try again in 15 minutes.' });
    return false;
  }
  if (!safeEqual(suppliedSecret, expectedSecret)) {
    res.status(401).json({ message: 'Invalid admin secret.' });
    return false;
  }

  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await redis('set', 'admin:session:' + tokenHash, '1', 'ex', 14400);
  await redis('del', attemptsKey);
  res.setHeader('Set-Cookie', 'prepvia_admin_session=' + encodeURIComponent(token) + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=14400');
  res.status(200).json({ success: true, expires_in: 14400 });
  return true;
}

async function requireAdmin(req, res) {
  if (!sameOrigin(req)) {
    res.status(403).json({ message: 'Cross-origin request blocked.' });
    return false;
  }
  const token = cookieValue(req, 'prepvia_admin_session');
  if (token && token.length >= 40 && token.length <= 100) {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    try {
      const session = await redis('get', 'admin:session:' + tokenHash);
      if (session.result === '1') return true;
    } catch (error) {
      console.error('Admin session validation error:', error);
      res.status(503).json({ message: 'Admin authentication is temporarily unavailable.' });
      return false;
    }
  }
  res.setHeader('Set-Cookie', 'prepvia_admin_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');
  res.status(401).json({ message: 'Unauthorized.' });
  return false;
}

async function logoutAdmin(req, res) {
  if (!sameOrigin(req)) {
    res.status(403).json({ message: 'Cross-origin request blocked.' });
    return false;
  }
  const token = cookieValue(req, 'prepvia_admin_session');
  if (token) {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    await redis('del', 'admin:session:' + tokenHash).catch(() => {});
  }
  res.setHeader('Set-Cookie', 'prepvia_admin_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');
  res.status(200).json({ success: true });
  return true;
}

module.exports = { requireAdmin, loginAdmin, logoutAdmin };
