require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const findBestGuestMatch = require('./config/name-match');
const { pmsDb, posDb, mdmDb } = require('./config/db');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = Number(process.env.PORT) || 3000;
const validStatuses = ['Reserved', 'Checked-In', 'Checked-Out', 'Cancelled', 'No-Show'];

app.use(express.json({ limit: '32kb' }));
app.use(express.static('public'));

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function asyncRoute(handler) {
  return (req, res) => Promise.resolve(handler(req, res)).catch(error => {
    console.error(`${req.method} ${req.path}:`, error);
    if (!res.headersSent) res.status(500).json({ error: 'The request could not be completed.' });
  });
}

async function logSync(eventType, description, source, target, status = 'SUCCESS', metadata = null) {
  const [result] = await mdmDb.query(
    `INSERT INTO sync_events
      (event_type, description, source_system, target_system, status, metadata)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [eventType, description, source, target, status, metadata ? JSON.stringify(metadata) : null]
  );
  const event = {
    id: result.insertId,
    event_type: eventType,
    description,
    source_module: source,
    target_module: target,
    status,
    metadata,
    created_at: new Date().toISOString()
  };
  io.emit('sync-event', event);
  return event;
}

app.get('/api/health', asyncRoute(async (req, res) => {
  await Promise.all([
    pmsDb.query('SELECT 1'),
    posDb.query('SELECT 1'),
    mdmDb.query('SELECT 1')
  ]);
  res.json({ status: 'ok', databases: ['pms_db', 'pos_db', 'mdm_db'] });
}));

app.get('/api/dashboard/stats', asyncRoute(async (req, res) => {
  const [[roomRows], [revenue], [active], [arrivals], [departures], [trend]] = await Promise.all([
    pmsDb.query('SELECT status, COUNT(*) AS count FROM rooms GROUP BY status'),
    pmsDb.query(`SELECT COALESCE(SUM(total_amount + COALESCE(folio_charges, 0)), 0) AS total
      FROM reservations WHERE status IN ('Checked-In', 'Checked-Out')`),
    pmsDb.query("SELECT COUNT(*) AS count FROM reservations WHERE status IN ('Reserved', 'Checked-In')"),
    pmsDb.query("SELECT COUNT(*) AS count FROM reservations WHERE check_in_date = CURDATE() AND status = 'Reserved'"),
    pmsDb.query("SELECT COUNT(*) AS count FROM reservations WHERE check_out_date = CURDATE() AND status = 'Checked-In'"),
    pmsDb.query(`SELECT DATE(created_at) AS date,
      COALESCE(SUM(total_amount + COALESCE(folio_charges, 0)), 0) AS total
      FROM reservations WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
      GROUP BY DATE(created_at) ORDER BY date`)
  ]);
  const rooms = { Available: 0, Reserved: 0, Occupied: 0, Cleaning: 0, Maintenance: 0 };
  roomRows.forEach(row => { if (Object.prototype.hasOwnProperty.call(rooms, row.status)) rooms[row.status] = safeNumber(row.count); });
  rooms.total = Object.values(rooms).reduce((sum, count) => sum + count, 0);
  res.json({
    rooms,
    revenue: safeNumber(revenue[0].total),
    activeBookings: safeNumber(active[0].count),
    arrivalsToday: safeNumber(arrivals[0].count),
    departuresToday: safeNumber(departures[0].count),
    revenueTrend: trend.map(row => ({ date: row.date, total: safeNumber(row.total) }))
  });
}));

app.get('/api/hotels', asyncRoute(async (req, res) => {
  const [rows] = await pmsDb.query('SELECT * FROM hotels ORDER BY id');
  res.json(rows);
}));

app.get('/api/rooms', asyncRoute(async (req, res) => {
  const { status, hotel_id: hotelId } = req.query;
  const conditions = [];
  const params = [];
  if (status) { conditions.push('r.status = ?'); params.push(status); }
  if (hotelId) { conditions.push('r.hotel_id = ?'); params.push(hotelId); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [rows] = await pmsDb.query(
    `SELECT r.*, h.name AS hotel_name FROM rooms r
     JOIN hotels h ON h.id = r.hotel_id ${where}
     ORDER BY h.name, r.room_number`,
    params
  );
  res.json(rows);
}));

app.get('/api/reservations', asyncRoute(async (req, res) => {
  const [rows] = await pmsDb.query(`SELECT r.*, g.guest_name, g.email, g.phone,
      rm.room_number, rm.room_type, rm.rate_per_night, h.name AS hotel_name,
      (COALESCE(r.total_amount, 0) + COALESCE(r.folio_charges, 0)) AS grand_total
    FROM reservations r JOIN guests g ON g.id = r.guest_id
    JOIN rooms rm ON rm.id = r.room_id JOIN hotels h ON h.id = rm.hotel_id
    ORDER BY CASE r.status WHEN 'Checked-In' THEN 1 WHEN 'Reserved' THEN 2
      WHEN 'Checked-Out' THEN 3 ELSE 4 END, r.check_in_date`);
  res.json(rows);
}));

app.post('/api/reservations', asyncRoute(async (req, res) => {
  const { guest_name: guestName, email = '', phone = '', room_id: roomId,
    check_in_date: checkIn, check_out_date: checkOut } = req.body || {};
  if (typeof guestName !== 'string' || !guestName.trim() || !roomId || !checkIn || !checkOut) {
    return res.status(400).json({ error: 'Guest name, room, check-in, and check-out are required.' });
  }
  if (!Number.isInteger(Number(roomId)) || !Number.isFinite(Date.parse(checkIn)) ||
      !Number.isFinite(Date.parse(checkOut)) || Date.parse(checkIn) >= Date.parse(checkOut)) {
    return res.status(400).json({ error: 'Choose a valid room and a check-out date after check-in.' });
  }

  const connection = await pmsDb.getConnection();
  let reservationId;
  let nights;
  let total;
  let roomNumber;
  try {
    await connection.beginTransaction();
    const [rooms] = await connection.query('SELECT * FROM rooms WHERE id = ? FOR UPDATE', [roomId]);
    if (!rooms.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'Room not found.' });
    }
    const room = rooms[0];
    const [conflicts] = await connection.query(`SELECT id FROM reservations
      WHERE room_id = ? AND status IN ('Reserved', 'Checked-In')
      AND check_in_date < ? AND check_out_date > ? LIMIT 1`,
    [roomId, checkOut, checkIn]);
    if (conflicts.length) {
      await connection.rollback();
      return res.status(409).json({ error: `Room ${room.room_number} is already booked for those dates.` });
    }
    const [matches] = await connection.query(
      'SELECT id FROM guests WHERE guest_name = ? ORDER BY id LIMIT 1',
      [guestName.trim()]
    );
    let guestId;
    if (matches.length) {
      guestId = matches[0].id;
    } else {
      const [guestResult] = await connection.query(
        'INSERT INTO guests (guest_name, email, phone) VALUES (?, ?, ?)',
        [guestName.trim(), email || null, phone || null]
      );
      guestId = guestResult.insertId;
    }
    nights = Math.ceil((Date.parse(checkOut) - Date.parse(checkIn)) / 86400000);
    total = Number((nights * safeNumber(room.rate_per_night)).toFixed(2));
    const [result] = await connection.query(`INSERT INTO reservations
      (guest_id, room_id, check_in_date, check_out_date, status, total_amount, folio_charges)
      VALUES (?, ?, ?, ?, 'Reserved', ?, 0)`,
    [guestId, roomId, checkIn, checkOut, total]);
    reservationId = result.insertId;
    roomNumber = room.room_number;
    await connection.query("UPDATE rooms SET status = 'Reserved' WHERE id = ?", [roomId]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  await logSync('BOOKING_CREATED',
    `New booking #${reservationId}: ${guestName.trim()} - room ${roomNumber} (${nights} nights, $${total.toFixed(2)})`,
    'Bookings', 'Rooms', 'SUCCESS', { reservation_id: reservationId, room_id: Number(roomId) });
  res.status(201).json({ success: true, reservation_id: reservationId, nights, total, room_number: roomNumber });
}));

