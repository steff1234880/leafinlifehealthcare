import mongoose from 'mongoose';

/** Featured blog images live in MongoDB, so a new deployment of the website cannot remove them. */
const blogImageSchema = new mongoose.Schema(
  {
    contentType: { type: String, required: true },
    data: { type: Buffer, required: true },
  },
  {
    timestamps: true,
    collection: 'blog_images',
  }
);

export const BlogImage = mongoose.models.BlogImage || mongoose.model('BlogImage', blogImageSchema);
