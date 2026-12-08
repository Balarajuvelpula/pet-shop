const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

// PGHOST, PGUSER, PGPASSWORD, PGDATABASE come from environment variables
const pool = new Pool({ host: process.env.PGHOST || 'pet-db', port: 5432 });

const CATEGORIES = ['Dog', 'Cat', 'Bird', 'Fish', 'Rabbit', 'Small Animal', 'Reptile', 'Other'];
const GENDERS = ['Male', 'Female', 'Unknown'];
const isText = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

app.get('/api/health', async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
});

app.get('/api/categories', (req, res) => res.json(CATEGORIES));

// List pets (optionally by category). Buyer details are never sent to the browser.
app.get('/api/pets', async (req, res) => {
  const params = [];
  let sql = `SELECT id, name, category, breed, age_months, gender, price, description, status
             FROM pets`;
  if (CATEGORIES.includes(req.query.category)) {
    params.push(req.query.category);
    sql += ' WHERE category = $1';
  }
  sql += " ORDER BY status = 'Sold', created_at DESC";
  const { rows } = await pool.query(sql, params);
  res.json(rows);
});

// Add a pet for sale
app.post('/api/pets', async (req, res) => {
  const { name, category, breed, description } = req.body;
  const gender = req.body.gender || 'Unknown';
  const age = Number(req.body.age_months);
  const price = String(req.body.price ?? '');
  if (!isText(name, 50) || !isText(breed, 50) || !CATEGORIES.includes(category) ||
      !GENDERS.includes(gender) || !Number.isInteger(age) || age < 0 || age > 600 ||
      !/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0 ||
      (description && !isText(description, 300))) {
    return res.status(400).json({ error: 'Please check the pet details' });
  }
  const { rows } = await pool.query(
    `INSERT INTO pets (name, category, breed, age_months, gender, price, description)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [name.trim(), category, breed.trim(), age, gender, price, description ? description.trim() : null]);
  res.status(201).json({ message: 'Pet added for sale', id: rows[0].id });
});

// Buy a pet
app.post('/api/pets/:id/buy', async (req, res) => {
  const id = Number(req.params.id);
  const { buyer_name, buyer_phone } = req.body;
  if (!Number.isInteger(id) || !isText(buyer_name, 100) ||
      typeof buyer_phone !== 'string' || !/^[0-9+ -]{7,15}$/.test(buyer_phone)) {
    return res.status(400).json({ error: 'Please enter a valid name and phone number' });
  }
  // Only succeeds while the pet is still Available, so a pet can never be sold twice
  const result = await pool.query(
    `UPDATE pets SET status = 'Sold', buyer_name = $1, buyer_phone = $2, sold_at = NOW()
     WHERE id = $3 AND status = 'Available' RETURNING name`,
    [buyer_name.trim(), buyer_phone.trim(), id]);
  if (result.rowCount === 0) {
    return res.status(409).json({ error: 'Sorry, this pet is already sold or not found' });
  }
  res.json({ message: 'You bought ' + result.rows[0].name + '! The shop will call you soon.' });
});

app.use((err, req, res, next) => res.status(500).json({ error: err.message }));

app.listen(8080, '0.0.0.0', () => console.log('Pet shop backend listening on 8080'));