app.put('/api/reservations/:id/status', asyncRoute(async (req, res) => {
  const { status } = req.body || {};
  if (!validStatuses.includes(status)) return res.status(400).json({ error: 'Invalid reservation status.' });
  const connection = await pmsDb.getConnection();
  let roomId;
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query('SELECT * FROM reservations WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'Reservation not found.' });
    }
    roomId = rows[0].room_id;
    await connection.query('UPDATE reservations SET status = ? WHERE id = ?', [status, req.params.id]);
    if (status === 'Checked-In') {
      await connection.query("UPDATE rooms SET status = 'Occupied' WHERE id = ?", [roomId]);
    } else if (['Checked-Out', 'Cancelled', 'No-Show'].includes(status)) {
      await connection.query("UPDATE rooms SET status = 'Available' WHERE id = ?", [roomId]);
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  await logSync(`RESERVATION_${status.toUpperCase().replace('-', '_')}`,
    `Reservation #${req.params.id} status updated to ${status}`, 'Bookings', 'Rooms');
  res.json({ success: true });
}));

app.get('/api/pms/data', asyncRoute(async (req, res) => {
  const [rows] = await pmsDb.query(`SELECT r.id, g.guest_name, rm.room_number, rm.room_type,
    r.check_in_date, r.check_out_date, r.total_amount, r.folio_charges,
    (COALESCE(r.total_amount, 0) + COALESCE(r.folio_charges, 0)) AS grand_total, r.status
    FROM reservations r JOIN guests g ON g.id = r.guest_id JOIN rooms rm ON rm.id = r.room_id
    WHERE r.status IN ('Checked-In', 'Reserved') ORDER BY r.status DESC, r.check_in_date`);
  res.json(rows);
}));

app.post('/api/pos/charge', asyncRoute(async (req, res) => {
  const { customer_name: customerName, amount, idempotency_key: requestedKey, item_ordered: itemOrdered = 'Guest charge' } = req.body || {};
  const numericAmount = Number(amount);
  if (typeof customerName !== 'string' || !customerName.trim() ||
      !Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ success: false, message: 'A guest name and positive charge amount are required.' });
  }
  if (typeof itemOrdered !== 'string' || !itemOrdered.trim()) {
    return res.status(400).json({ success: false, message: 'A charge description is required.' });
  }
  const idempotencyKey = typeof requestedKey === 'string' && requestedKey.trim()
    ? requestedKey.trim()
    : `auto-${require('crypto').randomUUID()}`;
  if (idempotencyKey.length > 128) {
    return res.status(400).json({ success: false, message: 'Idempotency keys must be 128 characters or fewer.' });
  }

  const [existing] = await posDb.query('SELECT id FROM transactions WHERE idempotency_key = ?', [idempotencyKey]);
  if (existing.length) {
    await logSync('IDEMPOTENT_SKIP', `Duplicate request for "${customerName}" ($${numericAmount.toFixed(2)}) ignored`, 'POS', 'PMS');
    return res.json({
      success: true, idempotent: true, message: 'Duplicate request ignored (idempotent).',
      existing_transaction_id: existing[0].id
    });
  }

  let insertResult;
  try {
    [insertResult] = await posDb.query(
      'INSERT INTO transactions (customer_name, item_ordered, amount, idempotency_key) VALUES (?, ?, ?, ?)',
      [customerName.trim(), itemOrdered.trim(), numericAmount, idempotencyKey]
    );
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      const [duplicate] = await posDb.query('SELECT id FROM transactions WHERE idempotency_key = ?', [idempotencyKey]);
      await logSync('IDEMPOTENT_SKIP', `Concurrent duplicate request for "${customerName}" ignored`, 'POS', 'PMS');
      return res.json({ success: true, idempotent: true, message: 'Duplicate request ignored (idempotent).',
        existing_transaction_id: duplicate[0].id });
    }
    throw error;
  }
  await logSync('POS_CHARGE', `$${numericAmount.toFixed(2)} charged at POS for "${customerName.trim()}"`, 'POS', 'PMS');

  const [checkedIn] = await pmsDb.query(`SELECT g.id, g.guest_name, r.id AS reservation_id, rm.room_number
    FROM guests g JOIN reservations r ON r.guest_id = g.id JOIN rooms rm ON rm.id = r.room_id
    WHERE r.status = 'Checked-In'`);
  const match = findBestGuestMatch(customerName, checkedIn);
  if (!match) {
    await logSync('SYNC_FAILED',
      `Guest "${customerName.trim()}" is not matched to a checked-in guest. $${numericAmount.toFixed(2)} remains in POS.`,
      'POS', 'PMS', 'FAILED', { transaction_id: insertResult.insertId });
    return res.json({
      success: 'partial',
      message: `$${numericAmount.toFixed(2)} recorded in POS, but "${customerName.trim()}" could not be matched to a checked-in guest.`,
      pos_transaction_id: insertResult.insertId
    });
  }

  await pmsDb.query(
    'UPDATE reservations SET folio_charges = COALESCE(folio_charges, 0) + ? WHERE id = ?',
    [numericAmount, match.guest.reservation_id]
  );
  const confidenceLabel = match.score >= 95 ? 'exact' : match.score >= 75 ? 'strong' : 'fuzzy';
  await logSync('SYNC_SUCCESS',
    `Matched "${customerName.trim()}" to "${match.matchedName}" (${match.score}% ${confidenceLabel}). $${numericAmount.toFixed(2)} added to folio.`,
    'POS', 'PMS', 'SUCCESS',
    { confidence: match.score, matched_to: match.matchedName, reservation_id: match.guest.reservation_id });
  res.json({
    success: true,
    message: `$${numericAmount.toFixed(2)} charged to ${match.guest.guest_name} (${match.score}% match).`,
    matched_to: match.guest.guest_name,
    confidence: match.score,
    room_number: match.guest.room_number
  });
}));

