require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const cloudinary = require('cloudinary').v2;

const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
});

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

async function uploadImage(imageSource) {
  if (!imageSource) return null;
  try {
    const result = await cloudinary.uploader.upload(imageSource, {
      folder: 'threadsync/products',
      resource_type: 'image',
    });
    return result.secure_url;
  } catch (err) {
    console.warn('Cloudinary upload failed:', err.message);
    if (imageSource.startsWith('http')) return imageSource;
    throw err;
  }
}

app.get('/', (req, res) => res.send('ThreadSync Cloud API is running. Try /api/products'));

app.get('/api/products', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT p.id,p.name,p.category_id,p.price,p.description,p.image_url,
             c.name AS category,COALESCE(i.quantity,0) AS quantity
      FROM products p LEFT JOIN categories c ON p.category_id=c.id
      LEFT JOIN inventory i ON p.id=i.product_id ORDER BY p.id`);
    res.json(result.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/categories', async (req, res) => {
  try {
    const result = await pool.query('SELECT id,name FROM categories ORDER BY id');
    res.json(result.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/categories', async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'name is required' });
  try {
    const result = await pool.query(
      'INSERT INTO categories (name) VALUES ($1) RETURNING id,name',
      [name]
    );
    res.json({ success: true, category: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Category already exists' });
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/products', async (req, res) => {
  const { name, category_id, price, description, imageSource } = req.body;
  if (!name || price === undefined) return res.status(400).json({ error: 'name and price are required' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let image_url = 'https://placehold.co/400x400/eeeeee/999999?text=No+Image';
    if (imageSource) image_url = await uploadImage(imageSource) || image_url;
    const productRes = await client.query(
      `INSERT INTO products (name,category_id,price,description,image_url)
       VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [name, category_id || null, price, description || null, image_url]
    );
    await client.query('INSERT INTO inventory (product_id,quantity) VALUES ($1,0)', [productRes.rows[0].id]);
    await client.query('COMMIT');
    res.json({ success: true, id: productRes.rows[0].id, image_url });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally { client.release(); }
});

app.put('/api/products/:id', async (req, res) => {
  const { name, category_id, price, description, imageSource } = req.body;
  try {
    const image_url = await uploadImage(imageSource);
    if (image_url) {
      await pool.query(
        `UPDATE products SET name=$1,category_id=$2,price=$3,description=$4,image_url=$5 WHERE id=$6`,
        [name, category_id || null, price, description || null, image_url, req.params.id]
      );
    } else {
      await pool.query(
        `UPDATE products SET name=$1,category_id=$2,price=$3,description=$4 WHERE id=$5`,
        [name, category_id || null, price, description || null, req.params.id]
      );
    }
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.patch('/api/products/:id/stock', async (req, res) => {
  const { adjustment } = req.body;
  if (typeof adjustment !== 'number') return res.status(400).json({ error: 'adjustment must be a number' });
  try {
    const current = await pool.query('SELECT quantity FROM inventory WHERE product_id=$1', [req.params.id]);
    if (current.rowCount === 0) return res.status(404).json({ error: 'Product not found in inventory' });
    const quantity = current.rows[0].quantity + adjustment;
    if (quantity < 0) return res.status(400).json({ error: 'Insufficient stock for this adjustment' });
    await pool.query('UPDATE inventory SET quantity=$1 WHERE product_id=$2', [quantity, req.params.id]);
    res.json({ success: true, quantity });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/products/:id', async (req, res) => {
  try {
    const used = await pool.query('SELECT COUNT(*) FROM order_items WHERE product_id=$1', [req.params.id]);
    if (parseInt(used.rows[0].count) > 0) {
      return res.status(400).json({ error: 'Cannot delete: this product appears in existing orders.' });
    }
    const result = await pool.query('DELETE FROM products WHERE id=$1 RETURNING id', [req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Product not found' });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/upload-image', async (req, res) => {
  try { res.json({ success: true, url: await uploadImage(req.body.imageSource) }); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/store-checkout', async (req, res) => {
  const { cart, totalAmount } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const order = await client.query(
      'INSERT INTO orders (total_amount,order_type) VALUES ($1,$2) RETURNING id',
      [totalAmount, 'online']
    );
    for (const item of cart) {
      await client.query(
        'INSERT INTO order_items (order_id,product_id,quantity,price_at_time) VALUES ($1,$2,$3,$4)',
        [order.rows[0].id, item.id, item.cartQuantity, item.price]
      );
      await client.query(
        'UPDATE inventory SET quantity=quantity-$1 WHERE product_id=$2',
        [item.cartQuantity, item.id]
      );
    }
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (err) { await client.query('ROLLBACK'); res.status(500).json({ error: err.message }); }
  finally { client.release(); }
});

app.post('/api/sync-sales', async (req, res) => {
  const { local_order_id, total_amount, items } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const order = await client.query(
      `INSERT INTO orders (total_amount,order_type,sync_id) VALUES ($1,$2,$3)
       ON CONFLICT (sync_id) DO NOTHING RETURNING id`,
      [total_amount, 'pos', local_order_id]
    );
    if (order.rowCount === 0) {
      await client.query('COMMIT');
      return res.json({ success: true, message: 'Already synced' });
    }
    for (const item of items) {
      await client.query(
        'INSERT INTO order_items (order_id,product_id,quantity,price_at_time) VALUES ($1,$2,$3,$4)',
        [order.rows[0].id, item.product_id, item.quantity, item.price_at_time]
      );
      await client.query('UPDATE inventory SET quantity=quantity-$1 WHERE product_id=$2', [item.quantity, item.product_id]);
    }
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (err) { await client.query('ROLLBACK'); res.status(500).json({ error: err.message }); }
  finally { client.release(); }
});

app.get('/api/sync-inventory', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT p.id,p.name,p.category_id,p.price,p.description,p.image_url,
             COALESCE(i.quantity,0) AS quantity
      FROM products p LEFT JOIN inventory i ON p.id=i.product_id ORDER BY p.id`);
    res.json(result.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`ThreadSync Cloud API running on port ${PORT}`));
