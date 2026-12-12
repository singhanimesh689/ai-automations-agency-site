# SPEC v3: featured "AI integration for your business" service

Same project, same rules as SPEC.md and SPEC-V2.md (read them first). v2 changes are already in the working tree; build on them, do not undo them. Do not start long-running servers; do not touch screenshots/; do not run git commands. en-GB, warm, plain, first person ("I", because he works alone and the rest of the site says "I"), mobile-first, tidy. NO fake testimonials, results, client counts, experience claims, NO guarantee/risk-reversal wording.

## Featured card at the top of the "More services" section (above the existing groups, visually prominent: full width, accent border or tinted background, a small "New" or "Featured" label is optional but no hype)
Title: "AI integration for your business"
Intro: "I work with you on-site to find the repetitive work eating your team's time, then build AI into the tools you already use: WhatsApp, Excel and Google Sheets, Tally, booking software and forms."
Three numbered steps shown inside the card (stacked on mobile, 3 columns on desktop):
1. Workflow audit: "Half a day at your business, then a short plan with costs." Price label: "from ₹2,000".
2. Build: "For example: turning paper registers into a searchable system, auto-drafted replies and reminders, a staff Q&A bot on your own documents, automatic invoices and daily summaries." No price label -> falls back to "Ask for a quote"? -> instead show no price for Build, or "Ask for a quote"; choose "Ask for a quote" only if it doesn't clutter; a small label is fine.
3. Monthly support: "I maintain it, train your staff and keep improving it." Price label: "Ask for a quote".
A button "Ask about AI integration" linking to #book.
Everything in config/site.json (moreServices.featured object) so prices/labels are editable.

## Why work with me
Add one more point (keep the grid tidy, 9 points is fine): title "I learn how you work", text "I sit with your team and learn how you work. A DIY tool can't."

## Form
Add "AI integration for your business" to the "What do you need?" options (place it near the top, after the chatbot option). Server allow-list must accept it; make sure any test that counts options is updated.

## SEO
Mention "AI integration for small businesses Bangalore" naturally in the meta description if it fits without stuffing.

## Tests
Keep all tests passing; add tests: featured card renders with "AI integration for your business" and "from ₹2,000"; the new form option is accepted and saved; the new why point renders. Run npm test until green and print a short summary.