async function unsafeReadModifyWrite(reservationId, amount) {
  const [rows] = await pmsDb.query(
    'SELECT COALESCE(folio_charges, 0) AS folio_charges FROM reservations WHERE id = ?',
    [reservationId]
  );
  const current = safeNumber(rows[0].folio_charges);
  await new Promise(resolve => setTimeout(resolve, 150));
  await pmsDb.query('UPDATE reservations SET folio_charges = ? WHERE id = ?', [current + amount, reservationId]);
}

app.post('/api/pos/concurrent-charge', asyncRoute(async (req, res) => {
  const { customer_name: customerName, amounts, mode = 'unsafe' } = req.body || {};
  if (typeof customerName !== 'string' || !customerName.trim() ||
      !Array.isArray(amounts) || amounts.length !== 2 ||
      amounts.some(amount => !Number.isFinite(Number(amount)) || Number(amount) <= 0) ||
      !['unsafe', 'safe'].includes(mode)) {
    return res.status(400).json({ error: 'Provide a checked-in guest, two positive amounts, and mode unsafe or safe.' });
  }
  const [rows] = await pmsDb.query(`SELECT r.id, COALESCE(r.folio_charges, 0) AS folio_charges
    FROM reservations r JOIN guests g ON g.id = r.guest_id
    WHERE g.guest_name = ? AND r.status = 'Checked-In' LIMIT 1`, [customerName.trim()]);
  if (!rows.length) return res.status(404).json({ error: 'No checked-in reservation found for this guest.' });

  const [amountA, amountB] = amounts.map(Number);
  const reservationId = rows[0].id;
  const before = safeNumber(rows[0].folio_charges);
  await logSync('RACE_START', `Mode=${mode.toUpperCase()}: two terminals charging "${customerName.trim()}" with $${amountA} + $${amountB}`,
    'POS-A / POS-B', 'PMS');
  if (mode === 'unsafe') {
    await Promise.all([
      unsafeReadModifyWrite(reservationId, amountA),
      unsafeReadModifyWrite(reservationId, amountB)
    ]);
  } else {
    await Promise.all([
      pmsDb.query('UPDATE reservations SET folio_charges = COALESCE(folio_charges, 0) + ? WHERE id = ?', [amountA, reservationId]),
      pmsDb.query('UPDATE reservations SET folio_charges = COALESCE(folio_charges, 0) + ? WHERE id = ?', [amountB, reservationId])
    ]);
  }
  const [afterRows] = await pmsDb.query(
    'SELECT COALESCE(folio_charges, 0) AS folio_charges FROM reservations WHERE id = ?',
    [reservationId]
  );
  const after = safeNumber(afterRows[0].folio_charges);
  const expectedDelta = amountA + amountB;
  const actualDelta = Number((after - before).toFixed(2));
  const lostUpdate = Math.abs(actualDelta - expectedDelta) > 0.01;
  await logSync(lostUpdate ? 'RACE_LOST_UPDATE' : 'RACE_COMPLETE',
    lostUpdate ? `LOST UPDATE: expected +$${expectedDelta}, received +$${actualDelta}` : `Both charges applied (+$${actualDelta}).`,
    'PMS', 'PMS', lostUpdate ? 'FAILED' : 'SUCCESS');
  res.json({
    mode, before, after, expected_delta: expectedDelta, actual_delta: actualDelta, lost_update: lostUpdate,
    explanation: lostUpdate
      ? 'Both terminals read the same starting balance; the last write overwrote the first.'
      : 'Atomic database increments applied both charges.'
  });
}));

