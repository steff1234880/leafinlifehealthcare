import fs from 'fs/promises';
import mongoose from 'mongoose';
import { BlogPost } from '../models/BlogPost.js';
import { BlogImage } from '../models/BlogImage.js';
import { cleanBlogContent, detectImageType, toBlogSlug } from '../utils/blogContent.js';

const IMAGE_URL_PREFIX = '/api/blogs/images/';
const NEWEST_FIRST = { publishedAt: -1, _id: -1 };

const isDbConnected = () => mongoose.connection.readyState === 1;

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** Blog posts exist only in MongoDB */
export function requireBlogDatabase(req, res, next) {
  if (isDbConnected()) return next();
  return res.status(503).json({ success: false, message: 'The blog is temporarily unavailable. Please try again shortly.' });
}

/* ---------------------------------- Public ---------------------------------- */

/**
 * @desc    Published posts, newest first, without their full text
 * @route   GET /api/blogs?limit=3
 * @access  Public
 */
export async function getPublishedPosts(req, res, next) {
  try {
    const limit = Math.max(0, Number.parseInt(req.query.limit, 10) || 0);
    const posts = await BlogPost.find({ status: 'published' }).select('-content').sort(NEWEST_FIRST).limit(limit).lean();
    res.set('Cache-Control', 'no-cache');
    return res.status(200).json({ success: true, posts });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    One published post with two other recent ones
 * @route   GET /api/blogs/:slug
 * @access  Public
 */
export async function getPublishedPost(req, res, next) {
  try {
    const post = await BlogPost.findOne({ slug: req.params.slug, status: 'published' }).lean();
    if (!post) return res.status(404).json({ success: false, message: 'Article not found' });
    const related = await BlogPost.find({ status: 'published', _id: { $ne: post._id } })
      .select('-content')
      .sort(NEWEST_FIRST)
      .limit(2)
      .lean();
    res.set('Cache-Control', 'no-cache');
    return res.status(200).json({ success: true, post, related });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Featured image. A changed image gets a new address, so it can be cached for good.
 * @route   GET /api/blogs/images/:id
 * @access  Public
 */
export async function getBlogImage(req, res, next) {
  try {
    const image = mongoose.isValidObjectId(req.params.id) ? await BlogImage.findById(req.params.id) : null;
    if (!image) return res.status(404).json({ success: false, message: 'Image not found' });
    res.set({
      'Content-Type': image.contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(image.data);
  } catch (error) {
    next(error);
  }
}

const escapeHtml = (value) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Serves the website for /blogs/news/:slug with the article's own title, description and image
 * in the page head, for search engines and link previews (WhatsApp, Facebook) that run no scripts.
 */
export function serveBlogPage(indexFile) {
  return async (req, res) => {
    try {
      if (!isDbConnected()) return res.sendFile(indexFile);
      const post = await BlogPost.findOne({ slug: req.params.slug, status: 'published' }).select('-content').lean();
      if (!post) return res.status(404).sendFile(indexFile);

      const title = escapeHtml(post.seoTitle || post.title);
      const description = escapeHtml(post.seoDescription || post.excerpt);
      const protocol = req.get('x-forwarded-proto')?.split(',')[0].trim() || req.protocol;
      const image = escapeHtml(new URL(post.image, `${protocol}://${req.get('host')}`).href);

      let html = await fs.readFile(indexFile, 'utf8');
      html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`);
      const values = {
        description,
        'og:type': 'article',
        'og:title': title,
        'og:description': description,
        'og:image': image,
        'og:image:alt': title,
        'twitter:title': title,
        'twitter:description': description,
        'twitter:image': image,
      };
      for (const [name, value] of Object.entries(values)) {
        html = html.replace(
          new RegExp(`(<meta (?:name|property)="${name}" content=")[^"]*`),
          (match, start) => start + value
        );
      }
      return res.set('Cache-Control', 'no-cache').type('html').send(html);
    } catch (error) {
      console.error(`[Blog] Page details not added for ${req.originalUrl}: ${error.message}`);
      return res.sendFile(indexFile);
    }
  };
}

/* ---------------------------------- Admin ----------------------------------- */

async function findPost(id) {
  const post = mongoose.isValidObjectId(id) ? await BlogPost.findById(id) : null;
  if (!post) throw httpError(404, 'Blog post not found. It may have been deleted.');
  return post;
}

function applyStatus(post, status) {
  if (!['draft', 'published'].includes(status)) throw httpError(400, 'Status must be draft or published');
  if (status === 'published') {
    const missing = [
      [post.excerpt, 'a short description'],
      [post.image, 'a featured image'],
      [post.category, 'a category'],
      [post.author, 'an author'],
      [post.content.length, 'some content'],
    ].filter(([value]) => !value).map(([, label]) => label);
    if (missing.length) throw httpError(400, `Before publishing, please add ${missing.join(', ')}.`);
    if (!post.publishedAt) post.publishedAt = new Date();
  }
  post.status = status;
}

/** Fills the post from the submitted form, saves it, and swaps the stored image when a new one was sent */
async function savePost(post, req) {
  let data;
  try {
    data = JSON.parse(req.body.data);
  } catch {
    throw httpError(400, 'The blog post could not be read. Please try again.');
  }
  const text = (value) => (typeof value === 'string' ? value.trim() : '');

  if (!text(data?.title)) throw httpError(400, 'Please enter a blog title');
  const slug = toBlogSlug(text(data.slug) || data.title);
  if (!slug) throw httpError(400, 'Please enter a web address (URL) that contains letters or numbers');

  post.set({
    title: text(data.title),
    slug,
    excerpt: text(data.excerpt),
    category: text(data.category),
    tags: Array.isArray(data.tags) ? [...new Set(data.tags.map(text).filter(Boolean))].slice(0, 20) : [],
    author: text(data.author),
    content: cleanBlogContent(data.content),
    seoTitle: text(data.seoTitle),
    seoDescription: text(data.seoDescription),
  });

  const previousImage = post.image;
  let newImage = null;
  if (req.file) {
    const contentType = detectImageType(req.file.buffer);
    if (!contentType) throw httpError(400, 'The featured image must be a JPG, PNG or WEBP file');
    newImage = new BlogImage({ contentType, data: req.file.buffer });
    post.image = IMAGE_URL_PREFIX + newImage._id;
  }

  applyStatus(post, data.status);
  await post.validate();
  if (await BlogPost.exists({ slug, _id: { $ne: post._id } })) {
    throw httpError(409, 'Another blog post already uses this web address (URL). Please change it.');
  }

  if (newImage) await newImage.save();
  try {
    await post.save();
  } catch (error) {
    if (newImage) await BlogImage.deleteOne({ _id: newImage._id });
    throw error;
  }
  if (newImage) await removeStoredImage(previousImage);
  return post;
}

/** The post is already saved or deleted here, so a leftover image is only logged */
async function removeStoredImage(url) {
  if (!url?.startsWith(IMAGE_URL_PREFIX)) return;
  try {
    await BlogImage.deleteOne({ _id: url.slice(IMAGE_URL_PREFIX.length) });
  } catch (error) {
    console.error(`[Blog] Unused image ${url} was not removed: ${error.message}`);
  }
}

/**
 * Drafts first, then published posts in the order visitors see them
 * @route GET /api/admin/blogs
 */
export async function getAllPosts(req, res, next) {
  try {
    const posts = await BlogPost.find().select('-content').sort({ status: 1, ...NEWEST_FIRST }).lean();
    return res.status(200).json({ success: true, posts });
  } catch (error) {
    next(error);
  }
}

/** @route GET /api/admin/blogs/:id */
export async function getPost(req, res, next) {
  try {
    return res.status(200).json({ success: true, post: await findPost(req.params.id) });
  } catch (error) {
    next(error);
  }
}

/** @route POST /api/admin/blogs */
export async function createPost(req, res, next) {
  try {
    return res.status(201).json({ success: true, post: await savePost(new BlogPost(), req) });
  } catch (error) {
    next(error);
  }
}

/** @route PUT /api/admin/blogs/:id */
export async function updatePost(req, res, next) {
  try {
    return res.status(200).json({ success: true, post: await savePost(await findPost(req.params.id), req) });
  } catch (error) {
    next(error);
  }
}

/** @route PATCH /api/admin/blogs/:id/status */
export async function updatePostStatus(req, res, next) {
  try {
    const post = await findPost(req.params.id);
    applyStatus(post, req.body?.status);
    await post.save();
    return res.status(200).json({ success: true, post });
  } catch (error) {
    next(error);
  }
}

/** @route DELETE /api/admin/blogs/:id */
export async function deletePost(req, res, next) {
  try {
    const post = await findPost(req.params.id);
    await post.deleteOne();
    await removeStoredImage(post.image);
    return res.status(200).json({ success: true, message: 'Blog post deleted' });
  } catch (error) {
    next(error);
  }
}
