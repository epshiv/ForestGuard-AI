import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { pool } from '../db/pool';
import { env } from '../config/env';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  user_type: 'analyst' | 'ranger' | 'admin';
}

export class InvalidCredentialsError extends Error {}

export async function login(email: string, password: string) {
  const result = await pool.query<UserRow>(
    'SELECT id, email, password_hash, full_name, user_type FROM users WHERE email = $1',
    [email]
  );
  const user = result.rows[0];
  if (!user) {
    throw new InvalidCredentialsError('Invalid email or password');
  }

  const passwordMatches = await bcrypt.compare(password, user.password_hash);
  if (!passwordMatches) {
    throw new InvalidCredentialsError('Invalid email or password');
  }

  const token = jwt.sign({ sub: user.id, user_type: user.user_type }, env.jwtSecret, {
    expiresIn: '7d',
  });

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      userType: user.user_type,
    },
  };
}

export async function registerDevice(userId: string, deviceToken: string): Promise<void> {
  await pool.query('UPDATE users SET device_push_token = $1 WHERE id = $2', [deviceToken, userId]);
}
