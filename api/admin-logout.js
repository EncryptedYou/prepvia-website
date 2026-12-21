const { logoutAdmin } = require('../lib/admin-auth');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') return res.status(405).json({ message: 'Method not allowed.' });
  try { await logoutAdmin(req, res); }
  catch (error) {
    console.error('Admin logout error:', error);
    return res.status(503).json({ message: 'Unable to end admin session.' });
  }
};
