import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../services/apiClient';

const EMPTY_FORM = { name: '', email: '', phone: '', message: '', website: '' };
const MESSAGE_MAX = 2000;

// Same rules as the server (backend/src/controllers/contactController.js)
function validate(form) {
  const errs = {};
  if (form.name.trim().length < 2) errs.name = 'Please enter your name.';

  if (!form.email.trim()) errs.email = 'Please enter your email address.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Please enter a valid email address.';

  const phone = form.phone.replace(/[\s()-]/g, '');
  if (!phone) errs.phone = 'Please enter your phone number.';
  else if (!/^(?:\+?91|0)?[6-9]\d{9}$/.test(phone) && !/^\+(?!91)[1-9]\d{7,14}$/.test(phone)) {
    errs.phone = 'Please enter a valid 10-digit mobile number.';
  }

  if (form.message.trim().length < 10) errs.message = 'Please enter a message of at least 10 characters.';
  return errs;
}

export default function ContactPage() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState({ type: '', message: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const formRef = useRef(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
    if (status.message) setStatus({ type: '', message: '' });
  };

  const showErrors = (errs) => {
    setErrors(errs);
    const first = ['name', 'email', 'phone', 'message'].find((field) => errs[field]);
    if (first) formRef.current?.elements[first]?.focus();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setStatus({ type: '', message: '' });

    const errs = validate(form);
    showErrors(errs);
    if (Object.keys(errs).length) return;

    setIsSubmitting(true);
    try {
      const { data } = await apiClient.post('/contact', form);
      setForm(EMPTY_FORM);
      setStatus({ type: 'success', message: data.message });
    } catch (err) {
      const data = err.response?.data;
      if (data?.errors) showErrors(data.errors);
      setStatus({
        type: 'error',
        message:
          (err.response?.status < 500 && data?.message) ||
          'Your message could not be sent. Please check your connection and try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputProps = (name) => ({
    id: `contact-${name}`,
    name,
    value: form[name],
    onChange: handleChange,
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `contact-${name}-error` : undefined,
    className: `w-full px-[18px] border ${
      errors[name] ? 'border-red-500 bg-red-50/10' : 'border-[#e5e5e5]'
    } focus:border-[#586c38] text-[1.6rem] font-body text-black outline-none transition-colors ${
      name === 'message' ? 'py-[14px] min-h-[160px] resize-y block' : 'h-[50px]'
    }`,
  });

  const labelProps = (name) => ({
    htmlFor: `contact-${name}`,
    className: 'block text-[1.3rem] font-medium text-[#333333] mb-[0.6rem]',
  });

  const errorText = (name) =>
    errors[name] && (
      <p id={`contact-${name}-error`} className="m-0 text-red-500 text-[1.2rem] mt-[0.5rem] font-body">
        {errors[name]}
      </p>
    );

  return (
    <main id="MainContent" className="content-for-layout focus-none bg-white text-black" role="main">
      {/* Breadcrumb banner, as on the About Us page */}
      <section className="w-full">
        <div
          className="breadcrumb-section relative w-full bg-no-repeat bg-cover bg-center py-[60px] min-[577px]:py-[90px] md:py-[120px] transition-all"
          style={{ backgroundImage: "url('/assets/images/breadcrumb-bg.jpg')" }}
        >
          <div className="page-width relative z-10 text-center">
            <nav
              className="breadcrumb flex flex-col items-center justify-center text-center"
              role="navigation"
              aria-label="breadcrumbs"
            >
              <h1 className="breadcrumb_title m-0 mb-[1rem] font-heading text-[2.6rem] min-[577px]:text-[3.4rem] xl:text-[4rem] font-medium capitalize text-black leading-[1.3]">
                Contact Us
              </h1>
              <div className="flex flex-wrap items-center justify-center mt-[0.5rem] text-[1.2rem] tracking-[3px] uppercase font-medium text-black">
                <Link
                  to="/"
                  title="Back to the frontpage"
                  className="px-[5px] sm:px-[2rem] text-black hover:text-[#2f3e10] transition-colors no-underline"
                >
                  Home
                </Link>
                <span aria-hidden="true" className="breadcrumb__sep inline-flex items-center">
                  <svg xmlns="http://www.w3.org/2000/svg" width="2" height="15" viewBox="0 0 2 15" fill="none">
                    <path d="M1 0V15" stroke="currentColor" />
                  </svg>
                </span>
                <span className="px-[5px] sm:px-[2rem] text-black">Contact Us</span>
              </div>
            </nav>
          </div>
        </div>
      </section>

      <section className="py-[50px] md:py-[80px]">
        <div className="page-width">
          <div className="max-w-[720px] mx-auto">
            <div className="text-center mb-[3rem]">
              <h2 className="m-0 mb-[1rem] font-heading text-[2.6rem] sm:text-[3.2rem] font-normal leading-[1.3] text-black">
                Send Us a Message
              </h2>
              <p className="m-0 text-[1.6rem] leading-[1.7] text-black/75">
                Have a question about our products or your order? Fill in the form and we will get back to you.
              </p>
            </div>

            <form ref={formRef} onSubmit={handleSubmit} noValidate>
              <div className="mb-[2rem]">
                <label {...labelProps('name')}>Name *</label>
                <input type="text" autoComplete="name" maxLength={100} required {...inputProps('name')} />
                {errorText('name')}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 sm:gap-[2rem]">
                <div className="mb-[2rem]">
                  <label {...labelProps('email')}>Email *</label>
                  <input type="email" autoComplete="email" maxLength={254} required {...inputProps('email')} />
                  {errorText('email')}
                </div>
                <div className="mb-[2rem]">
                  <label {...labelProps('phone')}>Phone Number *</label>
                  <input type="tel" autoComplete="tel" maxLength={20} required {...inputProps('phone')} />
                  {errorText('phone')}
                </div>
              </div>

              <div className="mb-[2rem]">
                <label {...labelProps('message')}>Message *</label>
                <textarea rows={6} maxLength={MESSAGE_MAX} required {...inputProps('message')} />
                {errorText('message')}
              </div>

              {/* Hidden from visitors; only automated spam fills it in */}
              <div className="hidden" aria-hidden="true">
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.website}
                  onChange={handleChange}
                />
              </div>

              <div aria-live="polite">
                {status.message && (
                  <div
                    className={`p-[1.2rem] text-[1.4rem] mb-[2rem] rounded text-center border ${
                      status.type === 'error'
                        ? 'bg-red-50 text-red-600 border-red-200'
                        : 'bg-[#f9f9eb] text-[#2f3e10] border-[#586c38]/30'
                    }`}
                  >
                    {status.message}
                  </div>
                )}
              </div>

              <div className="text-center">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="lil-button lil-button-pill w-full sm:w-auto disabled:opacity-60"
                >
                  {isSubmitting ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>
    </main>
  );
}