app.post('/api/etl', asyncRoute(async (req, res) => {
  const connection = await mdmDb.getConnection();
  try {
    await connection.beginTransaction();
    await logSync('ETL_START', 'Beginning ETL: extract, transform, load.', 'PMS + POS', 'MDM');
    const [[pmsGuests], [posTransactions], [reservations]] = await Promise.all([
      pmsDb.query('SELECT * FROM guests'),
      posDb.query('SELECT * FROM transactions'),
      pmsDb.query('SELECT * FROM reservations')
    ]);
    const processed = [];
    for (const guest of pmsGuests) {
      let spend = 0;
      let lowestConfidence = 100;
      for (const transaction of posTransactions) {
        const match = findBestGuestMatch(transaction.customer_name, [guest], 0.4);
        if (match) {
          spend += safeNumber(transaction.amount);
          lowestConfidence = Math.min(lowestConfidence, match.score);
        }
      }
      const guestReservations = reservations.filter(row => row.guest_id === guest.id);
      const stays = guestReservations.filter(row => row.status === 'Checked-Out').length;
      const nights = guestReservations.reduce((sum, row) => {
        const count = Math.ceil((new Date(row.check_out_date) - new Date(row.check_in_date)) / 86400000);
        return sum + (Number.isFinite(count) ? count : 0);
      }, 0);
      const tier = spend >= 500 ? 'Platinum' : spend >= 200 ? 'Gold' : spend >= 100 ? 'Silver' : 'Bronze';
      await connection.query(`INSERT INTO golden_records
        (clean_name, pms_guest_id, total_pos_spend, match_confidence, loyalty_tier, total_stays, total_nights)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE clean_name = VALUES(clean_name),
          total_pos_spend = VALUES(total_pos_spend), match_confidence = VALUES(match_confidence),
          loyalty_tier = VALUES(loyalty_tier), total_stays = VALUES(total_stays), total_nights = VALUES(total_nights)`,
      [guest.guest_name, guest.id, Number(spend.toFixed(2)), lowestConfidence, tier, stays, nights]);
      processed.push({ name: guest.guest_name, spend: Number(spend.toFixed(2)), tier, stays });
    }
    const orphans = posTransactions.filter(transaction =>
      !findBestGuestMatch(transaction.customer_name, pmsGuests, 0.4));
    await connection.commit();
    await logSync('ETL_COMPLETE', `Processed ${processed.length} guests. ${orphans.length} orphan transactions flagged.`,
      'PMS + POS', 'MDM', 'SUCCESS', { processed: processed.length, orphans: orphans.length });
    res.json({
      processed: processed.length,
      orphans: orphans.length,
      details: processed,
      orphan_transactions: orphans.map(transaction => ({
        id: transaction.id, name: transaction.customer_name, amount: transaction.amount, item: transaction.item_ordered
      }))
    });
  } catch (error) {
    await connection.rollback();
    await logSync('ETL_ERROR', `ETL failed: ${error.message}`, 'PMS + POS', 'MDM', 'FAILED');
    throw error;
  } finally {
    connection.release();
  }
}));

