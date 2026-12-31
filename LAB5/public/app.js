const socket = io();
const titles = {
  dashboard: 'Dashboard', bookings: 'Bookings', rooms: 'Rooms', pos: 'POS Terminal',
  mdm: 'Master Data Management', labs: 'Advanced Labs', synclog: 'Sync Log'
};
let syncCount = 0;
let revenueChart;
let roomChart;
let hotels = [];
let reservations = [];
let idemPayload = '';
let idemKey = '';

const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const money = value => `$${number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dateText = value => {
  if (!value) return '';
  const text = typeof value === 'string' ? value.slice(0, 10) : new Date(value).toISOString().slice(0, 10);
  return text;
};

async function api(method, path, body) {
  const options = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) options.body = JSON.stringify(body);
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || data.message || `Request failed (${response.status})`);
  return data;
}

function toast(message, kind = 'success') {
  const element = $('#toast');
  element.textContent = message;
  element.className = `toast show ${kind === 'success' ? '' : kind}`;
  clearTimeout(element.timer);
  element.timer = setTimeout(() => { element.className = 'toast'; }, 3300);
}

function setMessage(element, message, kind = '') {
  element.className = `message-box ${kind}`;
  element.textContent = message;
}

function navigateTo(view) {
  if (!titles[view]) return;
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === view));
  document.querySelectorAll('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
  $('#viewTitle').textContent = titles[view];
  const loaders = {
    dashboard: loadDashboard, bookings: loadBookings, rooms: loadRooms,
    pos: loadPOS, mdm: loadMDM, synclog: loadSyncLog
  };
  if (loaders[view]) loaders[view]().catch(showError);
}

document.querySelectorAll('.nav-item').forEach(item => item.addEventListener('click', () => navigateTo(item.dataset.view)));
document.querySelectorAll('[data-goto]').forEach(item => item.addEventListener('click', () => navigateTo(item.dataset.goto)));

function updateClock() {
  $('#clock').textContent = new Date().toLocaleString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}
updateClock();
setInterval(updateClock, 30000);

function renderSyncEvent(event, containerId, limit) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const row = document.createElement('div');
  row.className = `event-row ${escapeHtml(event.status || '')}`;
  const time = event.created_at ? new Date(event.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
  row.innerHTML = `<div class="event-row-header"><span>${escapeHtml(event.event_type)}</span><time>${escapeHtml(time)}</time></div>
    <div class="event-description">${escapeHtml(event.description)}</div>
    <div class="event-meta">${escapeHtml(event.source_module || event.source_system || '')} → ${escapeHtml(event.target_module || event.target_system || '')}</div>`;
  container.prepend(row);
  while (container.children.length > limit) container.lastElementChild.remove();
}

socket.on('sync-event', event => {
  syncCount++;
  $('#syncCount').textContent = `${syncCount} live`;
  renderSyncEvent(event, 'dashSyncEvents', 5);
  renderSyncEvent(event, 'syncLogFull', 100);
  if (['SYNC_SUCCESS', 'RACE_COMPLETE', 'RACE_LOST_UPDATE', 'BOOKING_CREATED',
    'RESERVATION_CHECKED_IN', 'RESERVATION_CHECKED_OUT'].includes(event.event_type)) {
    if ($('#view-dashboard').classList.contains('active')) loadDashboard().catch(showError);
    if ($('#view-bookings').classList.contains('active')) loadBookings().catch(showError);
    if ($('#view-pos').classList.contains('active')) loadPOS().catch(showError);
  }
});

async function loadHotels() {
  hotels = await api('GET', '/api/hotels');
  const optionList = hotels.map(hotel => `<option value="${hotel.id}">${escapeHtml(hotel.name)}</option>`).join('');
  $('#bkHotel').innerHTML = '<option value="">Select hotel</option>' + optionList;
  $('#roomFilterHotel').innerHTML = '<option value="">All properties</option>' + optionList;
}

async function loadDashboard() {
  const stats = await api('GET', '/api/dashboard/stats');
  const rooms = stats.rooms || {};
  const occupancy = number(rooms.total) ? Math.round(((number(rooms.Occupied) + number(rooms.Reserved)) / number(rooms.total)) * 100) : 0;
  $('#kpiOccupancy').textContent = `${occupancy}%`;
  $('#kpiOccupancySub').textContent = `${number(rooms.Occupied) + number(rooms.Reserved)} of ${number(rooms.total)} rooms`;
  $('#kpiRevenue').textContent = `$${number(stats.revenue).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  $('#kpiActive').textContent = number(stats.activeBookings);
  $('#kpiTodayActivity').textContent = number(stats.arrivalsToday) + number(stats.departuresToday);
  $('#kpiTodaySub').textContent = `${number(stats.arrivalsToday)} arrivals · ${number(stats.departuresToday)} departures`;
  drawRevenue(stats.revenueTrend || []);
  drawRooms(rooms);

  const all = await api('GET', '/api/reservations');
  const active = all.filter(row => ['Checked-In', 'Reserved'].includes(row.status)).slice(0, 6);
  $('#dashReservations').innerHTML = active.length ? `<table><thead><tr><th>Guest</th><th>Room</th><th>Dates</th><th>Status</th></tr></thead><tbody>
    ${active.map(row => `<tr><td>${escapeHtml(row.guest_name)}</td><td>${escapeHtml(row.room_number)}</td>
      <td>${dateText(row.check_in_date)} – ${dateText(row.check_out_date)}</td><td>${statusBadge(row.status)}</td></tr>`).join('')}
    </tbody></table>` : '<p class="muted">No active reservations.</p>';
}

