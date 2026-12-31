// Server-side pricing: the single source of truth for what an order or a
// subscription schedule costs. Client-sent prices/totals are never trusted;
// they are recomputed here from Product (and active Deal) records using the
// same rules the storefront displays:
//   - unit price = variant price when a variant is selected, else product
//     price (client ProductDetail/ProductDetailModal/Menu behaviour);
//   - first running deal matching the product, or its category when the deal
//     has no product, discounts the unit price (percentage wins over flat
//     amount, clamped at 0, rounded to whole rupees as the cart does);
//   - choices such as toppings add their menu price; deals do not lower them;
//   - tax and the delivery fee come from the business settings.
const mongoose = require('mongoose');
const Product = require('../models/Product');
const Deal = require('../models/Deal');
const { DEFAULTS, getSettings } = require('./settingsService');
const { dealState } = require('./dealRules');
const { priceOptions } = require('./menuRules');
const { notServedNow } = require('./menuService');
const { taxOn, rateFor } = require('./billRules');

const badRequest = (message) => {
  const error = new Error(message);
  error.status = 400;
  return error;
};

const findVariant = (product, variantName) => {
  if (!variantName) return null;
  const wanted = String(variantName).trim().toLowerCase();
  return (product.variants || []).find(
    (v) => v.name && v.name.trim().toLowerCase() === wanted
  ) || null;
};

// Mirrors the storefront's getDealForProduct: first active deal (in the
// order GET /api/deals returns them) matching this product, or matching its
// category when the deal is not tied to a specific product.
const findDeal = (deals, product) => deals.find((deal) => {
  const dealProductId = deal.productId ? deal.productId.toString() : null;
  return (dealProductId && dealProductId === product._id.toString())
    || (!dealProductId && deal.category && deal.category === product.category);
}) || null;

const applyDeal = (basePrice, deal) => {
  if (!deal) return basePrice;
  let price = basePrice;
  if (deal.discountPercentage > 0) {
    price = basePrice - (basePrice * (deal.discountPercentage / 100));
  } else if (deal.discountAmount > 0) {
    price = basePrice - deal.discountAmount;
  }
  return Math.max(0, price);
};

const loadProducts = async (items) => {
  const ids = [...new Set(items.map((item) => item.product.toString()))];
  const products = await Product.find({ _id: { $in: ids } }).lean();
  const byId = new Map(products.map((p) => [p._id.toString(), p]));
  for (const id of ids) {
    if (!byId.has(id)) throw badRequest('One or more order items are no longer on the menu');
  }
  return byId;
};

const validateQty = (qty) => {
  const n = Number(qty);
  if (!Number.isInteger(n) || n <= 0 || n > 1000) {
    throw badRequest('Invalid item quantity');
  }
  return n;
};

/**
 * Price raw client order items. Returns display-safe items (name/image from
 * the product record, unit price computed here) and the items subtotal.
 */
const priceOrderItems = async (orderItems, known) => {
  const settings = known || await getSettings();
  const now = new Date();
  // Asked together: each question is a trip to the database and back.
  const [productsById, closed, running] = await Promise.all([loadProducts(orderItems), notServedNow(settings, now), Deal.find({ isActive: true }).lean()]);
  const deals = running.filter((deal) => dealState(deal, now, settings) === 'live');

  let itemsPrice = 0;
  const items = orderItems.map((item) => {
    const product = productsById.get(item.product.toString());
    if (product.isAvailable === false) {
      throw badRequest(`"${product.name}" is currently unavailable`);
    }
    if (closed.has(String(product._id))) {
      const hours = closed.get(String(product._id));
      throw badRequest(`"${product.name}" is not served now${hours ? ` (${hours})` : ''}`);
    }
    const qty = validateQty(item.qty);
    const variantName = item.variantName
      || (item.selectedVariant && item.selectedVariant.name)
      || undefined;
    let basePrice = Number(product.price) || 0;
    if (variantName) {
      const variant = findVariant(product, variantName);
      if (!variant) throw badRequest(`Invalid variation for "${product.name}"`);
      basePrice = Number(variant.price) || 0;
    }
    const selectedOptions = priceOptions(product, item.selectedOptions);
    const optionsPrice = selectedOptions.reduce((sum, option) => sum + option.price, 0);
    const unitPrice = Math.round(applyDeal(basePrice, findDeal(deals, product)) + optionsPrice);
    itemsPrice += unitPrice * qty;
    return {
      product: product._id,
      name: product.name,
      qty,
      image: product.image,
      price: unitPrice,
      optionsPrice,
      variantName,
      selectedOptions,
      notes: typeof item.notes === 'string' ? item.notes.trim().slice(0, 300) : '',
    };
  });

  return { items, itemsPrice };
};

// Whole rupees. Tax applies to the items, not to delivery, at the rate of the
// way it will be paid.
const computeOrderTotals = (itemsPrice, settings = DEFAULTS, delivery = true, way = 'cash', discount = 0) => {
  const taxPrice = taxOn(itemsPrice - discount, settings.taxRates ? rateFor(settings.taxRates, way) : settings.taxRatePercent);
  const free = settings.freeDeliveryAbove > 0 && itemsPrice > settings.freeDeliveryAbove;
  const shippingPrice = delivery && !free ? settings.deliveryFee : 0;
  return {
    itemsPrice,
    taxPrice,
    shippingPrice,
    ...(discount > 0 && { discount }),
    totalPrice: itemsPrice - discount + taxPrice + shippingPrice,
    ...(settings.taxRates && { taxRates: settings.taxRates }),
  };
};

/**
 * Price a subscription schedule. Plan items are priced at the product price
 * (variant price when the size matches a variant name); deals do not apply
 * to meal plans in the storefront. Returns the schedule with server prices
 * written back and the one-week total.
 */
const priceSchedule = async (schedule) => {
  const flatItems = schedule.flatMap((day) => day.items || []);
  for (const item of flatItems) {
    if (!item || !mongoose.Types.ObjectId.isValid(item.product)) {
      throw badRequest('Each plan item must reference a valid product');
    }
  }
  const productsById = flatItems.length ? await loadProducts(flatItems) : new Map();

  let weeklyTotal = 0;
  const pricedSchedule = schedule.map((day) => ({
    ...day,
    items: (day.items || []).map((item) => {
      const product = productsById.get(item.product.toString());
      const qty = validateQty(item.qty);
      const variant = findVariant(product, item.size);
      const price = variant ? Number(variant.price) || 0 : Number(product.price) || 0;
      weeklyTotal += price * qty;
      return {
        product: product._id,
        name: product.name,
        qty,
        size: item.size,
        price,
        customizations: Array.isArray(item.customizations) ? item.customizations : [],
      };
    }),
  }));

  return { schedule: pricedSchedule, weeklyTotal };
};

module.exports = { priceOrderItems, computeOrderTotals, priceSchedule, badRequest };
