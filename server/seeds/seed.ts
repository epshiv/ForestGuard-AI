import bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { pool } from '../src/db/pool';

const ANALYST_EMAIL = 'analyst@forestguard.ai';

// Approximate boundary around Bandipur National Park (Karnataka, Western Ghats /
// Nilgiri Biosphere Reserve) — simplified for demo purposes, not surveyed data.
const BANDIPUR_POLYGON_WKT =
  'POLYGON((76.65 11.85, 76.90 11.85, 76.95 11.65, 76.75 11.60, 76.65 11.75, 76.65 11.85))';

async function seed(): Promise<void> {
  const existingUser = await pool.query('SELECT id FROM users WHERE email = $1', [ANALYST_EMAIL]);

  if (existingUser.rowCount === 0) {
    const analystPassword = process.env.SEED_ANALYST_PASSWORD ?? randomBytes(9).toString('base64url');
    const passwordHash = await bcrypt.hash(analystPassword, 10);

    await pool.query(
      `INSERT INTO users (email, password_hash, full_name, user_type)
       VALUES ($1, $2, $3, 'analyst')`,
      [ANALYST_EMAIL, passwordHash, 'Demo Analyst']
    );

    console.log('Seeded analyst user:');
    console.log(`  email:    ${ANALYST_EMAIL}`);
    console.log(`  password: ${analystPassword}`);
  } else {
    console.log(`Analyst user ${ANALYST_EMAIL} already exists, skipping.`);
  }

  const existingZone = await pool.query('SELECT id FROM zones WHERE name = $1', [
    'Bandipur National Park',
  ]);

  if (existingZone.rowCount === 0) {
    await pool.query(
      `INSERT INTO zones (name, description, boundary)
       VALUES ($1, $2, ST_GeogFromText($3))`,
      [
        'Bandipur National Park',
        'Tiger reserve in the Nilgiri Biosphere Reserve, Western Ghats, Karnataka, India. Approximate demo boundary, not surveyed.',
        `SRID=4326;${BANDIPUR_POLYGON_WKT}`,
      ]
    );
    console.log('Seeded zone: Bandipur National Park');
  } else {
    console.log('Zone "Bandipur National Park" already exists, skipping.');
  }
}

seed()
  .then(() => pool.end())
  .catch((err) => {
    console.error('Seed failed:', err);
    return pool.end().finally(() => process.exit(1));
  });
