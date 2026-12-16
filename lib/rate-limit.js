const crypto = require('crypto');

async function rateLimit(req, namespace, limit, windowSeconds) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('Rate limiting is not configured.');
  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const hash = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 32);
  const key = 'security:rate:' + namespace + ':' + hash;
  const base = url.replace(/\/$/, '');
  const headers = { Authorization: 'Bearer ' + token };
  const countResponse = await fetch(base + '/incr/' + encodeURIComponent(key), { headers });
  if (!countResponse.ok) throw new Error('Rate limit check failed.');
  const countData = await countResponse.json();
  const count = Number(countData.result || 0);
  if (count === 1) {
    const expiry = await fetch(base + '/expire/' + encodeURIComponent(key) + '/' + windowSeconds, { headers });
    if (!expiry.ok) throw new Error('Rate limit expiry setup failed.');
  }
  return { limited: count > limit, remaining: Math.max(0, limit - count) };
}

module.exports = { rateLimit };
