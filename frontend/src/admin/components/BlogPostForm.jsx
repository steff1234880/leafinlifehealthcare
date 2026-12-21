import React, { useEffect, useRef, useState } from 'react';
import { adminService } from '../../services/api';
import { getProductImageUrl } from '../../utils/imageUtils';
import BlogContentEditor from './BlogContentEditor';

const NEW_POST = {
  title: '',
  slug: '',
  excerpt: '',
  category: 'Ayurvedic Wellness',
  tags: [],
  author: 'Leaf In Life Healthcare',
  image: '',
  content: [],
  seoTitle: '',
  seoDescription: '',
  status: 'draft',
};

const MAX_IMAGE_WIDTH = 1600;
const MAX_ORIGINAL_BYTES = 800 * 1024;

/** Large photos are reduced in the browser so blog pages stay fast */
async function prepareImage(file) {
  const bitmap = await createImageBitmap(file);
  if (bitmap.width <= MAX_IMAGE_WIDTH && file.size <= MAX_ORIGINAL_BYTES) return file;
  const scale = Math.min(1, MAX_IMAGE_WIDTH / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Image not readable'))), 'image/jpeg', 0.85);
  });
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="block font-semibold text-stone-700 mb-1 text-xs">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-[11px] text-stone-500">{hint}</span>}
    </label>
  );
}

const PANEL = 'bg-white border border-stone-200 rounded-xl shadow-xs p-4 sm:p-5 space-y-3.5';
const TEXTAREA = 'w-full p-2.5 border border-stone-300 rounded-lg text-sm focus:outline-none focus:border-[#586c38]';

