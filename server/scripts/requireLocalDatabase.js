// Seeding creates accounts with well-known passwords and cleaning deletes
// everything, so these scripts run only against a database on this computer.
module.exports = () => {
  const uri = process.env.MONGO_URI || '';
  if (!/^mongodb:\/\/([^@/]*@)?(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|\?|$)/.test(uri)) {
    require('node:fs').writeSync(2, 'Refused: this script only runs when MONGO_URI points to a database on this computer.\n');
    process.exit(1);
  }
};
