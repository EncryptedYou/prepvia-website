// Consolidated analytics endpoint. Vercel rewrites retain the public URLs
// while these handlers live in lib/ and do not count as serverless functions.
const handlers = {
  event: require('../lib/handlers/analytics-event'),
  stats: require('../lib/handlers/analytics-stats')
};

module.exports = async (req, res) => {
  const action = String(req.query?.action || '');
  const handler = handlers[action];
  if (!handler) return res.status(404).json({ message: 'Unknown analytics endpoint.' });
  return handler(req, res);
};
