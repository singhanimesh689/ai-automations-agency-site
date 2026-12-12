# SPEC v2: add services, "also for" strip, "why choose us", form service options

Same project (/workspace/income-plan/agency-site), same rules as SPEC.md (READ SPEC.md first for the content rules). Do not start long-running servers; node --check and npm test are fine. Do not touch screenshots/. Do not run git commands. en-GB, warm, plain. NO fake testimonials, ratings, client counts, results, experience claims, NO guarantee / risk-reversal / "money back" wording. Do not invent contact details. Mobile-first: keep the page tidy and grouped, not a cluttered list. All new copy must come from config/site.json (render.js renders it). Changing brandName must still rebrand everything.

## 1. "More services" section (after Pricing, or after the niche/add-ons section - choose what flows best; add a header nav link "Services" if space allows)
Heading "More services" with a one-line intro: chatbots are the start; I can also help with the rest of your online side.
Grouped cards (2-3 groups, e.g. "Get found and get bookings", "Run the business", "Grow"), each card: title, one short line, price label. Every service shows the price label "Ask for a quote" for now (prices not final). Services:
- Websites and landing pages with booking
- Google Business Profile setup and management
- Simple management software: gym membership and attendance; clinic appointments and records; coaching batches, fees and attendance (one card with three short sub-items)
- Owner dashboard with a weekly WhatsApp summary
- Local ads help (Meta and Google ads; ad spend is paid by you)
- AI phone receptionist, with a visible "Coming soon" badge (styled as a badge, not a price)
Support a price label field per service in config so "from ₹…" can be set later; when empty the label falls back to "Ask for a quote" except the coming-soon one. Honest wording for the management software: "simple" tools; no claims of features that don't exist yet - describe what it would manage.

## 2. "Also for" strip
A compact strip (after More services): "Also for" followed by chips/small cards: Salons, Restaurants, Real estate agents, CA firms, PG hostels, each with ONE short line of what the bot does for them (e.g. salons: appointment booking and reminders; restaurants: table bookings, menu and timing questions; real estate agents: reply to property enquiries and book site visits; CA firms: handle client document and deadline questions; PG hostels: answer availability and price questions and book visits). Plain, no stats.

## 3. "Why choose us" section (after How it works or before Pricing)
Heading "Why work with me" (first person, since he works alone; or "Why choose me") with a short intro. Honest points in grouped cards (icon + short title + one line):
- One person handles everything: your bot, software, Google profile and ads, on one WhatsApp number and one monthly bill.
- Done for you: I set it up, look after it and tweak it. It is not a do-it-yourself tool.
- Ready for your trade: setups built around gyms, clinics and coaching centres.
- Local in Bangalore: I can meet you in person.
- Replies in English, Hindi, Hinglish and Kannada.
- Built by a developer, so changes are quick.
- No lock-in after the 3-month minimum? -> do NOT contradict the 3-month minimum; phrase as "No lock-in after the minimum term, you own your data, and you can buy it outright."
- A monthly report of enquiries captured and bookings made.
Then a CTA box: title "Free missed-enquiry check"; text: "With your permission, I message your business after hours and show you what customers experience, then show you the bot handling it." Button "Book a free check" linking to the enquiry form (#book). No guarantee language.
Be careful with "one monthly bill": it is fine as a promise of simple billing.

## 4. Enquiry form
Add "What do you need?" as an optional multi-select checkbox group (fieldset + legend, accessible, nice touch targets, wraps on mobile) with options: "AI chatbot (website / WhatsApp)", "WhatsApp reminders and follow-ups", "Website or landing page", "Google Business Profile", "Management software", "Owner dashboard and WhatsApp summary", "Local ads", "AI phone receptionist (coming soon)", "Free missed-enquiry check". Also extend the business type select with: Salon, Restaurant, Real estate, CA firm, PG hostel (keep Gym, Clinic, Coaching centre, Other). Server: accept an array or single string (JSON) and repeated fields (urlencoded); allow-list validation, dedupe, cap count; invalid values -> 400 error on the field services; store as array "services" on the enquiry (empty array if none). Show it in the admin page and in the CSV export (join with "; "). Old enquiries without the field must still display. Update privacy page text to mention the "what do you need" selections if it lists collected fields. No-JS fallback must work too.

## 5. SEO
Update meta description / a keywords-friendly but natural phrasing to also mention websites, Google Business Profile, management software for gyms, clinics and coaching centres in Bangalore. Keep JSON-LD valid, no ratings. Sitemap unchanged unless you add pages (don't add pages).

## 6. Tests
Keep all existing tests passing. Add tests: services multi-select saved and listed in admin + CSV; single string accepted; invalid service rejected 400; duplicates removed; missing services ok; new business types accepted; the new sections render ("More services", "Coming soon", "Also for", "Free missed-enquiry check", "Ask for a quote"); extend the forbidden-claims list with /guarantee/i, /money[- ]back/i, /risk[- ]free/i. Run npm test until green. Print a short summary at the end and anything unsure.
