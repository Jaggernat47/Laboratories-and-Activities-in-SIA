-- Run these queries in Workbench, DBeaver, or phpMyAdmin after setup.sql.
-- The source records intentionally contain data-quality defects; do not "fix"
-- the seed data before completing the worksheet.

-- Baseline counts
SELECT COUNT(*) AS hotel_count FROM pms_db.hotels;
SELECT COUNT(*) AS room_count FROM pms_db.rooms;
SELECT COUNT(*) AS reservation_count FROM pms_db.reservations;
SELECT COUNT(*) AS checked_in_count FROM pms_db.reservations WHERE status = 'Checked-In';
SELECT COUNT(*) AS available_room_count FROM pms_db.rooms WHERE status = 'Available';
SELECT COUNT(*) AS transaction_count FROM pos_db.transactions;

-- PMS guest data quality
SELECT id, guest_name, email, phone
FROM pms_db.guests
WHERE email IS NULL OR TRIM(email) = '';

SELECT id, guest_name, email
FROM pms_db.guests
WHERE email NOT REGEXP '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$';

SELECT LOWER(TRIM(guest_name)) AS normalized_name, COUNT(*) AS records,
       GROUP_CONCAT(id ORDER BY id) AS guest_ids
FROM pms_db.guests
GROUP BY LOWER(TRIM(guest_name))
HAVING COUNT(*) > 1;

SELECT id, guest_name, email, phone
FROM pms_db.guests
WHERE guest_name IS NULL OR TRIM(guest_name) = '';

SELECT id, guest_name, email, phone
FROM pms_db.guests
WHERE guest_name <> TRIM(guest_name)
   OR guest_name REGEXP '[[:lower:]]' = 0;

SELECT id, guest_name, email
FROM pms_db.guests
WHERE email LIKE '%invalid%' OR email NOT LIKE '%@%.%';

SELECT id, guest_name, phone
FROM pms_db.guests
WHERE phone IS NULL OR TRIM(phone) = '';

SELECT id, guest_name, email
FROM pms_db.guests
WHERE guest_name IN ('Bob Smith', 'Bobby Smith', 'Robert Smithers', 'Michal Scott', 'Michael Scott');

-- PMS room/reservation integrity checks
SELECT id, hotel_id, room_number, rate_per_night
FROM pms_db.rooms
WHERE rate_per_night <= 0;

SELECT id, guest_id, room_id, check_in_date, check_out_date, status
FROM pms_db.reservations
WHERE check_out_date <= check_in_date;

SELECT a.id AS reservation_a, b.id AS reservation_b, a.room_id
FROM pms_db.reservations a
JOIN pms_db.reservations b ON b.room_id = a.room_id AND b.id > a.id
WHERE a.status IN ('Reserved', 'Checked-In')
  AND b.status IN ('Reserved', 'Checked-In')
  AND a.check_in_date < b.check_out_date
  AND a.check_out_date > b.check_in_date;

-- POS transaction quality issues
SELECT id, customer_name, item_ordered, amount
FROM pos_db.transactions
WHERE amount IS NULL OR amount <= 0;

SELECT id, customer_name, item_ordered, amount
FROM pos_db.transactions
WHERE customer_name IS NULL OR TRIM(customer_name) = '';

SELECT id, customer_name, item_ordered, amount
FROM pos_db.transactions
WHERE LENGTH(TRIM(customer_name)) < 5;

SELECT id, customer_name, item_ordered, amount
FROM pos_db.transactions
WHERE customer_name LIKE '%Tenant%'
   OR customer_name LIKE '%Micheal%'
   OR customer_name LIKE '%Michal%';

SELECT id, customer_name, item_ordered, amount
FROM pos_db.transactions
WHERE customer_name <> TRIM(customer_name)
   OR customer_name REGEXP '[[:lower:]]' = 0;

-- Cross-silo names that may be missing or ambiguous in the PMS.
SELECT t.id, t.customer_name, t.item_ordered, t.amount
FROM pos_db.transactions t
LEFT JOIN pms_db.guests g ON LOWER(TRIM(g.guest_name)) = LOWER(TRIM(t.customer_name))
WHERE g.id IS NULL;

-- Seed guest and POS data for detailed worksheet comparison.
SELECT * FROM pms_db.guests ORDER BY id;
SELECT * FROM pos_db.transactions ORDER BY id;
