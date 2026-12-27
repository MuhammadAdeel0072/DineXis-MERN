// A person's own details: names, phone, picture and delivery addresses.
const mongoose = require('mongoose');
const User = require('../models/User');
const { runInTransaction } = require('./transaction');
const { httpError } = require('./httpError');

const MOST_ADDRESSES = 20;
const LENGTHS = { label: 40, street: 500, area: 100, city: 100, state: 100, zipCode: 20, landmark: 200 };

const readText = (value, max, what) => {
  if (typeof value !== 'string' || value.trim().length > max) throw httpError(400, `${what} must be at most ${max} letters`);
  return value.trim();
};

/** The fields of an address that were sent, checked. */
const readAddress = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw httpError(400, 'Enter an address');
  const address = {};
  for (const [key, max] of Object.entries(LENGTHS)) {
    if (body[key] !== undefined && body[key] !== null) address[key] = readText(body[key], max, key) || undefined;
  }
  if (body.isDefault !== undefined) {
    if (typeof body.isDefault !== 'boolean') throw httpError(400, 'isDefault must be true or false');
    address.isDefault = body.isDefault;
  }
  return address;
};
const assertComplete = (address) => { if (!address.street) throw httpError(400, 'Enter the house and street'); };

/** Exactly one default, as long as there is an address. */
const oneDefault = (list, chosen) => {
  const kept = chosen || list.find((a) => a.isDefault) || list[0];
  for (const address of list) address.isDefault = address === kept;
};

// Loading and saving in one transaction, so two devices cannot undo each other.
const changeAddresses = (userId, work) => runInTransaction(async () => {
  const user = await User.findById(userId);
  if (!user) throw httpError(404, 'User not found');
  oneDefault(user.addresses, work(user.addresses));
  user.markModified('addresses');
  await user.save();
  return user.toObject().addresses;
});
const pick = (list, id) => {
  const address = mongoose.isValidObjectId(id) && list.id(id);
  if (!address) throw httpError(404, 'Address not found');
  return address;
};

const addAddress = (userId, body) => {
  const address = readAddress(body);
  assertComplete(address);
  return changeAddresses(userId, (list) => {
    if (list.length >= MOST_ADDRESSES) throw httpError(400, `You can save up to ${MOST_ADDRESSES} addresses`);
    list.push(address);
    return address.isDefault ? list[list.length - 1] : undefined;
  });
};
const changeAddress = (userId, id, body) => {
  const changes = readAddress(body);
  return changeAddresses(userId, (list) => {
    const address = pick(list, id);
    address.set(changes);
    assertComplete(address);
    return changes.isDefault ? address : undefined;
  });
};
const removeAddress = (userId, id) => changeAddresses(userId, (list) => { list.pull(pick(list, id)._id); });

const PHONE = /^\+?[\d\s-]{7,20}$/;
const PICTURE = /^(https:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/;

/** What a person may change about themselves. Anything else is ignored. */
const readProfile = (body) => {
  const { firstName, lastName, phone, avatar, addresses, favorites, emailUpdates } = body;
  const changes = {};
  if (firstName !== undefined) {
    changes.firstName = readText(firstName, 60, 'Your first name');
    if (!changes.firstName) throw httpError(400, 'Enter your first name');
  }
  if (lastName !== undefined) changes.lastName = readText(lastName, 60, 'Your last name');
  if (phone !== undefined) {
    changes.phone = readText(phone, 20, 'Your phone number');
    if (changes.phone && !PHONE.test(changes.phone)) throw httpError(400, 'Enter a phone number, such as 03001234567');
  }
  if (avatar !== undefined && avatar !== null) {
    if (typeof avatar !== 'string' || (avatar && !PICTURE.test(avatar))) throw httpError(400, 'Choose a picture (PNG, JPEG, WebP or GIF)');
    changes.avatar = avatar;
  }
  if (emailUpdates !== undefined) {
    if (typeof emailUpdates !== 'boolean') throw httpError(400, 'emailUpdates must be true or false');
    changes.emailUpdates = emailUpdates;
  }
  if (addresses !== undefined) {
    if (!Array.isArray(addresses) || addresses.length > MOST_ADDRESSES) throw httpError(400, `You can save up to ${MOST_ADDRESSES} addresses`);
    changes.addresses = addresses.map((entry) => {
      const address = readAddress(entry);
      assertComplete(address);
      return { ...address, ...(mongoose.isValidObjectId(entry._id) && { _id: entry._id }) };
    });
    oneDefault(changes.addresses);
  }
  if (favorites !== undefined) {
    const ids = Array.isArray(favorites) && favorites.map((entry) => entry?._id || entry);
    if (!ids || ids.length > 500 || ids.some((id) => !mongoose.isValidObjectId(id))) throw httpError(400, 'Favourites must be dishes from the menu');
    changes.favorites = ids;
  }
  return changes;
};

module.exports = { readProfile, addAddress, changeAddress, removeAddress };
