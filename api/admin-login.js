const { loginAdmin } = require('../lib/admin-auth');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') return res.status(405).json({ message: 'Method not allowed.' });
  try {
    const secret = String(req.body?.secret || '');
    if (!secret || secret.length > 512) return res.status(400).json({ message: 'Enter a valid admin secret.' });
    await loginAdmin(req, res, secret);
  } catch (error) {
    console.error('Admin login error:', error);
    return res.status(503).json({ message: 'Admin login is temporarily unavailable.' });
  }
};