function drawRevenue(trend) {
  const canvas = $('#revenueChart');
  if (!window.Chart) {
    canvas.parentElement.innerHTML = '<p class="muted">Revenue chart unavailable. Check your internet connection for Chart.js.</p>';
    return;
  }
  const days = [];
  for (let offset = 6; offset >= 0; offset--) {
    const day = new Date();
    day.setHours(12, 0, 0, 0);
    day.setDate(day.getDate() - offset);
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    const match = trend.find(item => dateText(item.date) === key);
    days.push({ label: day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), total: number(match && match.total) });
  }
  if (revenueChart) revenueChart.destroy();
  revenueChart = new Chart(canvas, {
    type: 'line',
    data: { labels: days.map(day => day.label), datasets: [{ data: days.map(day => day.total),
      borderColor: '#527f9f', backgroundColor: 'rgba(82,127,159,.12)', fill: true, tension: .36,
      pointRadius: 3, pointBackgroundColor: '#527f9f', borderWidth: 2 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, grid: { color: '#eef1f3' }, ticks: { callback: value => `$${value}` } },
        x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true } } } }
  });
}

function drawRooms(rooms) {
  const canvas = $('#roomChart');
  if (!window.Chart) return;
  if (roomChart) roomChart.destroy();
  roomChart = new Chart(canvas, {
    type: 'doughnut',
    data: { labels: ['Available', 'Reserved', 'Occupied'], datasets: [{
      data: [number(rooms.Available), number(rooms.Reserved), number(rooms.Occupied)],
      backgroundColor: ['#55a487', '#d0a557', '#c96964'], borderColor: '#fff', borderWidth: 4
    }] },
    options: { maintainAspectRatio: false, cutout: '68%', plugins: { legend: { position: 'bottom',
      labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 7, padding: 14, font: { size: 10 } } } } }
  });
}

function statusBadge(status) {
  return `<span class="status ${String(status).toLowerCase()}">${escapeHtml(status)}</span>`;
}

async function loadBookings() {
  if (!hotels.length) await loadHotels();
  const today = new Date();
  const iso = offset => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  if (!$('#bkCheckIn').value) $('#bkCheckIn').value = iso(0);
  if (!$('#bkCheckOut').value) $('#bkCheckOut').value = iso(1);
  reservations = await api('GET', '/api/reservations');
  renderBookings();
  updateBookingEstimate();
}

