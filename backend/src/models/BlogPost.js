import mongoose from 'mongoose';

/** An article of the public Blog section. Only "published" posts are ever shown to visitors. */
const blogPostSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Please enter a blog title'],
      trim: true,
      maxlength: [200, 'The title cannot exceed 200 characters'],
    },
    // Last part of the public address: /blogs/news/<slug>
    slug: { type: String, required: true, unique: true },
    excerpt: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'The short description cannot exceed 500 characters'],
    },
    category: { type: String, trim: true, default: '', maxlength: [60, 'The category cannot exceed 60 characters'] },
    tags: { type: [String], default: [] },
    author: { type: String, trim: true, default: '', maxlength: [80, 'The author cannot exceed 80 characters'] },
    image: { type: String, default: '' },
    // Formatted text as a list of blocks, cleaned by utils/blogContent.js (never raw HTML)
    content: { type: [mongoose.Schema.Types.Mixed], default: [] },
    seoTitle: { type: String, trim: true, default: '', maxlength: [120, 'The SEO title cannot exceed 120 characters'] },
    seoDescription: {
      type: String,
      trim: true,
      default: '',
      maxlength: [320, 'The SEO description cannot exceed 320 characters'],
    },
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    // Set the first time the post is published and kept afterwards
    publishedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'blog_posts',
  }
);

blogPostSchema.index({ status: 1, publishedAt: -1 });

export const BlogPost = mongoose.models.BlogPost || mongoose.model('BlogPost', blogPostSchema);
