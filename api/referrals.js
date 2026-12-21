// Consolidated referral endpoints. Existing public URLs are preserved by
// rewrites in vercel.json; implementation modules in lib/ are not functions.
const handlers = {
  coupon: require('../lib/handlers/referral-coupon'),
  stats: require('../lib/handlers/referral-stats')
};

module.exports = async (req, res) => {
  const action = String(req.query?.action || '');
  const handler = handlers[action];
  if (!handler) return res.status(404).json({ message: 'Unknown referral endpoint.' });
  return handler(req, res);
};
