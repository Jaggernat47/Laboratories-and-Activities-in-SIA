const test = require('node:test');
const assert = require('node:assert/strict');
const findBestGuestMatch = require('../config/name-match');

test('matches case variations while returning the canonical PMS name', () => {
  const guests = [{ id: 1, guest_name: 'Bob Smith' }];
  const result = findBestGuestMatch('ROBERT SMITH', guests);
  assert.equal(result.guest.id, 1);
  assert.equal(result.matchedName, 'Bob Smith');
  assert.ok(result.score >= 55);
});

test('normalizes diacritics and rejects names below the matching threshold', () => {
  const guests = [{ id: 12, guest_name: 'Jose Garcia' }, { id: 3, guest_name: 'Michael Scott' }];
  assert.equal(findBestGuestMatch('JOSÉ GARCÍA', guests).guest.id, 12);
  assert.equal(findBestGuestMatch('M. Scott', guests), null);
});

test('does not match blank input or blank candidate records', () => {
  assert.equal(findBestGuestMatch('  ', [{ guest_name: 'Bob Smith' }]), null);
  assert.equal(findBestGuestMatch('Bob Smith', [{ guest_name: '  ' }]), null);
});