function renderBookings() {
  const query = $('#bookingSearch').value.trim().toLowerCase();
  const filtered = reservations.filter(row => !query ||
    row.guest_name.toLowerCase().includes(query) || row.room_number.toLowerCase().includes(query));
  if (!filtered.length) {
    $('#bookingsList').innerHTML = '<p class="muted" style="padding:14px">No reservations match your search.</p>';
    return;
  }
  $('#bookingsList').innerHTML = `<table><thead><tr><th>ID</th><th>Guest</th><th>Hotel · Room</th><th>Stay</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead><tbody>
    ${filtered.map(row => {
      const actions = row.status === 'Reserved'
        ? `<button class="button button-success action-small" data-status="Checked-In" data-id="${row.id}">Check in</button> <button class="button button-outline action-small" data-status="Cancelled" data-id="${row.id}">Cancel</button>`
        : row.status === 'Checked-In' ? `<button class="button button-outline action-small" data-status="Checked-Out" data-id="${row.id}">Check out</button>` : '—';
      return `<tr><td>#${row.id}</td><td>${escapeHtml(row.guest_name)}<br><span class="muted">${escapeHtml(row.email || '')}</span></td>
        <td>${escapeHtml(row.hotel_name)}<br><span class="muted">${escapeHtml(row.room_number)} · ${escapeHtml(row.room_type)}</span></td>
        <td>${dateText(row.check_in_date)}<br>${dateText(row.check_out_date)}</td>
        <td>${money(row.grand_total)}</td><td>${statusBadge(row.status)}</td><td>${actions}</td></tr>`;
    }).join('')}</tbody></table>`;
  $('#bookingsList').querySelectorAll('[data-status]').forEach(button =>
    button.addEventListener('click', () => updateReservation(button.dataset.id, button.dataset.status)));
}

async function updateReservation(id, status) {
  try {
    await api('PUT', `/api/reservations/${id}/status`, { status });
    toast(`Reservation #${id} updated: ${status}`);
    await Promise.all([loadBookings(), loadRooms(), loadDashboard()]);
  } catch (error) { showError(error); }
}

async function loadBookingRooms() {
  const hotelId = $('#bkHotel').value;
  const select = $('#bkRoom');
  if (!hotelId) {
    select.innerHTML = '<option value="">Select hotel first</option>';
    updateBookingEstimate();
    return;
  }
  const rooms = await api('GET', `/api/rooms?hotel_id=${encodeURIComponent(hotelId)}`);
  select.innerHTML = '<option value="">Select room</option>' + rooms.map(room =>
    `<option value="${room.id}" data-rate="${number(room.rate_per_night)}">${escapeHtml(room.room_number)} · ${escapeHtml(room.room_type)} · ${money(room.rate_per_night)}/night</option>`
  ).join('');
  updateBookingEstimate();
}

function updateBookingEstimate() {
  const selected = $('#bkRoom').selectedOptions[0];
  const start = Date.parse($('#bkCheckIn').value);
  const end = Date.parse($('#bkCheckOut').value);
  if (selected && selected.dataset.rate && Number.isFinite(start) && Number.isFinite(end) && end > start) {
    const nights = Math.ceil((end - start) / 86400000);
    $('#bookingEstimate').textContent = `${nights} night${nights === 1 ? '' : 's'} · ${money(nights * number(selected.dataset.rate))}`;
  } else $('#bookingEstimate').textContent = '';
}

$('#bookingForm').addEventListener('submit', async event => {
  event.preventDefault();
  const payload = {
    guest_name: $('#bkGuestName').value.trim(),
    email: $('#bkEmail').value.trim(),
    phone: $('#bkPhone').value.trim(),
    room_id: Number($('#bkRoom').value),
    check_in_date: $('#bkCheckIn').value,
    check_out_date: $('#bkCheckOut').value
  };
  try {
    const result = await api('POST', '/api/reservations', payload);
    toast(`Reservation #${result.reservation_id} created · ${result.nights} nights · ${money(result.total)}`);
    event.target.reset();
    $('#bkRoom').innerHTML = '<option value="">Select hotel first</option>';
    $('#bookingEstimate').textContent = '';
    await Promise.all([loadBookings(), loadRooms(), loadDashboard()]);
  } catch (error) { showError(error); }
});

