const { redis } = require('../lib/delivery-queue');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const cronSecret = process.env.CRON_SECRET;
  const authorization = String(req.headers.authorization || '');
  if (!cronSecret || authorization !== 'Bearer ' + cronSecret)
    return res.status(401).json({ message: 'Unauthorized.' });
  if (req.method !== 'GET' && req.method !== 'POST')
    return res.status(405).json({ message: 'Method not allowed.' });

  const webhook = process.env.ACTIVEPIECES_WEBHOOK_URL;
  if (!webhook) return res.status(503).json({ message: 'Activepieces webhook is not configured.' });

  try {
    const pending = await redis('lrange', 'delivery:queue', '0', '19');
    const jobs = Array.isArray(pending.result) ? pending.result : [];
    let delivered = 0;
    for (const raw of jobs) {
      let job;
      try { job = typeof raw === 'string' ? JSON.parse(raw) : raw; }
      catch (_) { console.error('Skipping malformed delivery queue item.'); continue; }
      const response = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': String(job.delivery_id || job.payment_id || '') },
        body: JSON.stringify(job)
      });
      if (!response.ok) break; // keep this and later jobs queued for manual recovery
      delivered++; // webhook accepted; Activepieces must call /api/delivery-complete after Gmail succeeds
    }
    return res.status(200).json({ success: true, delivered, pending: jobs.length });
  } catch (error) {
    console.error('Delivery queue processing error:', error);
    return res.status(500).json({ message: 'Delivery dispatch failed; queued items have been retained.' });
  }
};
