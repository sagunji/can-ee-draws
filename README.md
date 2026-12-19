# Canada Express Entry Draws API

A RESTful API service that provides access to historical data of Canada's Express Entry draws. This API helps track and analyze Express Entry draw patterns, including CRS scores, invitation numbers, category-specific draws, and candidate pool distribution.

### 🎉 Check out my app to see more Canada immigration related features

[![Download on the App Store](https://developer.apple.com/assets/elements/badges/download-on-the-app-store.svg)](https://apps.apple.com/us/app/immime/id6745764350)

## 🌟 Features

- Retrieve all Express Entry draws
- Filter draws by year and category
- Get the latest draw (closest to today's date)
- View CRS score distribution in the candidate pool
- Automated updates via Cloudflare Cron Triggers
- Deployed on Cloudflare Workers

## 🚀 API Endpoints

### Base URL

```
https://can-ee-draws.karanjit-sagun01.workers.dev
```

### Available Endpoints

1. **Get All Draws**

   ```
   GET /api/draws
   ```

   Query Parameters:

   - `year` (optional): Filter draws by year (e.g., 2023, 2024)
   - `category` (optional): Filter draws by category (e.g., PNP, CEC, French, Healthcare)

2. **Get Latest Draw**

   ```
   GET /api/draws/latest
   ```

   Returns the draw closest to today's date

3. **Get Candidate Pool Distribution**
   ```
   GET /api/pool
   ```
   Returns the current CRS score distribution of candidates in the Express Entry pool

4. **Get Pool Progress**

   ```
   GET /api/pool/progress
   ```

   Returns the current pool progress relative to the most recent draw.

5. **Get Draw Categories**

   ```
   GET /api/categories
   ```

   Returns the available draw categories and their counts.

### API Documentation

For a live catalog of the API routes, request `GET /` on the base URL.

`GET /api/draws/regional/details` lists the regional communities and programs.
`GET /api/draws/regional?province=Ontario&city=Sudbury` returns that community's records.
Both routes read `data/rcip-fcip-draws.json` from the configured GitHub branch
at runtime. Publish new communities and draws by updating that file on the
branch. GitHub caching can delay visibility for a few minutes. The
`X-Regional-Data-Source` response header reports `github` or `bundle`.

## 💻 Local Development

1. Clone the repository

   ```bash
   git clone https://github.com/sagunji/can-ee-draws.git
   cd can-ee-draws
   ```

2. Install dependencies

   ```bash
   pnpm install
   ```

3. Start the development server

   ```bash
   pnpm dev
   ```

4. Build the project

   ```bash
   pnpm build
   ```

5. Deploy to Cloudflare Workers
   ```bash
   pnpm deploy
   ```

## 🔧 Data Extraction

The Worker checks IRCC every 30 minutes during the weekday polling window. If the direct request returns HTTP 520, the Worker uses Cloudflare Browser Run to read the same official JSON. When a new draw appears, it updates both data files in one GitHub commit and then sends the optional webhook notification. GitHub stores the draw history.

### Running the Extractor

1. **Basic extraction** (without webhook notification):

   ```bash
   node ./scripts/extractor.js
   ```

2. **With webhook notification**:
   ```bash
   WEBHOOK_API=https://your-webhook-url.com/api/notify node ./scripts/extractor.js
   ```

### What the Extractor Does

- Fetches the latest draw data from IRCC's official API
- Converts the data to the project's format
- Updates `data/ee-draws.json` with new draw information
- Updates `data/distribution.json` with candidate pool distribution
- Sends a webhook notification (if `WEBHOOK_API` is set)
- Handles duplicate draws gracefully

### Environment Variables

- `WEBHOOK_API` (optional): URL to send notifications when new draws are found

### Cloudflare scheduler setup

PEI PNP uses the official [expression of interest draw table](https://www.princeedwardisland.ca/en/information/office-of-immigration/expression-of-interest-draws). One record represents one invitation date and includes the combined Labour and Express Entry count, the business invitation count, and any published business score. PEI may serve a browser security check to automated requests. The poll logs that failure and retains the last snapshot. Use `pnpm backfill:peipnp [saved-draw-page.html]` to refresh from a saved official page when needed.

NB PNP uses the official [invitation and selection rounds page](https://www.gnb.ca/en/topic/family-home-community/immigration/invitation-selection-rounds.html). The sync reads both latest and archived PNP tables, excludes Atlantic Immigration Program selections, and keeps each grouped round and its published count together. Use `pnpm backfill:nbpnp [saved-draw-page.html]` to refresh locally. Both backfills update snapshots without notifications.

Use `GET /api/draws/peipnp` or `GET /api/draws/nbpnp` with optional `year` and `stream_key` filters. Their `/details` endpoints list the years and streams. The `X-PEIPNP-Data-Source` and `X-NBPNP-Data-Source` headers identify the GitHub or bundled snapshot. Include both seeded snapshots on the scheduler branch when publishing the Worker.

`GET /api/draws/provincial` returns the catalog of synchronized programs and a newest-first `draws` array. Each draw includes its `program` code and original program-specific fields. Use optional `program`, `year`, and `stream_key` filters. Each catalog entry reports its snapshot source and returned draw count. Clients using this route receive new draws as the scheduler publishes snapshots. New integrations only need to be added in this Worker.

AAIP checks the official [Alberta draw table](https://www.alberta.ca/aaip-processing-information) on the hour and half-hour during the weekday polling window. Publish the seeded `data/aaip.json` before deploying the watcher. Run `pnpm backfill:aaip [saved-draw-page.html]` to refresh locally without sending notifications. To rebuild the 2025 archive, extract the [official PDF](https://www.alberta.ca/system/files/im-aaip-draw-history-summary.pdf) using `pdftotext -layout` and pass the resulting text file as the second argument.

Use `GET /api/draws/aaip` with optional `year` and `stream_key` filters, and `GET /api/draws/aaip/details` for metadata and available years and stream keys. The `X-AAIP-Data-Source` header indicates the snapshot source. Threshold-only counts are available in the API and omitted from numeric-count notifications.

NLPNP polls the official [Newfoundland and Labrador invitation results](https://www.gov.nl.ca/immigration/invitations-to-apply-updates/) on the hour and half-hour during the weekday polling window. Publish the seeded `data/nlpnp.json` to the scheduler's GitHub branch before deploying. Run `pnpm backfill:nlpnp [saved-invitations-page.html]` to refresh the snapshot locally without sending notifications.

Use `GET /api/draws/nlpnp?year=2026` for draws and `GET /api/draws/nlpnp/details` for metadata and available years. The `X-NLPNP-Data-Source` header indicates whether the result came from GitHub or the bundled snapshot. The source reports NLPNP counts at program level.

BC PNP sync runs on the hour and half-hour alongside OINP. It reads the [WelcomeBC invitations page](https://www.welcomebc.ca/immigrate-to-b-c/about-the-bc-provincial-nominee-program/invitations-to-apply) and updates `data/bcpnp.json`. Use `GET /api/draws/bcpnp` with optional `year`, `category_key`, and `stream_key` filters. The `/api/draws/bcpnp/details` endpoint lists available categories and streams. Both routes report the snapshot source in `X-BCPNP-Data-Source`.

Run `pnpm backfill:bcpnp [saved-welcomebc-page.html]` to refresh live results locally. The 2025 archive is already included in the snapshot. Counts reported only as thresholds are preserved in the API and skipped by the numeric-count webhook.

The same cron checks [Ontario's OINP invitations page](https://www.ontario.ca/page/invitations-apply-oinp) on the hour and half-hour during the Toronto polling window. It syncs invitation tables from 2026 onward into `data/oinp.json`. New rows use the shared draw webhook format. Immime combines the program, stream, invitation count, and optional score into a push notification. The local backfill command, `node scripts/oinp-backfill.js [saved-ontario-page.html]`, writes the JSON directly and sends no notifications.

The OINP API reads the configured public GitHub branch at request time. GitHub may cache the file for up to five minutes. Check `X-OINP-Data-Source` on either OINP endpoint. A value of `github` indicates a runtime snapshot, while `bundle` indicates the build-time fallback.

Polling runs Monday through Friday on the hour and half-hour from 9:00 a.m. through 3:30 p.m. Toronto time. The UTC trigger covers both daylight saving offsets, and the Worker skips any invocation outside the local polling window before contacting IRCC or GitHub. Source failures are logged as warnings while successful sources can still publish updates.

Create a fine-grained GitHub token with **Contents: Read and write** access to this repository, then store it as a Worker secret:

```bash
pnpm wrangler secret put GITHUB_TOKEN
```

If you deploy the named production environment, configure its secret separately:

```bash
pnpm wrangler secret put GITHUB_TOKEN --env production
```

Deploy only the default Worker or the named production Worker as the scheduler owner, not both, so there is a single Cron Trigger polling IRCC.

The notification endpoint is optional:

```bash
pnpm wrangler secret put WEBHOOK_API
pnpm wrangler secret put WEBHOOK_API --env production
```

OINP, BC PNP, NLPNP, and AAIP use the shared `DRAW_WEBHOOK_TOKEN` bearer secret. The receiving API must support the relevant program. OINP also supports the legacy `OINP_WEBHOOK_TOKEN` setting.

For local scheduled-handler testing, copy `.dev.vars.example` to `.dev.vars`, run `pnpm dev`, and invoke the local scheduled endpoint shown by Wrangler.

## 🔄 Automated Workflows

### Automation

1. **Pull Request Checks**

   - Automatically runs build checks on pull requests
   - Ensures code quality before merging

2. **Draw synchronization**
   - The Worker polls every 30 minutes during Toronto weekday business hours
   - The Worker validates IRCC data before modifying repository data
   - Both JSON files are committed atomically to avoid partial updates
   - Cloudflare Workers Logs record structured success and failure events

## 📦 Tech Stack

- Hono - Lightweight web framework
- Cloudflare Workers - Edge computing platform
- pnpm - Package manager
- Rollup - Module bundler
- GitHub Actions - pull request build checks only

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🙏 Acknowledgments

- Data source: [IRCC Express Entry Draws](https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/submit-profile/rounds-invitations.html)
- Inspired by the need for easy access to Express Entry draw history
