const mysql = require('mysql2');
require('dotenv').config();

function createPool(database) {
  return mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    decimalNumbers: true
  }).promise();
}

module.exports = {
  pmsDb: createPool('pms_db'),
  posDb: createPool('pos_db'),
  mdmDb: createPool('mdm_db')
};
