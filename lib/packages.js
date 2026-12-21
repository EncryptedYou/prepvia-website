const PACKAGES = {
  neet: { id: 'neet', name: 'NEET Package', amount: 24900 },
  jee: { id: 'jee', name: 'JEE Package', amount: 24900 },
  bundle: { id: 'bundle', name: 'JEE & NEET + Extra', amount: 49900 }
};

const DELIVERY_ENV = {
  neet: 'DRIVE_LINK_NEET',
  jee: 'DRIVE_LINK_JEE',
  bundle: 'DRIVE_LINK_BUNDLE'
};

function getPackage(id) {
  return PACKAGES[String(id || '').toLowerCase()] || null;
}

function getPackageDeliveryLink(id) {
  const envName = DELIVERY_ENV[String(id || '').toLowerCase()];
  if (!envName) return null;
  const link = String(process.env[envName] || '').trim();
  if (!/^https:\/\/drive\.google\.com\/drive\/folders\/[A-Za-z0-9_-]+(?:\?.*)?$/.test(link)) return null;
  return link;
}

module.exports = { PACKAGES, getPackage, getPackageDeliveryLink };