/** Create or edit one blog post. `post` is null for a new one. */
export default function BlogPostForm({ post, categories, onSaved, onClose }) {
  const [form, setForm] = useState(() => {
    const source = post || NEW_POST;
    const fields = Object.fromEntries(Object.keys(NEW_POST).map((name) => [name, source[name]]));
    return { ...fields, tags: source.tags.join(', ') };
  });
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [changed, setChanged] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const errorRef = useRef(null);

  const isPublished = form.status === 'published';

  const update = (fields) => {
    setForm((prev) => ({ ...prev, ...fields }));
    setChanged(true);
  };
  const bind = (name) => ({ value: form[name], onChange: (e) => update({ [name]: e.target.value }) });

  // The browser asks before a tab with unsaved changes is closed
  useEffect(() => {
    if (!changed) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);

  useEffect(() => () => URL.revokeObjectURL(imagePreview), [imagePreview]);

  useEffect(() => {
    if (error) errorRef.current.scrollIntoView({ block: 'center' });
  }, [error]);

  const handleImage = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const prepared = await prepareImage(file);
      setImageFile(prepared);
      setImagePreview(URL.createObjectURL(prepared));
      setChanged(true);
    } catch {
      setError('This image could not be opened. Please choose a JPG, PNG or WEBP file.');
    }
  };

  const save = async (status) => {
    setError('');
    setSaving(true);
    try {
      const { image, ...fields } = form;
      const tags = form.tags.split(',').map((tag) => tag.trim().replace(/^#/, ''));
      const formData = new FormData();
      formData.append('data', JSON.stringify({ ...fields, tags, status }));
      if (imageFile) formData.append('image', imageFile, 'featured-image');
      onSaved(await adminService.saveBlogPost(post?._id, formData), post?.status);
    } catch (err) {
      setError(
        err.response?.data?.message || 'The blog post was not saved. Please check your connection and try again.'
      );
      setSaving(false);
    }
  };

  const handleClose = () => {
    if (!changed || window.confirm('Leave without saving your changes?')) onClose();
  };

  const shownImage = imagePreview || (form.image && getProductImageUrl(form.image));

  return (
    <div className="space-y-5 font-sans text-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading font-bold text-stone-900 m-0">{post ? 'Edit Blog Post' : 'New Blog Post'}</h1>
          <p className="text-xs text-stone-500 m-0 mt-0.5">
            {isPublished
              ? 'Published: saved changes appear on the website at once'
              : 'Draft: only visible here in the admin panel'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleClose} disabled={saving} className="admin-btn-secondary">
            Cancel
          </button>
          <button type="button" onClick={() => save('draft')} disabled={saving} className="admin-btn-secondary">
            {isPublished ? 'Unpublish' : 'Save Draft'}
          </button>
          <button type="button" onClick={() => save('published')} disabled={saving} className="admin-btn-primary">
            {saving && 'Saving...'}
            {!saving && (isPublished ? 'Save Changes' : 'Publish')}
          </button>
        </div>
      </div>

      {error && (
        <div ref={errorRef} role="alert" className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <div className={PANEL}>
            <Field label="Title *">
              <input type="text" maxLength={200} {...bind('title')} className="admin-input w-full" />
            </Field>
            <Field label="Short Description *" hint="Shown under the title on the blog page">
              <textarea rows="3" maxLength={500} {...bind('excerpt')} className={TEXTAREA} />
            </Field>
            <div>
              <span className="block font-semibold text-stone-700 mb-1 text-xs">Content *</span>
              <BlogContentEditor initialBlocks={form.content} onChange={(content) => update({ content })} />
            </div>
          </div>

          <div className={PANEL}>
            <h2 className="font-heading font-bold text-stone-900 m-0">Search Engine (SEO) Details</h2>
            <Field
              label="SEO Title"
              hint={`${form.seoTitle.length} characters, about 60 is best. Leave empty to use the blog title.`}
            >
              <input
                type="text"
                maxLength={120}
                {...bind('seoTitle')}
                placeholder={form.title}
                className="admin-input w-full"
              />
            </Field>
            <Field
              label="SEO Description"
              hint={`${form.seoDescription.length} characters, about 155 is best. Leave empty to use the short description.`}
            >
              <textarea
                rows="3"
                maxLength={320}
                {...bind('seoDescription')}
                placeholder={form.excerpt}
                className={TEXTAREA}
              />
            </Field>
            <Field
              label="Web Address (URL)"
              hint={
                isPublished
                  ? 'Changing this breaks links that people have already saved or shared.'
                  : 'Leave empty to create it from the title.'
              }
            >
              <span className="flex items-center gap-1.5">
                <span className="text-xs text-stone-500 whitespace-nowrap">/blogs/news/</span>
                <input type="text" maxLength={150} {...bind('slug')} className="admin-input w-full min-w-0" />
              </span>
            </Field>
          </div>
        </div>

        <div className="space-y-5">
          <div className={PANEL}>
            <h2 className="font-heading font-bold text-stone-900 m-0">Featured Image *</h2>
            {shownImage ? (
              <img
                src={shownImage}
                alt="Featured"
                className="block w-full max-w-[420px] aspect-[5/3] object-cover rounded-lg border border-stone-200"
              />
            ) : (
              <div className="w-full max-w-[420px] aspect-[5/3] rounded-lg border border-dashed border-stone-300 bg-stone-50 flex items-center justify-center text-xs text-stone-400">
                No image yet
              </div>
            )}
            <label className="admin-btn-secondary relative w-full max-w-[420px]">
              {shownImage ? 'Change Image' : 'Upload Image'}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImage} className="sr-only" />
            </label>
            <p className="m-0 text-[11px] text-stone-500">JPG, PNG or WEBP. A wide picture works best.</p>
          </div>

          <div className={PANEL}>
            <Field label="Category *" hint="Choose an existing category or type a new one">
              <input
                type="text"
                maxLength={60}
                list="blog-categories"
                {...bind('category')}
                className="admin-input w-full"
              />
            </Field>
            <datalist id="blog-categories">
              {categories.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
            <Field label="Tags" hint="Separate tags with commas">
              <input type="text" {...bind('tags')} placeholder="Ayurveda, Herbal Oils" className="admin-input w-full" />
            </Field>
            <Field label="Author *">
              <input type="text" maxLength={80} {...bind('author')} className="admin-input w-full" />
            </Field>
          </div>
        </div>
      </div>
    </div>
  );
}
