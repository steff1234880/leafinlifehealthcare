import fs from 'fs/promises';
import mongoose from 'mongoose';
import { BlogPost } from '../models/BlogPost.js';

const SEED_FILE = new URL('../data/blog_seed.json', import.meta.url);

/**
 * Puts the website's original three articles into MongoDB, once. The marker in "blog_seed" keeps
 * later restarts from bringing back articles that an admin edited or deleted.
 */
export async function seedBlogPosts() {
  try {
    const markers = mongoose.connection.collection('blog_seed');
    if (await markers.findOne({ _id: 'original-articles' })) return;
    const posts = JSON.parse(await fs.readFile(SEED_FILE, 'utf8'));
    for (const post of posts) {
      await BlogPost.updateOne({ slug: post.slug }, { $setOnInsert: post }, { upsert: true, runValidators: true });
    }
    await markers.updateOne({ _id: 'original-articles' }, { $set: { addedAt: new Date() } }, { upsert: true });
    console.log(`📰 ${posts.length} original blog articles are ready in MongoDB`);
  } catch (error) {
    console.error(`[Blog] Original articles were not added: ${error.message}`);
  }
}
