const express = require('express');
const router = express.Router();
const { webhook } = require('../controllers/integrationController');

router.post('/:provider', webhook);

module.exports = router;
