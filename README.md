# Animesh Singh – AI Automations: business website

A small, fast, single-page website for Animesh Singh's AI chatbot and automation services for gyms, clinics and coaching centres in Bangalore. It has:

- a server-rendered home page (so all the text is in the HTML for Google) and a `/privacy` page
- a "Book a free demo" enquiry form with spam protection
- an owner page at `/admin` to see enquiries, change their status and download a CSV

No template engine, no front-end framework, no external fonts, CDNs, trackers or analytics.

## Run it

```bash
npm install
ADMIN_PASSWORD='choose-a-long-password' npm start   # http://localhost:3000, owner page at /admin
npm run dev    # same, restarts on file changes
npm test       # starts throwaway servers on random ports and checks everything
```

Without `ADMIN_PASSWORD` the site works but `/admin` stays locked. There is no default password.

## Rename the brand

Change `brandName` in `config/site.json`. That one value updates the page title, header, footer, meta tags, JSON-LD and the admin page.

## Config: `config/site.json`

All page copy (prices, niches, FAQ, offer) comes from this file. JSON has no comments, so the fields are documented here.

| Field | What it is |
|---|---|
| `brandName` | Business name shown everywhere. Working name: "Animesh Singh – AI Automations". |
| `shortName` | Short name, e.g. "Animesh Singh". |
| `founderName` | Founder's name (About section, JSON-LD founder). |
| `city` | "Bangalore". Used in titles, copy and JSON-LD `areaServed`. |
| `tagline` | One line under the brand (hero and footer). |
| `metaDescription` | The home page meta description (and JSON-LD description). |
| `siteUrl` | Public address, e.g. `https://example.in`. Leave `""` and set env `SITE_URL` instead if you prefer. When empty, canonical, og:url, og:image and sitemap URLs are simply left out. |
| `contact.phone` | Phone number, e.g. `"+91 98765 43210"`. Becomes a `tel:` link. |
| `contact.whatsapp` | WhatsApp number with country code, e.g. `"+91 98765 43210"`. Becomes `https://wa.me/919876543210`. |
| `contact.email` | Email address. Becomes a `mailto:` link and is used on the privacy page for deletion requests. |
| `demo` | `name`, `webUrl`, `whatsappUrl` of the fictional IronPulse Fitness demo. |
| `languages` | Languages the bots speak (used in the hero sentence and JSON-LD). |
| `problems` | The 6 "Problems we solve" cards: `icon` (moon, calendar, refresh, rupee, star, chat), `title`, `pain`, `fix`. |
| `steps`, `stepsNote` | The 4 "How it works" steps and the line under them. |
| `whyMe` | "Why work with us": `title`, `intro`, `points[]` (`icon`: person, tool, store, pin, chat, code, unlock, chart; `title`, `text`) and `check` (`title`, `text`, `button`) for the free missed-enquiry check box. |
| `niches` | Gyms / Clinics / Coaching centres cards: `id`, `name`, `solutions[]`, optional `note`. |
| `addOns` | `title`, `summary` and `items[]` (`name`, optional `price`). |
| `tiers` | The 3 pricing tiers: `name`, optional `badge`, `setup`, `monthly`, `conversations`, `buyOutright` (plain numbers in rupees, formatted as ₹3,000 on the page), `includes[]`. |
| `pricingNotes` | Lines under the tiers. The "Buy outright" line is built from the tiers' `buyOutright` values. |
| `gstNote` | "Prices in Indian rupees. GST, if applicable, is extra." |
| `foundingOffer` | `title`, `label`, `text` of the founding client offer box. |
| `moreServices` | "More services": `title`, `intro`, `defaultPriceLabel` ("Ask for a quote"), `comingSoonLabel`, `groups[]` (`title`, `items[]`). Each item: `title`, `text`, `priceLabel` (set e.g. `"from ₹5,000"` later; empty shows `defaultPriceLabel`), optional `subItems[]`, optional `comingSoon: true` (shows the badge instead of a price). `featured` is the full-width "AI integration for your business" card shown above the groups: `label` (small badge; empty hides it), `title`, `intro`, `steps[]` (`title`, `text`, `priceLabel`; empty shows `defaultPriceLabel`) and `button` (links to the form). |
| `alsoFor` | The "Also for" strip: `title`, `items[]` (`name`, `text`). |
| `about` | Paragraphs of the About section. |
| `faq` | `{ q, a }` pairs. Also used for the FAQPage JSON-LD. |
| `form` | Enquiry form options: `businessTypes[]` (select), `servicesLegend`, `services[]` ("What do you need?" checkboxes). These lists are also the server's allow-lists, so changing a value here changes what the server accepts. |
| `privacyLastUpdated` | Date shown on `/privacy`. Update it when you change the privacy text. |

