import assert from 'node:assert/strict';
import { createSmsGateway, toE164 } from '../server/sms.js';

const silent = { log() {}, warn() {}, error() {} };
let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`✓ ${name}`); };

check('Kazakh numbers are normalized to E.164', () => {
  assert.equal(toE164('+7 701 000-00-00'), '+77010000000');
  assert.equal(toE164('8 701 000 00 00'), '+77010000000');
  assert.equal(toE164('7010000000'), '+77010000000');
});

let captured;
const gateway = createSmsGateway({
  provider: 'autocall',
  autocallApiKey: 'test-key',
  autocallBrand: 'KokTaxi',
  autocallLanguage: 'ru',
  autocallTtl: 300,
  logger: silent,
  fetchImpl: async (url, options) => {
    captured = { url, options, body: JSON.parse(options.body) };
    return new Response(JSON.stringify({ id: 42, status: 'sent', cost: 12 }), { status: 201 });
  },
});

const result = await gateway.send({ to: '+7 701 000-00-00', text: 'ignored', code: '123456', purpose: 'login' });
check('AutoCall OTP request uses the documented endpoint and payload', () => {
  assert.equal(captured.url, 'https://autocall.kz/api/v1/otp/sms');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers.Authorization, 'Bearer test-key');
  assert.equal(captured.options.headers.Accept, 'application/json');
  assert.deepEqual(captured.body, {
    number: '+77010000000',
    code: '123456',
    brand: 'KokTaxi',
    language: 'ru',
    ttl: 300,
    custom_id: 'login',
  });
});
check('AutoCall OTP response is returned to the caller', () => {
  assert.equal(result.delivery, 'autocall');
  assert.equal(result.providerId, 42);
  assert.equal(result.item.providerStatus, 'sent');
  assert.equal(result.item.providerCost, 12);
});

const rejected = createSmsGateway({
  provider: 'autocall',
  autocallApiKey: 'test-key',
  logger: silent,
  fetchImpl: async () => new Response(JSON.stringify({ message: 'insufficient funds' }), { status: 402 }),
});
await assert.rejects(
  rejected.send({ to: '+77010000000', text: 'x', code: '123456', purpose: 'login' }),
  (err) => err.code === 'AUTOCALL_BALANCE' && err.status === 402,
);
check('AutoCall insufficient balance is mapped to AUTOCALL_BALANCE', () => assert.ok(true));

const missingKey = createSmsGateway({ provider: 'autocall', autocallApiKey: '', logger: silent });
await assert.rejects(
  missingKey.send({ to: '+77010000000', text: 'x', code: '123456' }),
  /not configured/,
);
check('AutoCall without a key fails closed', () => assert.ok(true));

let called = 0;
const logGateway = createSmsGateway({
  provider: '',
  providerUrl: '',
  debug: true,
  logger: silent,
  fetchImpl: async () => { called += 1; return new Response('{}'); },
});
const logResult = await logGateway.send({ to: '+77010000000', text: 'demo', code: '123456', purpose: 'login' });
check('Log mode keeps demo codes without calling the network', () => {
  assert.equal(logResult.delivery, 'log');
  assert.equal(called, 0);
  assert.equal(logGateway.status().mode, 'log');
});

console.log(`\nAll ${passed} SMS provider checks passed.`);
