const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Deal = require('../models/Deal');
const { dealState, readDealDates } = require('../services/dealRules');
const { getSettings } = require('../services/settingsService');

const validateDealFields = (res, { discountPercentage, discountAmount, productId }) => {
    if (discountPercentage !== undefined
        && (!Number.isFinite(Number(discountPercentage)) || Number(discountPercentage) < 0 || Number(discountPercentage) > 100)) {
        res.status(400);
        throw new Error('Discount percentage must be between 0 and 100');
    }
    if (discountAmount !== undefined
        && (!Number.isFinite(Number(discountAmount)) || Number(discountAmount) < 0)) {
        res.status(400);
        throw new Error('Discount amount must be a non-negative number');
    }
    if (productId && !mongoose.Types.ObjectId.isValid(productId)) {
        res.status(400);
        throw new Error('Invalid product id');
    }
};
const { emitEvent } = require('../services/socketService');

// @desc    Fetch all deals, each with its state. `isActive=true` gives only
//          those running now, which is what customers are shown.
// @route   GET /api/deals
// @access  Public
const getDeals = asyncHandler(async (req, res) => {
    const { isActive } = req.query;
    
    const query = {};
    if (isActive !== undefined) {
        query.isActive = isActive === 'true';
    }

    const deals = await Deal.find(query)
        .populate('productId', 'name image price')
        .lean();

    const settings = await getSettings();
    const now = new Date();
    const withState = deals.map((deal) => ({ ...deal, state: dealState(deal, now, settings) }));
    res.json(isActive === 'true' ? withState.filter((deal) => deal.state === 'live') : withState);
});

// @desc    Fetch single deal
// @route   GET /api/deals/:id
// @access  Public
const getDealById = asyncHandler(async (req, res) => {
    const deal = await Deal.findById(req.params.id)
        .populate('productId', 'name image price')
        .lean();

    if (deal) {
        res.json(deal);
    } else {
        res.status(404);
        throw new Error('Deal not found');
    }
});

// @desc    Create a deal
// @route   POST /api/deals
// @access  Private/Admin
const createDeal = asyncHandler(async (req, res) => {
    const { title, description, discountPercentage, discountAmount, productId, category, isActive, startDate, endDate, image } = req.body;

    if (!title || (discountPercentage === undefined && discountAmount === undefined)) {
        res.status(400);
        throw new Error('Please provide title and at least one discount type');
    }
    validateDealFields(res, { discountPercentage, discountAmount, productId });

    const deal = new Deal({
        title,
        description: description || '',
        discountPercentage: discountPercentage || 0,
        discountAmount: discountAmount || 0,
        productId: productId || null,
        category: category || null,
        isActive: isActive !== undefined ? isActive : true,
        ...readDealDates({ startDate, endDate }),
        image: image || null
    });

    const createdDeal = await deal.save();
    emitEvent(null, 'dealCreated', createdDeal);
    
    res.status(201).json(createdDeal);
});

// @desc    Update a deal
// @route   PUT /api/deals/:id
// @access  Private/Admin
const updateDeal = asyncHandler(async (req, res) => {
    let deal = await Deal.findById(req.params.id);

    if (!deal) {
        res.status(404);
        throw new Error('Deal not found');
    }

    const { title, description, discountPercentage, discountAmount, productId, category, isActive, startDate, endDate, image } = req.body;
    validateDealFields(res, { discountPercentage, discountAmount, productId });

    deal.title = title || deal.title;
    deal.description = description !== undefined ? description : deal.description;
    deal.discountPercentage = discountPercentage !== undefined ? discountPercentage : deal.discountPercentage;
    deal.discountAmount = discountAmount !== undefined ? discountAmount : deal.discountAmount;
    deal.productId = productId !== undefined ? productId : deal.productId;
    deal.category = category !== undefined ? category : deal.category;
    deal.isActive = isActive !== undefined ? isActive : deal.isActive;
    Object.assign(deal, readDealDates({ startDate, endDate }, deal));
    deal.image = image !== undefined ? image : deal.image;

    const updatedDeal = await deal.save();
    emitEvent(null, 'dealUpdated', updatedDeal);

    res.json(updatedDeal);
});

// @desc    Delete a deal
// @route   DELETE /api/deals/:id
// @access  Private/Admin
const deleteDeal = asyncHandler(async (req, res) => {
    const deal = await Deal.findById(req.params.id);

    if (!deal) {
        res.status(404);
        throw new Error('Deal not found');
    }

    await Deal.findByIdAndDelete(req.params.id);
    emitEvent(null, 'dealDeleted', req.params.id);

    res.json({ message: 'Deal removed' });
});

module.exports = {
    getDeals,
    getDealById,
    createDeal,
    updateDeal,
    deleteDeal
};