async function loadRooms() {
  if (!hotels.length) await loadHotels();
  const params = new URLSearchParams();
  if ($('#roomFilterHotel').value) params.set('hotel_id', $('#roomFilterHotel').value);
  if ($('#roomFilterStatus').value) params.set('status', $('#roomFilterStatus').value);
  const rooms = await api('GET', `/api/rooms?${params}`);
  $('#roomGrid').innerHTML = rooms.length ? rooms.map(room => `<article class="room-card ${escapeHtml(room.status)}">
    <div class="room-number">${escapeHtml(room.room_number)}</div><div class="room-hotel">${escapeHtml(room.hotel_name)} · Floor ${room.floor}</div>
    <span class="room-type">${escapeHtml(room.room_type)}</span><span class="room-status ${escapeHtml(room.status)}">${escapeHtml(room.status)}</span>
    <div class="room-rate">${money(room.rate_per_night)} / night</div></article>`).join('') : '<p class="muted">No rooms match the selected filters.</p>';
}

async function loadPOS() {
  const rows = await api('GET', '/api/reservations');
  const guests = rows.filter(row => row.status === 'Checked-In');
  $('#posCheckedIn').innerHTML = guests.length ? `<div class="table-scroll"><table><thead><tr><th>Guest</th><th>Room</th><th>Folio</th></tr></thead><tbody>
    ${guests.map(row => `<tr><td>${escapeHtml(row.guest_name)}</td><td>${escapeHtml(row.room_number)}</td><td>${money(row.folio_charges)}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="muted">No checked-in guests.</p>';
}

$('#posForm').addEventListener('submit', async event => {
  event.preventDefault();
  const customerName = $('#posName').value.trim();
  const amount = Number($('#posAmount').value);
  const item = $('#posItem').value.trim() || 'Guest charge';
  const payloadSignature = JSON.stringify([customerName, amount, item]);
  let idempotencyKey;
  if ($('#useIdempotency').checked) {
    if (idemPayload !== payloadSignature) {
      idemPayload = payloadSignature;
      idemKey = `ui-${crypto.randomUUID()}`;
    }
    idempotencyKey = idemKey;
  }
  setMessage($('#posStatus'), 'Processing charge…');
  try {
    const result = await api('POST', '/api/pos/charge', {
      customer_name: customerName, amount, item_ordered: item, idempotency_key: idempotencyKey
    });
    const kind = result.success === 'partial' ? 'warn' : 'success';
    setMessage($('#posStatus'), result.message, kind);
    toast(result.message, kind === 'warn' ? 'warn' : 'success');
    await loadPOS();
  } catch (error) {
    setMessage($('#posStatus'), error.message, 'error');
    showError(error);
  }
});

async function loadMDM() {
  const rows = await api('GET', '/api/mdm/data');
  $('#mdmTable').innerHTML = rows.length ? `<table><thead><tr><th>Golden record</th><th>POS spend</th><th>Confidence</th><th>Stays</th><th>Nights</th><th>Loyalty tier</th></tr></thead><tbody>
    ${rows.map(row => `<tr><td>${escapeHtml(row.clean_name)} <span class="muted">#${row.pms_guest_id}</span></td>
      <td>${money(row.total_pos_spend)}</td><td>${number(row.match_confidence).toFixed(0)}%</td><td>${number(row.total_stays)}</td>
      <td>${number(row.total_nights)}</td><td><span class="status">${escapeHtml(row.loyalty_tier)}</span></td></tr>`).join('')}
    </tbody></table>` : '<p class="muted" style="padding:14px">No golden records yet. Run ETL to build the MDM view.</p>';
}

$('#runEtl').addEventListener('click', async () => {
  $('#runEtl').disabled = true;
  $('#runEtl').textContent = 'Processing…';
  try {
    const result = await api('POST', '/api/etl', {});
    const orphanRows = result.orphan_transactions || [];
    $('#etlResult').innerHTML = `<div class="etl-result">ETL complete: <strong>${result.processed}</strong> guest records processed and <strong>${result.orphans}</strong> orphan transactions flagged.
      ${orphanRows.length ? `<details><summary>Review orphan transactions</summary><ul>${orphanRows.map(row =>
        `<li>${escapeHtml(row.name || '(empty name)')} · ${escapeHtml(row.item)} · ${money(row.amount)}</li>`).join('')}</ul></details>` : ''}
    </div>`;
    await loadMDM();
    toast(`ETL completed · ${result.processed} guests · ${result.orphans} orphans`, result.orphans ? 'warn' : 'success');
  } catch (error) { showError(error); }
  finally { $('#runEtl').disabled = false; $('#runEtl').textContent = 'Run ETL'; }
});

