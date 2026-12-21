async function redis(command, ...args) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('Delivery queue is not configured.');
  const path = [command, ...args.map(v => encodeURIComponent(String(v)))].join('/');
  const response = await fetch(url.replace(/\/$/, '') + '/' + path, {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!response.ok) throw new Error('Delivery queue database request failed.');
  return response.json();
}

async function enqueueDelivery(job) {
  const encoded = JSON.stringify(job);
  const marker = await redis('set', 'delivery:queued:' + job.payment_id, '1', 'nx', 'ex', 31536000);
  if (marker.result === 'OK') {
    try { await redis('lpush', 'delivery:queue', encoded); }
    catch (error) { await redis('del', 'delivery:queued:' + job.payment_id).catch(() => {}); throw error; }
  }
}

module.exports = { redis, enqueueDelivery };
