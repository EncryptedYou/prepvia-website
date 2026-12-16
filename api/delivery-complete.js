const { redis } = require('../lib/delivery-queue');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') return res.status(405).json({ message: 'Method not allowed.' });
  const secret = process.env.CRON_SECRET;
  const authorization = String(req.headers.authorization || '');
  if (!secret || authorization !== 'Bearer ' + secret)
    return res.status(401).json({ message: 'Unauthorized.' });
  try {
    const paymentId = String(req.body?.payment_id || '').trim();
    if (!/^pay_[A-Za-z0-9]+$/.test(paymentId))
      return res.status(400).json({ message: 'A valid payment_id is required.' });
    const pending = await redis('lrange', 'delivery:queue', '0', '9999');
    const rows = Array.isArray(pending.result) ? pending.result : [];
    let removed = 0;
    for (const raw of rows) {
      let job;
      try { job = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (_) { continue; }
      if (String(job?.payment_id || '') === paymentId) {
        await redis('lrem', 'delivery:queue', '1', raw);
        removed++;
      }
    }
    return res.status(200).json({ success: true, removed });
  } catch (error) {
    console.error('Delivery completion callback error:', error);
    return res.status(500).json({ message: 'Unable to confirm delivery completion.' });
  }
};
