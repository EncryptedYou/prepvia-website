const PACKAGES = {
  neet: { id: 'neet', name: 'NEET Package', amount: 24900, driveLink: 'https://drive.google.com/drive/folders/1rMTabRlXe4x0eYEES-ZwUKoLnzfrfwDr' },
  jee: { id: 'jee', name: 'JEE Package', amount: 24900, driveLink: 'https://drive.google.com/drive/folders/1FsRX-084fbcqZ3cKcaAMNmHjk3HngyIY' },
  bundle: { id: 'bundle', name: 'JEE & NEET + Extra', amount: 49900, driveLink: 'https://drive.google.com/drive/folders/1V3GtPtz0YFBndpbs6j7Hq1c8g2aes99Z' }
};
function getPackage(id) { return PACKAGES[String(id || '').toLowerCase()] || null; }
module.exports = { PACKAGES, getPackage };
