// Past reservations are put away, never destroyed.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, person } = require('./helpers/restaurant');

const DAY = 24 * 3600 * 1000;

describe('Reservation history', { skip: real ? false : skipNote }, () => {
  let place; let Reservation; let past; let today;
  const list = (query = '') => ok(as(place.admin, 'GET', `/api/reservations${query}`));
  const archive = (by = place.admin) => as(by, 'POST', '/api/reservations/archive-past');
  beforeEach(async () => {
    place = await open();
    Reservation = require('../models/Reservation');
    const book = (days, fields) => Reservation.create({
      user: place.customer.id, reservationDate: new Date(Date.now() + days * DAY), reservationTime: '19:00', numberOfGuests: 4,
      phone: '03001112222', specialRequests: 'Window', status: 'Completed', paymentStatus: 'Paid', paymentReference: 'ADV-1', ...fields,
    });
    past = await book(-10);
    today = await book(1, { status: 'Confirmed' });
  });

  test('past ones leave the working list but keep every detail', async () => {
    const before = await Reservation.findById(past._id).lean();
    assert.equal((await ok(archive())).archived, 1);
    assert.deepEqual((await list()).map((r) => r._id), [String(today._id)]);
    const [kept] = await list('?archived=true');
    assert.equal(kept._id, String(past._id));
    const { archivedAt, archivedBy, updatedAt, ...after } = await Reservation.findById(past._id).lean();
    const { updatedAt: _, ...same } = before;
    assert.deepEqual(after, same);
    assert.ok(archivedAt instanceof Date);
    assert.equal(String(archivedBy), place.admin.id);
    assert.equal((await ok(archive())).archived, 0, 'doing it again changes nothing');
  });

  test('the address older admin pages still call archives too, and deletes nothing', async () => {
    await ok(as(place.admin, 'DELETE', '/api/reservations/outdated'));
    assert.equal(await Reservation.countDocuments({}), 2);
  });

  test('no code path can delete a reservation through the model', async () => {
    for (const destroy of [
      () => Reservation.deleteMany({}), () => Reservation.deleteOne({ _id: past._id }), () => Reservation.findByIdAndDelete(past._id),
      () => Reservation.findOneAndReplace({ _id: past._id }, {}), async () => (await Reservation.findById(past._id)).deleteOne(),
      () => Reservation.bulkWrite([{ deleteMany: { filter: {} } }]),
    ]) await assert.rejects(destroy(), /cannot be deleted/);
    assert.equal(await Reservation.countDocuments({}), 2);
  });

  test('an archived reservation cannot be rewritten', async () => {
    await ok(archive());
    const change = (id) => as(place.admin, 'PUT', `/api/reservations/${id}/status`, { status: 'Cancelled' });
    assert.equal(await status(change(past._id)), 409);
    assert.equal(await status(change(today._id)), 200);
  });

  test('only an administrator archives or reads the archive, and customers keep their own history', async () => {
    const manager = await person('manager');
    for (const who of [place.customer, place.chef, place.rider, manager]) {
      assert.ok([401, 403].includes(await status(archive(who))));
      assert.ok([401, 403].includes(await status(as(who, 'GET', '/api/reservations?archived=true'))));
    }
    await ok(archive());
    assert.equal((await ok(as(place.customer, 'GET', '/api/reservations/my'))).length, 2);
  });

  test('archiving and status changes are recorded with who did them', async () => {
    await ok(as(place.admin, 'PUT', `/api/reservations/${today._id}/status`, { status: 'Cancelled' }));
    await ok(archive());
    const { entries } = await ok(as(place.admin, 'GET', '/api/audit?area=reservation'));
    assert.deepEqual(entries.map((e) => [e.action, e.actor]), [['reservation.archived', place.admin.id], ['reservation.changed', place.admin.id]]);
    assert.match(entries[1].summary, /Confirmed to Cancelled/);
  });
});
