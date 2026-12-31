const express = require('express');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());
// Serve the HTML frontend from the 'public' folder
app.use(express.static(__dirname));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

const PORT = 3000;
const PYTHON_URL = 'http://localhost:5001';
const CSV_FILE = path.join(__dirname, 'history.csv');

// Initialize history.csv with headers if it doesn't exist
if (!fs.existsSync(CSV_FILE)) {
    fs.writeFileSync(CSV_FILE, 'Timestamp,Num1,Num2,Operation,Result,Status\n', 'utf8');
}

// Helper function to append calculation logs to CSV
function logToCSV(num1, num2, operation, result, status) {
    const timestamp = new Date().toISOString();
    const safeNum2 = operation === 'square_root' ? 'N/A' : num2;
    const row = `"${timestamp}",${num1},${safeNum2},"${operation}","${result}","${status}"\n`;
    fs.appendFile(CSV_FILE, row, (err) => {
        if (err) console.error('Failed to write to CSV:', err.message);
    });
}

// Route 1: Simple test endpoint
app.get('/hello', (req, res) => {
    res.json({ message: 'Hello from Node.js Gateway!' });
});

// Route 2: Main integration endpoint
app.post('/api/calculate', async (req, res) => {
    console.log('Node.js received:', req.body);
    try {
        // Forward to Python
        const pythonResponse = await axios.post(`${PYTHON_URL}/calculate`, req.body);
        const pyData = pythonResponse.data;

        // Extension 2: Log calculation to CSV
        const { num1 = 0, num2 = 0, operation = 'add' } = req.body;
        logToCSV(num1, num2, operation, pyData.result, pyData.status);

        // Enrich and return response
        res.json({
            gateway_message: 'Node.js successfully aggregated the data!',
            python_result: pyData
        });
    } catch (error) {
        console.error('Error:', error.message);
        res.status(500).json({
            error: 'Failed to reach Python service. Is it running on port 5001?'
        });
    }
});

// Route 3: System status check
app.get('/api/status', async (req, res) => {
    try {
        const ping = await axios.get(`${PYTHON_URL}/ping`);
        res.json({
            gateway: 'Node.js is running',
            python: ping.data
        });
    } catch (error) {
        res.status(500).json({
            gateway: 'Node.js is running',
            python: 'Python is NOT reachable'
        });
    }
});

// Route 4: Read CSV logs for the UI
app.get('/api/history', (req, res) => {
    if (!fs.existsSync(CSV_FILE)) return res.json([]);
    const content = fs.readFileSync(CSV_FILE, 'utf8').trim();
    const lines = content.split('\n').slice(1); // skip header
    const history = lines.map(line => {
        const parts = line.replace(/"/g, '').split(',');
        return {
            timestamp: parts[0],
            num1: parts[1],
            num2: parts[2],
            operation: parts[3],
            result: parts[4],
            status: parts[5]
        };
    }).reverse();
    res.json(history);
});

app.listen(PORT, () => {
    console.log(`Node.js Gateway: http://localhost:${PORT}`);
    console.log(`Python URL: ${PYTHON_URL}`);
});