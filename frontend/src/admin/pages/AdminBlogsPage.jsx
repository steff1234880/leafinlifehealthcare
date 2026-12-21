import React, { useEffect, useState } from 'react';
import { adminService } from '../../services/api';
import { formatBlogDate } from '../../utils/blogDate';
import { getProductImageUrl } from '../../utils/imageUtils';
import BlogPostForm from '../components/BlogPostForm';

const ACTION = 'h-7 px-2.5 text-xs font-medium border rounded-md transition cursor-pointer disabled:opacity-50';
const GREEN_ACTION = `${ACTION} text-[#586c38] bg-[#f9f9eb] hover:bg-[#eef2dc] border-[#586c38]/25`;

function savedMessage(post, previousStatus) {
  if (post.status === 'published') {
    return `"${post.title}" ${previousStatus === 'published' ? 'was updated on the website' : 'is now published'}.`;
  }
  return `"${post.title}" ${previousStatus === 'published' ? 'is now unpublished' : 'was saved as a draft'}.`;
}

export default function AdminBlogsPage() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null); // { text, isError }
  const [busyId, setBusyId] = useState(null);
  const [editing, setEditing] = useState(null); // { post } while the form is open; post is null for a new one

  const loadPosts = async () => {
    try {
      setPosts(await adminService.getBlogPosts());
    } catch (err) {
      const text = err.response?.data?.message || 'Blog posts could not be loaded. Please refresh the page.';
      setMessage({ text, isError: true });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPosts();
  }, []);

  const runAction = async (id, action) => {
    setBusyId(id);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      const text = err.response?.data?.message || 'That did not work. Please check your connection and try again.';
      setMessage({ text, isError: true });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = () => {
    setMessage(null);
    setEditing({ post: null });
  };

  const handleEdit = (post) =>
    runAction(post._id, async () => setEditing({ post: await adminService.getBlogPost(post._id) }));

  const handleStatus = (post) =>
    runAction(post._id, async () => {
      const updated = await adminService.updateBlogStatus(post._id, post.status === 'published' ? 'draft' : 'published');
      setMessage({ text: savedMessage(updated, post.status) });
      await loadPosts();
    });

  const handleDelete = (post) => {
    if (!window.confirm(`Delete "${post.title}"? This cannot be undone.`)) return;
    runAction(post._id, async () => {
      await adminService.deleteBlogPost(post._id);
      setMessage({ text: `"${post.title}" was deleted.` });
      await loadPosts();
    });
  };

  const handleSaved = (post, previousStatus) => {
    setEditing(null);
    setMessage({ text: savedMessage(post, previousStatus) });
    loadPosts();
  };

  if (editing) {
    return (
      <BlogPostForm
        post={editing.post}
        categories={[...new Set(posts.map((post) => post.category).filter(Boolean))].sort()}
        onSaved={handleSaved}
        onClose={() => setEditing(null)}
      />
    );
  }

  return (
    <div className="space-y-5 font-sans text-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading font-bold text-stone-900 m-0">Blog Management ({posts.length})</h1>
          <p className="text-xs text-stone-500 m-0 mt-0.5">Write and publish articles for the website&apos;s Blog section</p>
        </div>
        <button type="button" onClick={handleCreate} className="admin-btn-primary self-start sm:self-auto">
          + Add Blog Post
        </button>
      </div>

      {message && (
        <div
          role={message.isError ? 'alert' : 'status'}
          className={`p-3 rounded-lg border text-sm ${
            message.isError ? 'border-red-200 bg-red-50 text-red-700' : 'border-[#586c38]/25 bg-[#f9f9eb] text-[#2f3e10]'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="bg-white border border-stone-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-stone-50/80 border-b border-stone-200 text-stone-500 uppercase">
                <th className="py-2.5 px-4">Blog Post</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Published</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {posts.length === 0 && (
                <tr>
                  <td colSpan="5" className="py-8 px-4 text-center text-stone-400 text-xs">
                    {loading ? 'Loading blog posts...' : 'No blog posts to show.'}
                  </td>
                </tr>
              )}
              {posts.map((post) => {
                const isPublished = post.status === 'published';
                const isBusy = busyId === post._id;
                return (
                  <tr key={post._id} className="hover:bg-stone-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-[170px]">
                        {post.image ? (
                          <img
                            src={getProductImageUrl(post.image)}
                            alt=""
                            className="w-12 h-8 object-cover rounded-md border border-stone-200 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-8 rounded-md bg-stone-100 border border-stone-200 shrink-0" />
                        )}
                        <span className="font-semibold text-stone-900 line-clamp-2">{post.title}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-stone-600">{post.category || '-'}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`admin-badge inline-block px-2.5 py-0.5 rounded-full border ${
                          isPublished
                            ? 'bg-[#f2f7e8] text-[#2f3e10] border-[#586c38]/25'
                            : 'bg-stone-100 text-stone-600 border-stone-200'
                        }`}
                      >
                        {isPublished ? 'Published' : 'Draft'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-stone-600 whitespace-nowrap">
                      {isPublished ? formatBlogDate(post.publishedAt) : '-'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {isPublished && (
                          <a
                            href={`/blogs/news/${post.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className={`${ACTION} inline-flex items-center text-stone-600 bg-white hover:bg-stone-50 border-stone-200 no-underline`}
                          >
                            View
                          </a>
                        )}
                        <button type="button" disabled={isBusy} onClick={() => handleEdit(post)} className={GREEN_ACTION}>
                          Edit
                        </button>
                        <button type="button" disabled={isBusy} onClick={() => handleStatus(post)} className={GREEN_ACTION}>
                          {isPublished ? 'Unpublish' : 'Publish'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(post)}
                          className={`${ACTION} text-red-600 bg-white hover:bg-red-50 border-red-200`}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