app.get('/api/mdm/data', asyncRoute(async (req, res) => {
  const [rows] = await mdmDb.query('SELECT * FROM golden_records ORDER BY total_pos_spend DESC, pms_guest_id');
  res.json(rows);
}));

app.get('/api/checkout/:guest_id', asyncRoute(async (req, res) => {
  const guestId = Number(req.params.guest_id);
  if (!Number.isInteger(guestId) || guestId < 1) return res.status(400).json({ error: 'Guest ID must be a positive integer.' });
  const [rows] = await mdmDb.query(`SELECT g.clean_name, COALESCE(g.total_pos_spend, 0) AS mdm_pos_spend,
      COALESCE(g.match_confidence, 100) AS match_confidence, g.loyalty_tier,
      COALESCE(g.total_stays, 0) AS total_stays, COALESCE(g.total_nights, 0) AS total_nights,
      r.id AS reservation_id, rm.room_number, rm.room_type, COALESCE(rm.rate_per_night, 0) AS rate_per_night,
      r.check_in_date, r.check_out_date, COALESCE(r.total_amount, 0) AS total_amount,
      COALESCE(r.folio_charges, 0) AS folio_charges,
      COALESCE(r.total_amount, 0) + COALESCE(r.folio_charges, 0) AS grand_total
    FROM golden_records g
    JOIN pms_db.reservations r ON r.guest_id = g.pms_guest_id
    JOIN pms_db.rooms rm ON rm.id = r.room_id
    WHERE g.pms_guest_id = ? AND r.status IN ('Checked-In', 'Reserved') LIMIT 1`, [guestId]);
  if (!rows.length) return res.status(404).json({ error: 'No active reservation or MDM record found. Run ETL first.' });
  await logSync('CHECKOUT', `Virtualized receipt generated for guest #${guestId}.`, 'MDM + PMS', 'Client');
  res.json({ message: 'Checkout receipt generated.', receipt: rows[0],
    note: 'Generated via cross-database JOIN: data is virtualized, not copied.' });
}));

