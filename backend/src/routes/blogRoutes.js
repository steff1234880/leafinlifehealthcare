import express from 'express';
import multer from 'multer';
import {
  createPost,
  deletePost,
  getAllPosts,
  getBlogImage,
  getPost,
  getPublishedPost,
  getPublishedPosts,
  requireBlogDatabase,
  updatePost,
  updatePostStatus,
} from '../controllers/blogController.js';

/** Public: /api/blogs */
const router = express.Router();
router.use(requireBlogDatabase);
router.get('/', getPublishedPosts);
router.get('/images/:id', getBlogImage);
router.get('/:slug', getPublishedPost);

export default router;

const parseForm = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
}).single('image');

// A post is sent as one form: its fields as JSON in "data", plus an optional new "image"
const readPostForm = (req, res, next) =>
  parseForm(req, res, (error) => {
    if (error) {
      error.statusCode = 400;
      if (error.code === 'LIMIT_FILE_SIZE') error.message = 'The featured image must be smaller than 5 MB';
      if (error.code === 'LIMIT_FIELD_VALUE') error.message = 'This blog post is too long to save';
    }
    next(error);
  });

/** Admin: /api/admin/blogs (login and admin role are checked by adminRoutes) */
export const adminBlogRoutes = express.Router();
adminBlogRoutes.use(requireBlogDatabase);
adminBlogRoutes.get('/', getAllPosts);
adminBlogRoutes.post('/', readPostForm, createPost);
adminBlogRoutes.get('/:id', getPost);
adminBlogRoutes.put('/:id', readPostForm, updatePost);
adminBlogRoutes.patch('/:id/status', updatePostStatus);
adminBlogRoutes.delete('/:id', deletePost);