**Contact fields are empty on purpose.** While a field is `""`, its link is not shown anywhere. Fill in only real details; the enquiry form stays the main contact route.

## Environment variables

| Name | Purpose |
|---|---|
| `ADMIN_PASSWORD` | Password for `/admin`. If unset, admin is locked (login returns 503). |
| `ADMIN_SECRET` | Key for signing the admin login cookie and salting IP hashes. Random per process if unset (logins then end on restart). |
| `MONGODB_URI` | Store enquiries in MongoDB (e.g. Atlas free tier) instead of the JSON file. |
| `MONGODB_DB` | Database name, default `agency_site`. Collection: `enquiries`. |
| `SITE_URL` | Public address; overrides `siteUrl` in the config. |
| `TRUST_PROXY` | Set to `1` behind Render's proxy so rate limits see the real client IP. |
| `PORT` | Port to listen on, default 3000. |
| `ENQUIRIES_FILE` | Path of the JSON file store, default `data/enquiries.json`. |
| `SITE_CONFIG_FILE` | Use a different config JSON instead of `config/site.json`. |

## Enquiry form: how spam protection works

`POST /api/enquiries` accepts JSON (the JS form) or a normal form post (no-JS fallback, which redirects to `/?sent=1#book`).

- **Honeypot:** a hidden `website` field. If it is filled, the server replies with success but saves nothing.
- **Time check:** the server renders `formTs` (the time in epoch milliseconds) into the form. Sent less than 3 seconds after that, or with a time in the future, the server replies with success but saves nothing. A missing, garbled or over-24-hour-old `formTs` gets a 400 asking the visitor to reload the page.
- **Rate limit:** 5 enquiries per IP per 15 minutes (429 after that).
- Validation: name (max 80), business name (max 120), business type (from `form.businessTypes`), services (optional; JSON array or single string, or repeated form fields; must be in `form.services`; deduped; stored as an array, `[]` if none; joined with "; " in the CSV), Indian mobile number (normalised to 10 digits; `+91`, `0` and spaces accepted), message (optional, max 1000). Control characters are stripped.
- Saved per enquiry: id, time, the form fields, status (`new` / `contacted` / `closed`), the first 200 characters of the user agent and a salted SHA-256 hash of the IP address (never the raw IP). Phone numbers and messages are never written to the console.

## Deploy to Render

1. Push this folder to a GitHub repo.
2. In Render: **New > Blueprint** and pick the repo (`render.yaml` is included). It uses the free plan, `npm install`, `npm start` and health check `/health`.
3. Set `ADMIN_PASSWORD`, `SITE_URL` (your Render or custom-domain address) and, to keep enquiries, `MONGODB_URI`.
4. **Important:** the free plan wipes the disk on every restart. Without `MONGODB_URI`, enquiries in the JSON file will be lost. The admin page shows a warning while file storage is in use.

## Honest-content policy

This site must stay honest. Do not add:

- reviews, ratings, quotes from customers, client logos or client counts
- results or percentages, awards, years in business, or invented statistics (also not in meta tags or JSON-LD)
- stock photos of people
- any wording that suggests the IronPulse Fitness demo is a real customer. It is a fictional gym and is always labelled "Live demo" / "Fictional gym".

`npm test` scans the rendered pages for common claim words and fails if it finds them.
