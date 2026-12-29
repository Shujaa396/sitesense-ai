# SiteSense AI

An AI-assisted website audit dashboard for performance, SEO, accessibility, and best practices.

## Stack
- React + Vite
- Vercel serverless API
- Google PageSpeed Insights API (mobile and desktop strategies)
- Optional Gemini API for AI-generated recommendations

## Features
- Mobile and desktop Lighthouse audits
- Performance, SEO, accessibility, and best-practice scores
- Core Web Vitals and prioritized findings
- Optional Gemini-generated recommendations grounded in audit findings
- Downloadable text reports

## Development

```bash
npm install
npm run dev
```

## Environment variables

Copy `.env.example` to `.env` and add `GEMINI_API_KEY` for AI-written recommendations. PageSpeed Insights works without a key at a lower quota; set `PAGESPEED_API_KEY` for a dedicated quota.

## Deploy

Import this repository into Vercel. Framework preset: Vite. Build command: `npm run build`; output directory: `dist`.

## License

Released under the [MIT License](LICENSE).
