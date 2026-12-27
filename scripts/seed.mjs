// Loads the store's photos and a starter catalogue.
// Usage: node --env-file=.env.local scripts/seed.mjs <folder with products/ and lookbook/>
// Prices, sizes and stock here are PLACEHOLDERS: every product is flagged "needs review" for the owner.
import { createClient } from '@supabase/supabase-js';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('Give the folder that holds products/ and lookbook/');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

const { count } = await db.from('products').select('id', { count: 'exact', head: true });
if (count) throw new Error('The store already has products; nothing was changed.');

const types = { webp: 'image/webp', mp4: 'video/mp4' };
const files = [];
for (const folder of ['products', 'lookbook']) for (const f of await readdir(join(dir, folder))) files.push(`${folder}/${f}`);
const upload = async (path) => {
  const body = await readFile(join(dir, path));
  for (let attempt = 1; ; attempt++) {
    const { error } = await db.storage.from('media').upload(path, body, {
      contentType: types[path.split('.').pop()], upsert: true, cacheControl: '31536000',
    });
    if (!error) return;
    if (attempt === 4) throw new Error(`${path}: ${error.message}`);
    await new Promise((r) => setTimeout(r, attempt * 1000));
  }
};
const queue = [...files];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await upload(queue.shift()); }));

const categories = ok(await db.from('categories').insert([
  { name: 'Hoodies', slug: 'hoodies', sort_order: 1 },
  { name: 'T-Shirts', slug: 't-shirts', sort_order: 2 },
  { name: 'Jerseys', slug: 'jerseys', sort_order: 3 },
  { name: 'Glasses', slug: 'glasses', sort_order: 4 },
  { name: 'Jewelry', slug: 'jewelry', sort_order: 5 },
  { name: 'Jackets', slug: 'jackets', sort_order: 6 },
  { name: 'Trousers', slug: 'trousers', sort_order: 7 },
  { name: 'Shoes', slug: 'shoes', sort_order: 8, number_sizes: true },
  { name: 'Accessories', slug: 'accessories', sort_order: 9 },
]).select());
const cat = Object.fromEntries(categories.map((c) => [c.slug, c.id]));

