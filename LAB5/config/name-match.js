const stringSimilarity = require('string-similarity');

function normalizeName(name) {
  return name.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase('en');
}

function findBestGuestMatch(typedName, guests, threshold = 0.55) {
  if (typeof typedName !== 'string' || !typedName.trim() || !Array.isArray(guests) || !guests.length) return null;
  const usableGuests = guests.filter(guest => typeof guest.guest_name === 'string' && guest.guest_name.trim());
  if (!usableGuests.length) return null;
  const { bestMatch, bestMatchIndex } = stringSimilarity.findBestMatch(
    normalizeName(typedName),
    usableGuests.map(guest => normalizeName(guest.guest_name))
  );
  if (bestMatch.rating < threshold) return null;
  return {
    guest: usableGuests[bestMatchIndex],
    score: Math.round(bestMatch.rating * 100),
    matchedName: usableGuests[bestMatchIndex].guest_name.trim()
  };
}

module.exports = findBestGuestMatch;
