const express = require('express');
const router = express.Router();
const c = require('../controllers/integrationController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

const view = [protect, requirePermission('integrations.view')];
const manage = [protect, requirePermission('owner')];

router.get('/return', c.signInReturn); // the provider sends the browser here

router.get('/', view, c.overview);
router.get('/jobs', view, c.listJobs);
router.get('/webhooks', manage, c.listWebhooks);
router.get('/fiscal', view, c.listFiscal);
router.get('/payments', view, c.listOnline);
router.get('/accounting', manage, c.listEntries);

router.put('/connections', manage, c.save);
router.post('/connections/:id/test', manage, c.test);
router.put('/connections/:id/enabled', manage, c.enable);
router.delete('/connections/:id/credentials', manage, c.forget);
router.post('/connections/:id/test-payment', manage, c.testPayment);
router.post('/connections/:id/sign-in', manage, c.signIn);
router.get('/connections/:id/accounts', manage, c.readAccounts);
router.put('/connections/:id/accounts', manage, c.saveAccounts);

router.post('/jobs/:id/retry', manage, c.retry);
router.post('/jobs/:id/drop', manage, c.drop);
router.post('/jobs/:id/decide', manage, c.decide);
router.post('/payments/:id/check', manage, c.checkOnline);
router.post('/payments/:id/return', manage, c.returnOnline);
router.post('/accounting/send-missing', manage, c.sendMissing);
router.post('/accounting/:id/compare', manage, c.compareEntry);

module.exports = router;