const CLOTHES = ['S', 'M', 'L', 'XL'], SHOES = ['40', '41', '42', '43', '44'];
// [name, slug, category, price, sizes, colors, images, description, featured, live]
const P = [
  ['Thorn H Hoodie', 'thorn-h-hoodie', 'hoodies', 35000, CLOTHES, ['Cream'], ['thorn-h-back', 'thorn-h-detail', 'thorn-h-studio', 'thorn-h-duo'], 'Cream hoodie with the thorned H across the back, a small H on the chest and thorns running down both sleeves.', true, true],
  ['Fantasizin Hoodie', 'fantasizin-hoodie', 'hoodies', 35000, CLOTHES, ['Black'], ['fantasizin-hoodie-front', 'fantasizin-back'], 'Black pullover with Hard Core script on the chest and "Fantasizin\' Everyday Life" across the back.', true, true],
  ['Compass Hoodie', 'compass-hoodie', 'hoodies', 35000, CLOTHES, ['White'], ['compass-front', 'compass-back'], 'White hoodie with the Hardcore compass star on the back and printed sleeves.', true, true],
  ['Fantasizin Zip Hoodie', 'fantasizin-zip-hoodie', 'hoodies', 38000, CLOTHES, ['Black'], ['fantasizin-zip-front', 'fantasizin-back', 'fantasizin-thorn-studio'], 'The Fantasizin print on a full-zip black hoodie, with Hard Core script split across the front.', false, true],
  ['Peace Tee Black', 'peace-tee-black', 't-shirts', 15000, CLOTHES, ['Black'], ['peace-black-back', 'peace-black-front', 'peace-black-street'], 'Black tee with the winged Peace print on the back and the winged H on the chest.', true, true],
  ['Peace Tee White', 'peace-tee-white', 't-shirts', 15000, CLOTHES, ['White'], ['peace-white-back', 'peace-white-front'], 'White tee with the winged Peace print on the back and the winged H on the chest.', false, true],
  ['Lonestar Flag Day Tee', 'lonestar-flag-day-tee', 't-shirts', 15000, CLOTHES, ['Cream'], ['lonestar-front', 'lonestar-back'], 'Made for Liberian Flag Day. Lonestar flag on the front, August 24, 1847 on the back.', true, true],
  ['Chrome Glasses', 'chrome-glasses', 'glasses', 10000, [''], ['Clear', 'Black'], ['glasses-clear', 'glasses-black'], 'Lightweight frames with the Hardcore H on the hinge. Choose clear or black.', true, true],
  ['Barcelona Jersey', 'barcelona-jersey', 'jerseys', 20000, CLOTHES, [''], ['jersey-barcelona'], 'Blue and red striped football jersey.', false, true],
  ['Argentina Jersey', 'argentina-jersey', 'jerseys', 20000, CLOTHES, [''], ['jersey-argentina'], 'Black football jersey with blue swirl pattern.', true, true],
  ['Belgium Jersey', 'belgium-jersey', 'jerseys', 20000, CLOTHES, [''], ['jersey-belgium'], 'Red football jersey with yellow trim.', false, true],
  ['Al Nassr Jersey', 'al-nassr-jersey', 'jerseys', 20000, CLOTHES, [''], ['jersey-al-nassr'], 'Yellow football jersey with black trim.', false, true],
  // The old site's samples: stock photos and made-up details, so they stay hidden until the owner decides.
  ['Gold Cuban Chain', 'gold-cuban-chain', 'jewelry', 45000, [''], [''], ['sample-cuban-chain'], '', false, false],
  ['Studded Leather Belt', 'studded-leather-belt', 'accessories', 20000, [''], [''], ['sample-belt'], '', false, false],
  ['High-Top Trainers', 'high-top-trainers', 'shoes', 60000, SHOES, [''], ['sample-trainers'], '', false, false],
  ['Combat Lace-Up Boots', 'combat-lace-up-boots', 'shoes', 90000, SHOES, [''], ['sample-boots'], '', false, false],
  ['Tactical Cargo Pants', 'tactical-cargo-pants', 'trousers', 40000, CLOTHES, [''], ['sample-cargo'], '', false, false],
  ['Washed Denim Jacket', 'washed-denim-jacket', 'jackets', 60000, CLOTHES, [''], ['sample-denim'], '', false, false],
  ['Moto Leather Jacket', 'moto-leather-jacket', 'jackets', 120000, CLOTHES, [''], ['sample-leather'], '', false, false],
  ['Gold Chain Hoodie', 'gold-chain-hoodie', 'hoodies', 40000, CLOTHES, [''], ['sample-chain-hoodie'], '', false, false],
  ['Black Skull Tee', 'black-skull-tee', 't-shirts', 15000, CLOTHES, [''], ['sample-skull-tee'], '', false, false],
];
const start = Date.now();
const products = ok(await db.from('products').insert(P.map(([name, slug, c, price, , , , description, is_featured, is_active], i) => ({
  name, slug, category_id: cat[c], price, description, is_featured, is_active, needs_review: true,
  created_at: new Date(start - i * 60_000).toISOString(),
}))).select('id,slug'));
const id = Object.fromEntries(products.map((p) => [p.slug, p.id]));
ok(await db.from('product_variants').insert(P.flatMap(([, slug, , , sizes, colors]) =>
  colors.flatMap((color, c) => sizes.map((size, s) => ({ product_id: id[slug], size, color, stock: 10, sort_order: c * 10 + s }))))));
ok(await db.from('product_images').insert(P.flatMap(([, slug, , , , , images]) =>
  images.map((n, sort_order) => ({ product_id: id[slug], path: `products/${n}.webp`, sort_order })))));

ok(await db.from('lookbook').insert([
  { title: 'Peace tee, in the street', kind: 'video', path: 'lookbook/street.mp4', poster_path: 'lookbook/street-poster.webp', sort_order: 1 },
  { title: 'Match day', kind: 'image', path: 'lookbook/look-11.webp', poster_path: null, sort_order: 2 },
  { title: 'Compass hoodie, studio', kind: 'video', path: 'lookbook/studio.mp4', poster_path: 'lookbook/studio-poster.webp', sort_order: 3 },
  { title: 'National team tee', kind: 'image', path: 'lookbook/look-10.webp', poster_path: null, sort_order: 4 },
  { title: 'Jersey night', kind: 'video', path: 'lookbook/jersey-night.mp4', poster_path: 'lookbook/jersey-night-poster.webp', sort_order: 5 },
  { title: 'Evening', kind: 'video', path: 'lookbook/evening.mp4', poster_path: 'lookbook/evening-poster.webp', sort_order: 6 },
]));
console.log(`Loaded ${files.length} files and ${products.length} products.`);
