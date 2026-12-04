const crypto = require('crypto');

async function redis(command, ...args) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('Admin rate limiting is unavailable.');
  const path = [command, ...args.map(v => encodeURIComponent(String(v)))].join('/');
  const response = await fetch(url.replace(/\/$/, '') + '/' + path, {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!response.ok) throw new Error('Admin rate limiting is unavailable.');
  return response.json();
}

async function requireAdmin(req, res) {
  const secret = process.env.ADMIN_SECRET;
  if (!secret) {
    res.status(503).json({ message: 'Admin authentication is not configured.' });
    return false;
  }

  const supplied = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const suppliedBytes = Buffer.from(supplied);
  const secretBytes = Buffer.from(secret);
  const valid = suppliedBytes.length === secretBytes.length && crypto.timingSafeEqual(suppliedBytes, secretBytes);
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = forwarded || String(req.socket?.remoteAddress || 'unknown');
  const ipHash = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 32);
  const key = 'security:admin-login-fail:' + ipHash;

  try {
    if (valid) {
      await redis('del', key);
      return true;
    }
    const count = await redis('incr', key);
    if (Number(count.result) === 1) await redis('expire', key, 900);
    if (Number(count.result) > 5) {
      res.setHeader('Retry-After', '900');
      res.status(429).json({ message: 'Too many failed admin login attempts. Try again in 15 minutes.' });
      return false;
    }
    res.status(401).json({ message: 'Unauthorized.' });
    return false;
  } catch (error) {
    console.error('Admin rate-limit error:', error);
    res.status(503).json({ message: 'Admin login is temporarily unavailable. Please try again shortly.' });
    return false;
  }
}

module.exports = { requireAdmin };
