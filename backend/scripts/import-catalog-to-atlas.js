/**
 * One-time import: copies the existing catalog (categories + products) from
 * backend/src/data/catalog_store.json into MongoDB (e.g. Atlas).
 *
 * Safe by design:
 *  - Dry run by default: shows what it WOULD add and changes nothing.
 *  - With --apply it only INSERTS items that are missing (matched by slug / SKU).
 *    It never updates, overwrites or deletes anything already in the database.
 *  - Product data is copied as-is (names, prices, variants, stock, images).
 *
 * Usage (from the project root):
 *   node backend/scripts/import-catalog-to-atlas.js          # dry run
 *   node backend/scripts/import-catalog-to-atlas.js --apply  # insert missing items
 *
 * The connection string is read from MONGODB_URI if set, otherwise you are
 * prompted for it (input hidden, not saved anywhere).
 */
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { Product } from '../src/models/Product.js';
import { Category } from '../src/models/Category.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_FILE = path.resolve(__dirname, '../src/data/catalog_store.json');
const APPLY = process.argv.includes('--apply');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    const originalWrite = rl._writeToOutput.bind(rl);
    rl._writeToOutput = (s) => (muted ? originalWrite('*'.repeat(s.length > 0 ? 1 : 0)) : originalWrite(s));
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer.trim());
    });
    muted = true;
  });
}

// Copy a stored record into a new document body: drop the JSON-store id (not a Mongo ObjectId).
function toDoc(record) {
  const { _id, id, ...rest } = record;
  return rest;
}

async function main() {
  const catalog = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8'));
  const categories = catalog.categories || [];
  const products = catalog.products || [];
  console.log(`Catalog file: ${categories.length} categories, ${products.length} products`);

  // Only the approved catalog of exactly 7 products may be imported.
  const EXPECTED_PRODUCTS = 7;
  if (products.length !== EXPECTED_PRODUCTS) {
    console.error(`Aborting: expected exactly ${EXPECTED_PRODUCTS} approved products, found ${products.length}. Nothing was written.`);
    process.exit(1);
  }

  // Validate every record against the app's own schemas before touching the database.
  const invalid = [];
  for (const c of categories) {
    try {
      await new Category(toDoc(c)).validate();
    } catch (err) {
      invalid.push(`category ${c.slug}: ${err.message}`);
    }
  }
  for (const p of products) {
    try {
      await new Product(toDoc(p)).validate();
    } catch (err) {
      invalid.push(`product ${p.slug}: ${err.message}`);
    }
  }
  if (invalid.length) {
    console.error('Validation failed, nothing was written:\n  ' + invalid.join('\n  '));
    process.exit(1);
  }
  console.log('All records pass the app schema validation.');

  const uri = process.env.MONGODB_URI || (await askHidden('Paste your MongoDB Atlas connection string: '));
  if (!/^mongodb(\+srv)?:\/\//.test(uri)) {
    console.error('That does not look like a MongoDB connection string (must start with mongodb:// or mongodb+srv://).');
    process.exit(1);
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const { host, name } = mongoose.connection;
  console.log(`Connected to database "${name}" on ${host}`);
  if (name === 'test') {
    console.log('Note: no database name in the connection string, so MongoDB uses "test".');
    console.log('      The website will use the same database as long as it gets the same string.');
  }

  const existingProducts = await Product.find({}, { slug: 1, sku: 1, name: 1 }).lean();
  const existingCategories = await Category.find({}, { slug: 1, name: 1 }).lean();
  console.log(`Already in database: ${existingCategories.length} categories, ${existingProducts.length} products`);

  const catSlugs = new Set(existingCategories.map((c) => c.slug));
  const catNames = new Set(existingCategories.map((c) => c.name));
  const prodSlugs = new Set(existingProducts.map((p) => p.slug));
  const prodSkus = new Set(existingProducts.map((p) => String(p.sku).toUpperCase()));

  const catsToAdd = categories.filter((c) => !catSlugs.has(c.slug) && !catNames.has(c.name));
  const prodsToAdd = products.filter(
    (p) => !prodSlugs.has(p.slug) && !prodSkus.has(String(p.sku).toUpperCase())
  );

  console.log(`\nCategories to add (${catsToAdd.length}):`);
  catsToAdd.forEach((c) => console.log(`  + ${c.name} (${c.slug})`));
  console.log(`Products to add (${prodsToAdd.length}):`);
  prodsToAdd.forEach((p) => console.log(`  + ${p.name} (${p.slug}) Rs. ${p.price}`));
  const skipped = products.length - prodsToAdd.length;
  if (skipped) console.log(`Skipped ${skipped} product(s) already in the database (left untouched).`);

  if (!APPLY) {
    console.log('\nDRY RUN: nothing was written. Re-run with --apply to add the items above.');
  } else if (catsToAdd.length === 0 && prodsToAdd.length === 0) {
    console.log('\nNothing to add: the database already has every catalog item.');
  } else {
    for (const c of catsToAdd) await Category.create(toDoc(c));
    for (const p of prodsToAdd) await Product.create(toDoc(p));
    const total = await Product.countDocuments({ status: 'active' });
    console.log(`\nDone: added ${catsToAdd.length} categories and ${prodsToAdd.length} products.`);
    console.log(`Active products now in database: ${total}`);
  }

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(`Import failed: ${err.message}`);
  if (/ENOTFOUND|querySrv|timed out|Server selection/i.test(err.message)) {
    console.error('Check the connection string, and that Atlas Network Access allows your current IP address.');
  }
  if (/auth/i.test(err.message)) {
    console.error('Check the database username and password in the connection string.');
  }
  try {
    await mongoose.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
