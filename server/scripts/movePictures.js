// Moves photos that are stored inside people, dishes, deals and categories to
// their own place. Orders are not touched: what was bought stays as written.
// Photos that have not been moved keep working, so this can run at any time.
//   node scripts/movePictures.js          says what it would do
//   node scripts/movePictures.js --write  does it (make a backup first)
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });
const mongoose = require('mongoose');

const movePictures = async ({ write = false } = {}) => {
  const { keepPicture, dropPicture, isInside } = require('../services/pictureService');
  const places = [['User', 'avatar'], ['Product', 'image'], ['Deal', 'image'], ['Category', 'image']];
  const report = [];
  for (const [name, field] of places) {
    const { collection } = require(`../models/${name}`);
    const row = { place: `${name}.${field}`, photos: 0, moved: 0, unreadable: 0, kilobytes: 0 };
    for await (const doc of collection.find({ [field]: /^data:/ }, { projection: { [field]: 1 } })) {
      const value = doc[field];
      row.photos += 1; row.kilobytes += Math.round(value.length / 1024);
      if (!write) continue;
      let address;
      try { if (!isInside(value)) throw new Error('not a photo'); address = await keepPicture(value, name === 'User' ? doc._id : undefined); } catch { row.unreadable += 1; continue; }
      // Only if nobody changed it in the meantime.
      const { modifiedCount } = await collection.updateOne({ _id: doc._id, [field]: value }, { $set: { [field]: address } });
      if (modifiedCount) row.moved += 1; else await dropPicture(address);
    }
    report.push(row);
  }
  return report;
};

if (require.main === module) {
  const write = process.argv.includes('--write');
  require('../config/db')().then(async () => {
    console.table(await movePictures({ write }));
    if (!write) console.log('Nothing was changed. Add --write to move them.');
    await mongoose.disconnect(); process.exit(0);
  }).catch((error) => { console.error('Stopped:', error.message); process.exit(1); });
}
module.exports = { movePictures };