async function runRace(mode) {
  const resultElement = $('#raceResult');
  setMessage(resultElement, `Running ${mode} race…`);
  try {
    const result = await api('POST', '/api/pos/concurrent-charge', {
      customer_name: $('#raceName').value.trim(),
      amounts: [Number($('#raceAmountA').value), Number($('#raceAmountB').value)],
      mode
    });
    resultElement.className = `message-box ${result.lost_update ? 'error' : 'success'}`;
    resultElement.innerHTML = `<strong>${escapeHtml(result.mode.toUpperCase())} · ${result.lost_update ? 'LOST UPDATE' : 'NO LOST UPDATE'}</strong><br>
      Before: ${money(result.before)} · After: ${money(result.after)}<br>
      Expected change: +${money(result.expected_delta)} · Actual change: +${money(result.actual_delta)}<br>
      ${escapeHtml(result.explanation)}`;
    toast(result.lost_update ? 'Lost update observed in unsafe mode.' : 'Both increments were applied.', result.lost_update ? 'error' : 'success');
  } catch (error) { setMessage(resultElement, error.message, 'error'); showError(error); }
}

$('#raceUnsafe').addEventListener('click', () => runRace('unsafe'));
$('#raceSafe').addEventListener('click', () => runRace('safe'));

$('#runCheckout').addEventListener('click', async () => {
  const guestId = $('#checkoutId').value;
  $('#checkoutResult').textContent = 'Generating receipt…';
  try {
    const result = await api('GET', `/api/checkout/${encodeURIComponent(guestId)}`);
    $('#checkoutResult').textContent = JSON.stringify(result, null, 2);
  } catch (error) { $('#checkoutResult').textContent = `Error: ${error.message}`; }
});

async function loadSyncLog() {
  const events = await api('GET', '/api/sync/log?limit=100');
  const container = $('#syncLogFull');
  container.innerHTML = '';
  events.forEach(event => renderSyncEvent(event, 'syncLogFull', 100));
  syncCount = events.length;
  $('#syncCount').textContent = `${syncCount} events`;
}

$('#clearSync').addEventListener('click', () => {
  $('#syncLogFull').innerHTML = '';
  syncCount = 0;
  $('#syncCount').textContent = '0 events';
  toast('Log display cleared. Persistent events are unchanged.', 'warn');
});

$('#resetButton').addEventListener('click', async () => {
  const confirmed = window.confirm('Reset dynamic POS charges, active folios, MDM records, and event history? Seed data is preserved.');
  if (!confirmed) return;
  try {
    await api('POST', '/api/reset', {});
    $('#etlResult').innerHTML = '';
    await Promise.all([loadDashboard(), loadBookings(), loadRooms(), loadPOS(), loadMDM(), loadSyncLog()]);
    toast('Lab reset complete. Seed data is preserved.');
  } catch (error) { showError(error); }
});

$('#bkHotel').addEventListener('change', () => loadBookingRooms().catch(showError));
['bkCheckIn', 'bkCheckOut', 'bkRoom'].forEach(id => $(`#${id}`).addEventListener('change', updateBookingEstimate));
$('#roomFilterHotel').addEventListener('change', () => loadRooms().catch(showError));
$('#roomFilterStatus').addEventListener('change', () => loadRooms().catch(showError));
$('#bookingSearch').addEventListener('input', renderBookings);

function showError(error) {
  console.error(error);
  toast(error.message || 'An unexpected error occurred.', 'error');
}

async function init() {
  try {
    await api('GET', '/api/health');
    await loadHotels();
    await loadSyncLog();
    await loadDashboard();
  } catch (error) {
    showError(new Error(`${error.message} Confirm MySQL is running, setup.sql has been executed, and restart the server.`));
  }
}

init();
