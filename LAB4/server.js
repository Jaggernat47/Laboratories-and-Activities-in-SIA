require('dotenv').config();

const express = require('express');
const path = require('path');
const http = require('http');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mysql = require('mysql2/promise');
const redis = require('redis');
const cors = require('cors');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'role_login_db',
    waitForConnections: true,
    connectionLimit: 10
});

const redisPublisher = redis.createClient({ url: process.env.REDIS_URL });
const redisLoginSubscriber = redis.createClient({ url: process.env.REDIS_URL });
const redisAnnouncementSubscriber = redis.createClient({ url: process.env.REDIS_URL });

async function connectRedis() {
    try {
        await Promise.all([
            redisPublisher.connect(),
            redisLoginSubscriber.connect(),
            redisAnnouncementSubscriber.connect()
        ]);
        await redisLoginSubscriber.subscribe('user_login_events', (message) => {
            io.emit('user_logged_in', JSON.parse(message));
        });
        await redisAnnouncementSubscriber.subscribe('admin_broadcast', (message) => {
            io.emit('new_announcement', JSON.parse(message));
        });
        console.log('Connected to Redis Message Broker');
    } catch (err) {
        console.error('Redis connection error:', err.message);
        console.error('Start Memurai or Redis on 127.0.0.1:6379, then restart this server.');
    }
}
connectRedis();

async function testDatabase() {
    try {
        const connection = await pool.getConnection();
        await connection.ping();
        connection.release();
        console.log('MySQL pool created and database connection verified');
    } catch (err) {
        console.error('MySQL connection error:', err.message);
    }
}
testDatabase();

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Access Denied: No Token Provided' });
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ error: 'Invalid Token' });
        req.user = user;
        next();
    });
};

const isAdmin = (req, res, next) => {
    if (req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin privileges required' });
    }
    next();
};

const isStaff = (req, res, next) => {
    if (req.user.role !== 'staff') {
        return res.status(403).json({ error: 'Staff privileges required' });
    }
    next();
};

app.post('/api/register', async (req, res) => {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
        return res.status(400).json({ error: 'All fields are required' });
    }
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        await pool.execute(
            'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
            [name.trim(), email.trim().toLowerCase(), hashedPassword, 'user']
        );
        res.status(201).json({ message: 'Registration successful' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already exists' });
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
    try {
        const [rows] = await pool.execute(
            'SELECT * FROM users WHERE email = ?',
            [email.trim().toLowerCase()]
        );
        const user = rows[0];
        if (!user || !(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }
        const token = jwt.sign(
            { id: user.id, role: user.role, name: user.name },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );
        await pool.execute('INSERT INTO login_logs (user_id) VALUES (?)', [user.id]);
        if (redisPublisher.isReady) {
            await redisPublisher.publish('user_login_events', JSON.stringify({
                name: user.name,
                role: user.role,
                time: new Date().toLocaleTimeString()
            }));
        } else {
            io.emit('user_logged_in', {
                name: user.name,
                role: user.role,
                time: new Date().toLocaleTimeString()
            });
        }
        res.json({
            token,
            user: { id: user.id, name: user.name, email: user.email, role: user.role },
            redirectTo: `/${user.role}.html`
        });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

app.put('/api/profile', authenticateToken, async (req, res) => {
    const { name, email, currentPassword, newPassword } = req.body;
    if (!name || !email) return res.status(400).json({ error: 'Name and email are required' });
    try {
        const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [req.user.id]);
        const user = rows[0];
        if (!user) return res.status(404).json({ error: 'User not found' });
        let query = 'UPDATE users SET name = ?, email = ? WHERE id = ?';
        let params = [name.trim(), email.trim().toLowerCase(), req.user.id];
        if (newPassword) {
            if (!currentPassword) return res.status(400).json({ error: 'Current password required' });
            if (!(await bcrypt.compare(currentPassword, user.password))) {
                return res.status(401).json({ error: 'Current password is incorrect' });
            }
            const hashedNew = await bcrypt.hash(newPassword, 10);
            query = 'UPDATE users SET name = ?, email = ?, password = ? WHERE id = ?';
            params = [name.trim(), email.trim().toLowerCase(), hashedNew, req.user.id];
        }
        await pool.execute(query, params);
        res.json({ message: 'Profile updated', name: name.trim(), email: email.trim().toLowerCase() });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already in use' });
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.get('/api/users', authenticateToken, isAdmin, async (req, res) => {
    const [rows] = await pool.execute(
        'SELECT id, name, email, role, created_at FROM users ORDER BY id'
    );
    res.json(rows);
});

app.put('/api/users/:id', authenticateToken, isAdmin, async (req, res) => {
    const { name, email, role } = req.body;
    if (!name || !email || !['admin', 'staff', 'user'].includes(role)) {
        return res.status(400).json({ error: 'Valid name, email, and role are required' });
    }
    try {
        await pool.execute(
            'UPDATE users SET name = ?, email = ?, role = ? WHERE id = ?',
            [name.trim(), email.trim().toLowerCase(), role, req.params.id]
        );
        res.json({ message: 'User updated' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email might already exist' });
        res.status(500).json({ error: 'Update failed' });
    }
});

app.delete('/api/users/:id', authenticateToken, isAdmin, async (req, res) => {
    if (parseInt(req.params.id, 10) === req.user.id) {
        return res.status(403).json({ error: 'You cannot delete your own admin account' });
    }
    await pool.execute('DELETE FROM users WHERE id = ?', [req.params.id]);
    res.status(204).send();
});

app.post('/api/broadcast', authenticateToken, isAdmin, async (req, res) => {
    const { message } = req.body;
    if (!message || !message.trim()) return res.status(400).json({ error: 'Announcement message is required' });
    const [result] = await pool.execute(
        'INSERT INTO announcements (message) VALUES (?)',
        [message.trim()]
    );
    const [rows] = await pool.execute(
        'SELECT * FROM announcements WHERE id = ?',
        [result.insertId]
    );
    if (redisPublisher.isReady) {
        await redisPublisher.publish('admin_broadcast', JSON.stringify(rows[0]));
    } else {
        io.emit('new_announcement', rows[0]);
    }
    res.status(201).json(rows[0]);
});

app.get('/api/announcements', authenticateToken, isAdmin, async (req, res) => {
    const [rows] = await pool.execute(
        'SELECT * FROM announcements ORDER BY created_at DESC, id DESC'
    );
    res.json(rows);
});

app.delete('/api/announcements/:id', authenticateToken, isAdmin, async (req, res) => {
    await pool.execute('DELETE FROM announcements WHERE id = ?', [req.params.id]);
    io.emit('announcement_deleted', { id: parseInt(req.params.id, 10) });
    res.status(204).send();
});

app.get('/api/staff/data', authenticateToken, isStaff, (req, res) => {
    res.json({ message: `Welcome, ${req.user.name}. Staff access granted.` });
});

io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);
});

app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
