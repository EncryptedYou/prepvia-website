const crypto = require('crypto');
const {
  BASE_AMOUNT, RESERVATION_TTL, cleanCode, getCoupon, validateCoupon,
  calculateDiscount, redisSet, redisSetNX, redisDel, reservationKey, randomId, redisGet
} = require('../lib/coupons');
const { getPackage } = require('../lib/packages');
const { rateLimit } = require('../lib/rate-limit');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') return res.status(405).json({ message: 'Method not allowed' });
  let reservation = null;
  let orderCouponKey = null;
  try {
    const limit = await rateLimit(req, 'create-order', 10, 600);
    if (limit.limited) { res.setHeader('Retry-After', '600'); return res.status(429).json({ message: 'Too many payment attempts. Please wait a few minutes and try again.' }); }
    if (JSON.stringify(req.body || {}).length > 8000) return res.status(413).json({ message: 'Request is too large.' });
    const { name, email, phone, coupon, analytics, telegram_link, package_id } = req.body || {};
    const selectedPackage = getPackage(package_id || 'bundle');
    if (!selectedPackage) return res.status(400).json({ message: 'Please select a valid package.' });
    const customerName = String(name || '').trim();
    const customerEmail = String(email || '').trim().toLowerCase();
    const customerPhone = String(phone || '').trim();
    if (customerName.length < 2 || customerName.length > 100 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || customerEmail.length > 254 ||
        !/^\d{10}$/.test(customerPhone))
      return res.status(400).json({ message: 'Please enter a valid name, email address and 10-digit phone number.' });

    const key = process.env.RAZORPAY_KEY_ID;
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key || !secret) return res.status(500).json({ message: 'Razorpay configuration missing.' });


    const code = cleanCode(coupon);
    let finalAmount = selectedPackage.amount;
    let discount = 0;
    let couponRecord = null;

    if (code) {
      couponRecord = await getCoupon(code);
      const check = validateCoupon(couponRecord);
      if (!check.ok) return res.status(400).json({ message: check.message });
      const allowedPackage = couponRecord.package_id || 'bundle';
      if (allowedPackage !== 'all' && allowedPackage !== selectedPackage.id) return res.status(400).json({ message: `This coupon is not valid for ${selectedPackage.name}.` });

      const calc = calculateDiscount(couponRecord, selectedPackage.amount);
      discount = calc.discount;
      finalAmount = calc.amount;

      reservation = reservationKey(code);
      if (!await redisSetNX(reservation, JSON.stringify({ checkoutId: randomId(), createdAt: Date.now() }), RESERVATION_TTL)) {
        return res.status(409).json({ message: 'This coupon is currently being used by another checkout. Please try again shortly.' });
      }
    }

    const auth = Buffer.from(key + ':' + secret).toString('base64');
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: finalAmount,
        currency: 'INR',
        receipt: 'pv_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex'),
        notes: {
          product: selectedPackage.name, package_id: selectedPackage.id, name: customerName, email: customerEmail, phone: customerPhone,
          coupon: code || 'NONE', discount_paise: String(discount),
          ...(typeof telegram_link === 'string' && /^[a-f0-9]{64}$/i.test(telegram_link)
            ? { telegram_link: telegram_link.toLowerCase() }
            : {})
        }
      })
    });
    const data = await r.json();
    if (!r.ok) {
      if (reservation) await redisDel(reservation).catch(() => {});
      return res.status(r.status).json({ message: data.error?.description || 'Order creation failed.' });
    }


    if (analytics?.referral_code) {
      const rc = String(analytics.referral_code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0,40);
      if (/^[A-Z0-9_-]{3,40}$/.test(rc)) {
        const referralRaw = await redisGet('referral:def:' + rc);
        let referralDef = null;
        try { referralDef = referralRaw ? JSON.parse(referralRaw) : null; } catch (_) {}
        if (referralDef && referralDef.active) {
          await redisSet('referral:order:' + data.id, JSON.stringify({
            referral_code: rc,
            visitor_id: String(analytics?.visitor_id || '').slice(0,100),
            session_id: String(analytics?.session_id || '').slice(0,100),
            referrer: String(analytics?.referrer || '').slice(0,300),
            utm_source: String(analytics?.utm_source || '').slice(0,100),
            utm_medium: String(analytics?.utm_medium || '').slice(0,100),
            utm_campaign: String(analytics?.utm_campaign || '').slice(0,150),
            device: String(analytics?.device || '').slice(0,20)
          }), RESERVATION_TTL);
        }
      }
    }

    if (couponRecord) {
      orderCouponKey = 'coupon:order:' + data.id;
      const snapshot = {
        package_id: selectedPackage.id,
        base_amount: selectedPackage.amount,
        coupon: couponRecord.code,
        type: couponRecord.type,
        discount: discount,
        amount: finalAmount,
        reservation,
        createdAt: Date.now()
      };
      await redisSet(orderCouponKey, JSON.stringify(snapshot), RESERVATION_TTL);
    }

    return res.status(200).json({ order_id: data.id, key_id: key, amount: finalAmount, discount, coupon: code || null, package_id: selectedPackage.id, product: selectedPackage.name });
  } catch (error) {
    console.error('Order creation error:', error);
    if (reservation) await redisDel(reservation).catch(() => {});
    if (orderCouponKey) await redisDel(orderCouponKey).catch(() => {});
    return res.status(500).json({ message: 'Unable to create payment order.' });
  }
};
