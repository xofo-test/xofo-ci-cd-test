import 'reflect-metadata';
import dotenv from 'dotenv';
import { resolve } from 'path';
dotenv.config({ path: resolve(__dirname, '../../.env') });
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { WorkspaceUser, Employee, AuditLog } from './entities';

async function seed() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured.');
  if (!email || !password || password.length < 10 || password === 'change-me-before-seeding') throw new Error('Set ADMIN_EMAIL and a unique ADMIN_PASSWORD of at least 10 characters before seeding.');
  const source = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL, entities: [WorkspaceUser, Employee, AuditLog], synchronize: true });
  await source.initialize();
  try {
    const users = source.getRepository(WorkspaceUser);
    const existing = await users.findOneBy({ email });
    if (existing) throw new Error(`An account already exists for ${email}.`);
    await users.save(users.create({ email, passwordHash: await bcrypt.hash(password, 12), role: 'Admin', active: true }));
    console.info(`Seeded Admin account for ${email}.`);
  } finally { await source.destroy(); }
}
seed().catch((error) => { console.error(error.message); process.exitCode = 1; });
