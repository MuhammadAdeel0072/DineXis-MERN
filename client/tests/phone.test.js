// One rule for phone numbers, whatever way someone writes them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileNumber, savedPhone } from '../src/utils/phone.js';

test('every usual way to write a Pakistani mobile number gives the same one', () => {
  for (const typed of ['03001234567', '0300 1234567', '0300-1234567', '0300 123 4567', ' 03001234567 ', '+923001234567', '+92 300 1234567', '+92-300-1234567', '+92 (0)300 1234567',
    '00923001234567', '0092 300 1234567', '923001234567', '3001234567', '(0300) 123.4567', '+92\u00a0300\u00a01234567']) assert.equal(mobileNumber(typed), '03001234567', typed);
});
test('what is not a mobile number is refused', () => {
  for (const typed of ['', null, undefined, '0300123456', '030012345678', '04212345678', '+14155550123', '+92 42 1234567', '0300-CALL-US', '92', '0092']) assert.equal(mobileNumber(typed), '', String(typed));
});
test('a saved number is ready for the form; an unusual one is shown as it is', () => {
  assert.equal(savedPhone({ phone: '+92 300 1234567' }), '03001234567');
  assert.equal(savedPhone({ phoneNumber: '0092-300-1234567' }), '03001234567');
  assert.equal(savedPhone({ phone: '042 1234567' }), '042 1234567');
  assert.equal(savedPhone(null), '');
});
