const { getCoupon, validateCoupon, calculateDiscount } = require('../lib/coupons');
const { getPackage } = require('../lib/packages');
const { rateLimit } = require('../lib/rate-limit');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ valid: false, message: 'Method not allowed' });
  try {
    const limit = await rateLimit(req, 'validate-coupon', 30, 60);
    if (limit.limited) { res.setHeader('Retry-After', '60'); return res.status(429).json({ valid: false, message: 'Too many coupon checks. Please wait a moment.' }); }
    const code = String(req.body?.code || '').trim().toUpperCase();
    const selectedPackage = getPackage(req.body?.package_id || 'bundle');
    if (!selectedPackage) return res.status(400).json({ valid: false, message: 'Please select a valid package.' });
    if (!code) return res.status(400).json({ valid: false, message: 'Enter a coupon code first.' });
    const coupon = await getCoupon(code);
    const check = validateCoupon(coupon);
    if (!check.ok) return res.status(400).json({ valid: false, message: check.message });
    const allowedPackage = coupon.package_id || 'bundle';
    if (allowedPackage !== 'all' && allowedPackage !== selectedPackage.id) return res.status(400).json({ valid: false, message: `This coupon is not valid for ${selectedPackage.name}.` });
    const { discount, amount } = calculateDiscount(coupon, selectedPackage.amount);
    return res.status(200).json({ valid: true, code: coupon.code, discount, amount, package_id: selectedPackage.id });
  } catch (error) {
    console.error('Coupon validation error:', error);
    return res.status(500).json({ valid: false, message: 'Unable to check coupon right now.' });
  }
};
