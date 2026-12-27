// Pay. Every route here is the owner's.
const asyncHandler = require('express-async-handler');
const payroll = require('../services/payrollService');
const { inBranch, currentBranch } = require('../services/branchScope');
const { generatePDFReport, generateExcelReport } = require('../services/reportService');

// A person may have worked at two branches in one month: pay counts it all.
// A chosen branch only limits whose slips are listed.
const everywhere = (work) => asyncHandler(async (req, res) => {
  const branch = currentBranch();
  await inBranch(undefined, () => work(req, res, branch));
});

const rupees = (amount) => `Rs ${amount.toLocaleString('en-PK')}`;
const hoursOf = (minutes) => `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
const PER = { monthly: 'month', daily: 'day', hourly: 'hour' };

const sendSlip = (res, slip) => generatePDFReport(res, `Pay slip ${slip.month}`, ['Item', 'Amount'], [
  ['Name', slip.name],
  ['Job', slip.role],
  ['Agreed pay', slip.term?.type ? `${rupees(slip.term.rate)} per ${PER[slip.term.type]}` : 'Not entered'],
  ['Days worked', String(slip.days)],
  ['Hours worked', hoursOf(slip.minutes)],
  ['Paid leave, unpaid leave, absent', `${slip.paidLeave}, ${slip.unpaidLeave}, ${slip.absences} days`],
  ['Pay', rupees(slip.base)],
  ...slip.lines.map((l) => [l.label, `${l.kind === 'deduct' ? '- ' : ''}${rupees(l.amount)}`]),
  ...(slip.advanceTaken ? [['Advance paid earlier', `- ${rupees(slip.advanceTaken)}`]] : []),
  ['To receive', rupees(slip.net)],
  ['Paid so far', rupees(slip.paid)],
  ...(slip.status === 'approved' ? [] : [['Note', 'Not approved yet: these figures may still change']]),
]);

// @route   GET /api/payroll?month
const getMonth = everywhere(async (req, res, branch) => { res.json(await payroll.listMonth(req.query.month, branch)); });

// @desc    What a person is paid from a month on
// @route   PUT /api/payroll/:staffId/term {type, rate, from}
const setTerm = everywhere(async (req, res) => { res.json(await payroll.setTerm(req.params.staffId, req.body, req.user)); });
const getTerms = everywhere(async (req, res) => { res.json({ terms: await payroll.termsOf(req.params.staffId) }); });

// @route   PUT /api/payroll/:staffId/:month {lines, advanceTaken}
const saveDraft = everywhere(async (req, res) => { res.json(await payroll.saveDraft(req.params.staffId, req.params.month, req.body)); });
const approve = everywhere(async (req, res) => { res.json(await payroll.approve(req.params.staffId, req.params.month, req.body, req.user)); });
const reopen = everywhere(async (req, res) => { res.json(await payroll.reopen(req.params.staffId, req.params.month, req.user)); });

// @desc    Pay an approved slip, or with no month: an advance
// @route   POST /api/payroll/:staffId/pay {month, amount, paidFrom, reference, day, requestId}
const pay = everywhere(async (req, res) => {
  const { expense, created } = await payroll.payOut(req.params.staffId, req.body.month, req.body, req.user);
  res.status(created ? 201 : 200).json(expense);
});

const getSlip = everywhere(async (req, res) => { sendSlip(res, await payroll.oneSlip(req.params.staffId, req.params.month)); });

// @route   GET /api/payroll/export/:month/:format
const exportMonth = everywhere(async (req, res, branch) => {
  const { month, slips } = await payroll.listMonth(req.params.month, branch);
  const headers = ['Name', 'Job', 'Days', 'Hours', 'Pay', 'Added', 'Taken off', 'Advance', 'To receive', 'Paid', 'State'];
  const total = (slip, kind) => slip.lines.filter((l) => l.kind === kind).reduce((sum, l) => sum + l.amount, 0);
  const rows = slips.map((s) => [
    s.name, s.role, s.days, (s.minutes / 60).toFixed(1), rupees(s.base), rupees(total(s, 'add')), rupees(total(s, 'deduct')), rupees(s.advanceTaken), rupees(s.net), rupees(s.paid), s.status === 'approved' ? 'Approved' : 'Not approved',
  ]);
  if (req.params.format === 'pdf') generatePDFReport(res, `Pay ${month}`, headers, rows);
  else await generateExcelReport(res, `Pay ${month}`, headers, rows);
});

module.exports = { sendSlip, getMonth, setTerm, getTerms, saveDraft, approve, reopen, pay, getSlip, exportMonth };
