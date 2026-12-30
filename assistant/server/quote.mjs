import { TOOLS } from './prompt.mjs';

const SCHEMA = TOOLS.find((t) => t.name === 'submit_quote_request').parameters;
const EMAIL = /^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:]{2,}$/;
const tidy = (v, max = 2000) => String(v ?? '').replace(/[\u0000-\u0009\u000B-\u001F]/g, ' ').trim().slice(0, max);

/** Returns { fields } ready for the site's form service, or { error } for the model to act on. */
export function buildQuote(input, visitorText) {
  for (const key of SCHEMA.required) {
    const value = input?.[key];
    if (key === 'requested_services' ? !Array.isArray(value) : typeof value !== 'string') return { error: `Missing field: ${key}` };
  }
  const email = tidy(input.email, 200), name = tidy(input.name, 120).replace(/\n/g, ' ');
  if (!name || /^not (provided|discussed)$/i.test(name)) return { error: 'The visitor has not given a name. Ask for it.' };
  if (!EMAIL.test(email)) return { error: 'That email address is not valid. Ask the visitor to check it.' };
  // The address must come from the visitor, never from the model.
  if (!visitorText.toLowerCase().includes(email.toLowerCase())) return { error: 'The visitor has not typed that email address. Ask for it.' };
  if (tidy(input.project_description).length < 15) return { error: 'The project description is too thin. Ask what they want to build.' };
  const services = input.requested_services.map((s) => tidy(s, 80)).join(', ') || 'Not discussed';
  return {
    fields: {
      name, email,
      company: tidy(input.company, 160),
      phone: tidy(input.phone, 60),
      'Requested services': services,
      'Project description': tidy(input.project_description),
      'Business objectives': tidy(input.business_objectives),
      'Technical requirements': tidy(input.technical_requirements),
      'Estimated scope': tidy(input.estimated_scope),
      'Timeline and budget': tidy(input.timeline_and_budget),
      'Additional information': tidy(input.additional_information),
      Source: 'Quote request from Novi, the website assistant',
      _replyto: email,
      _subject: `Quote request from ${name}: ${services}`.slice(0, 180),
    },
  };
}

const KINDS = TOOLS.find((t) => t.name === 'save_request').parameters.properties.kind.enum;
const digits = (v) => String(v).replace(/\D/g, '');

/** Checks a non-quote request. Returns { kind, fields } or { error } for the model to act on. */
export function buildRequest(input, visitorText) {
  if (!KINDS.includes(input?.kind)) return { error: 'Unknown kind of request.' };
  const given = (v, max) => { const t = tidy(v, max); return /^not (provided|discussed)\.?$/i.test(t) ? '' : t; };
  const name = given(input.name, 120), email = given(input.email, 200), phone = given(input.phone, 60), details = given(input.details);
  if (!name) return { error: 'The visitor has not given a name. Ask for it.' };
  if (!email && !phone) return { error: 'Ask for an email address or phone number so the team can reply.' };
  // Contact details must come from the visitor, never from the model.
  if (email && (!EMAIL.test(email) || !visitorText.toLowerCase().includes(email.toLowerCase()))) return { error: 'The visitor has not typed that email address, or it is not valid. Ask for it.' };
  if (phone && (digits(phone).length < 7 || !digits(visitorText).includes(digits(phone)))) return { error: 'The visitor has not typed that phone number, or it is not valid. Ask for it.' };
  if (details.length < 5) return { error: 'Ask what they need.' };
  return { kind: input.kind, fields: { name, email, phone, company: given(input.company, 160), Details: details, 'Preferred time': given(input.preferred_time, 200) } };
}
