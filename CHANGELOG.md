## 0.6.0
- Added Mallakhamb Competition Manager at /mallakhamb.
- Mallakhamb database moved from MySQL to Supabase (PostgreSQL): new `supabase_schema.sql`, `pg`-based adapter, query fixes.

# Final Gallery Approval Version

- Added all 12 department background illustrations.
- Redesigned department cards with readable image backgrounds and navy gradient overlays.
- Preserved the navy-blue / heritage-gold website theme and official logo.
- Changed Gallery uploads from immediate publication to `pending` by default.
- Added administrator-only Supabase Auth login at `/admin/login`.
- Added Gallery moderation dashboard at `/admin/gallery`.
- Added protected pending-image previews.
- Added Approve & Publish, Reject, and Return to Pending actions.
- Public Gallery now serves only `published` images.
- Kept public visitors account-free.
- Kept Library publishing separate and directly available.
- Added `ADMIN_EMAIL` environment variable for simple single-admin authorization.
- Preserved Google Search Console verification and SEO files.