app.get('/api/sync/log', asyncRoute(async (req, res) => {
  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 200) : 50;
  const [rows] = await mdmDb.query('SELECT * FROM sync_events ORDER BY id DESC LIMIT ?', [limit]);
  res.json(rows);
}));

app.post('/api/reset', asyncRoute(async (req, res) => {
  await pmsDb.query("UPDATE reservations SET folio_charges = 0 WHERE status IN ('Reserved', 'Checked-In')");
  await posDb.query("DELETE FROM transactions WHERE idempotency_key NOT LIKE 'pre-%'");
  await mdmDb.query('DELETE FROM golden_records');
  await mdmDb.query('DELETE FROM sync_events');
  await logSync('SYSTEM_RESET', 'Dynamic folios, POS transactions, and MDM records cleared; seed data preserved.', 'Admin', 'All');
  res.json({ success: true, message: 'System reset. Seed data preserved.' });
}));

app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));

async function start() {
  await Promise.all([pmsDb.query('SELECT 1'), posDb.query('SELECT 1'), mdmDb.query('SELECT 1')]);
  server.listen(PORT, () => {
    console.log(`Grand Horizon Hotel Management System running at http://localhost:${PORT}`);
  });
}

start().catch(error => {
  console.error('Could not start. Check that MySQL is running and all three databases exist.', error.message);
  process.exitCode = 1;
});

async function close() {
  await Promise.all([pmsDb.end(), posDb.end(), mdmDb.end()]);
  server.close();
}
process.on('SIGINT', close);
process.on('SIGTERM', close);
