const CATEGORIES = ['performance', 'seo', 'accessibility', 'best-practices'];
// Warm-instance cache: avoids repeat PageSpeed calls for the same URL/device.
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 100;
const auditCache = globalThis.__sitesenseAuditCache || (globalThis.__sitesenseAuditCache = new Map());
const inFlight = globalThis.__sitesenseAuditInFlight || (globalThis.__sitesenseAuditInFlight = new Map());

function cacheKeyFor(url, strategy) {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.hostname = parsed.hostname.toLowerCase();
  if ((parsed.protocol === 'https:' && parsed.port === '443') || (parsed.protocol === 'http:' && parsed.port === '80')) parsed.port = '';
  return strategy + ':' + parsed.toString().replace(/\/$/, '');
}
function getCached(key) {
  const entry = auditCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt >= CACHE_TTL_MS) {
    auditCache.delete(key);
    return null;
  }
  return entry;
}
function setCached(key, data) {
  auditCache.set(key, { createdAt: Date.now(), data });
  if (auditCache.size > CACHE_MAX_ENTRIES) auditCache.delete(auditCache.keys().next().value);
}
// Best-effort cache for warm serverless instances. A persistent shared cache can be
// added later with Vercel KV/Redis; this already prevents repeat calls per instance.
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 100;
const auditCache = globalThis.__sitesenseAuditCache || (globalThis.__sitesenseAuditCache = new Map());
const inFlight = globalThis.__sitesenseAuditInFlight || (globalThis.__sitesenseAuditInFlight = new Map());

function normalizedCacheKey(url, strategy) {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.hostname = parsed.hostname.toLowerCase();
  if ((parsed.protocol === 'https:' && parsed.port === '443') || (parsed.protocol === 'http:' && parsed.port === '80')) parsed.port = '';
  return strategy + ':' + parsed.toString().replace(/\\/$/, '');
}
function readCache(key) {
  const entry = auditCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
    auditCache.delete(key);
    return null;
  }
  return entry.data;
}
function writeCache(key, data) {
  auditCache.set(key, { createdAt: Date.now(), data });
  if (auditCache.size > CACHE_MAX_ENTRIES) {
    const oldestKey = auditCache.keys().next().value;
    if (oldestKey) auditCache.delete(oldestKey);
  }
}

function isPublicHttpUrl(value) {
  let parsed;
  try { parsed = new URL(value); } catch { return false; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false;
  if (host === '::1' || host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return false;
  const parts = host.split('.').map(Number);
  if (parts.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a,b] = parts;
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224) return false;
  }
  return true;
}
function scoreFor(category, audits) {
  const values = Object.values(audits).filter(a => a && a.score !== null && typeof a.score === 'number' && a.scoreDisplayMode !== 'notApplicable');
  if (!values.length) return 0;
  const total = values.reduce((sum, a) => sum + a.score, 0) / values.length;
  return Math.round(total * 100);
}
function severityFor(audit) {
  if (audit.score === 0 && audit.scoreDisplayMode !== 'informative') return 'critical';
  if (audit.score !== null && audit.score < 0.9) return 'warning';
  return 'info';
}
function makeIssues(lhr) {
  const audits = lhr.audits || {};
  const auditCategory = {};
  for (const category of CATEGORIES) {
    for (const ref of lhr.categories?.[category]?.auditRefs || []) auditCategory[ref.id] = category;
  }
  const selected = Object.values(audits).filter(a => a && a.score !== null && a.score < 0.9 && a.details?.type !== 'opportunity' ? true : a && a.score !== null && a.score < 0.9);
  return selected
    .filter(a => !['manual', 'notApplicable', 'informative'].includes(a.scoreDisplayMode))
    .sort((a,b) => (a.score ?? 1) - (b.score ?? 1))
    .slice(0, 12)
    .map(a => {
      const refs = (a.details?.items || []).slice(0, 2).map(x => x.node?.snippet || x.url || x.source || '').filter(Boolean);
      return {
        category: auditCategory[a.id] || (a.id.includes('meta-description') || a.id.includes('document-title') || a.id.includes('canonical') ? 'seo' : a.id.startsWith('aria-') || a.id.includes('image-alt') || a.id.includes('color-contrast') ? 'accessibility' : 'performance'),
        severity: severityFor(a),
        title: a.title || a.id,
        detail: (a.description || 'This audit did not pass its recommended threshold.').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1'),
        fix: a.displayValue ? 'Observed: ' + a.displayValue + '. Review this audit and apply the recommended change.' : 'Review the affected elements and apply the Lighthouse recommendation.',
        evidence: refs,
      };
    });
}
function heuristicIssues(lhr) {
  const audits = lhr.audits || {};
  return makeIssues(lhr).map(i => ({...i, category: CATEGORIES.includes(i.category) ? i.category : 'performance'}));
}
async function addGeminiRecommendations(url, issues) {
  if (!process.env.GEMINI_API_KEY || !issues.length) return null;
  const prompt = 'You are a senior web quality consultant. Based on these verified Lighthouse findings, write 3 concise, specific, prioritized recommendations for the website ' + url + '. Do not invent findings. Return only a JSON array of strings. Findings: ' + JSON.stringify(issues.slice(0,8).map(i=>({title:i.title,detail:i.detail,fix:i.fix})));
  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + encodeURIComponent(process.env.GEMINI_API_KEY), {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.3,responseMimeType:'application/json'}}),
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) return null;
    const data = await response.json();
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.filter(x=>typeof x==='string').slice(0,5) : null;
  } catch { return null; }
}
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const value = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const strategy = req.body?.strategy === 'desktop' ? 'desktop' : 'mobile';
  if (!isPublicHttpUrl(value)) {
    return res.status(400).json({ error: 'Enter a valid public website URL beginning with https:// or http://.' });
  }

  const key = cacheKeyFor(value, strategy);
  const cached = getCached(key);
  if (cached) {
    return res.status(200).json({
      ...cached.data,
      cache: { hit: true, ageSeconds: Math.floor((Date.now() - cached.createdAt) / 1000) }
    });
  }

  if (inFlight.has(key)) {
    try {
      const report = await inFlight.get(key);
      return res.status(200).json({ ...report, cache: { hit: false, shared: true } });
    } catch (error) {
      return res.status(error.status || 502).json({ error: error.publicMessage || 'The audit could not be completed.' });
    }
  }

  const auditPromise = (async () => {
    try {
      const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
      endpoint.searchParams.set('url', value);
      endpoint.searchParams.set('strategy', strategy);
      for (const category of CATEGORIES) endpoint.searchParams.append('category', category);
      if (process.env.PAGESPEED_API_KEY) endpoint.searchParams.set('key', process.env.PAGESPEED_API_KEY);

      const response = await fetch(endpoint, { signal: AbortSignal.timeout(55000) });
      const payload = await response.json();

      if (!response.ok) {
        const googleMessage = payload.error?.message || '';
        const quotaExceeded = response.status === 429 || /quota|daily limit|rate limit/i.test(googleMessage);
        const error = new Error(quotaExceeded
          ? 'Google PageSpeed daily quota has been reached. SiteSense is protecting your quota. Try again after the quota resets, or increase the PageSpeed API quota in Google Cloud.'
          : (googleMessage || 'Google PageSpeed Insights could not analyse this URL.'));
        error.status = quotaExceeded ? 429 : 502;
        error.publicMessage = error.message;
        throw error;
      }

      const lhr = payload.lighthouseResult;
      if (!lhr) {
        const error = new Error('The audit service returned no Lighthouse report.');
        error.status = 502;
        error.publicMessage = error.message;
        throw error;
      }

      const categoryData = lhr.categories || {};
      const scores = {
        performance: Math.round((categoryData.performance?.score ?? 0) * 100),
        seo: Math.round((categoryData.seo?.score ?? 0) * 100),
        accessibility: Math.round((categoryData.accessibility?.score ?? 0) * 100),
        'best-practices': Math.round((categoryData['best-practices']?.score ?? 0) * 100),
      };
      const issues = heuristicIssues(lhr);
      const ai = await addGeminiRecommendations(value, issues);
      const metrics = ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index']
        .map(id => {
          const audit = lhr.audits?.[id];
          return audit ? {
            label: audit.title,
            value: audit.displayValue || '—',
            status: audit.score >= 0.9 ? 'good' : audit.score >= 0.5 ? 'mid' : 'poor'
          } : null;
        })
        .filter(Boolean);
      const report = {
        url: value,
        title: lhr.requestedUrl || value,
        scores,
        issues,
        metrics,
        recommendations: ai || issues.slice(0, 5).map(issue => issue.fix),
        source: 'pagespeed-insights',
        strategy,
        fetchedAt: new Date().toISOString(),
        aiEnhanced: Boolean(ai),
        lighthouseVersion: lhr.lighthouseVersion
      };

      setCached(key, report);
      return report;
    } catch (error) {
      if (error.status) throw error;
      const timeout = error.name === 'TimeoutError';
      const wrapped = new Error(timeout
        ? 'The audit timed out. Try again in a moment.'
        : 'Unable to reach the audit service. Please check the URL and try again.');
      wrapped.status = timeout ? 504 : 502;
      wrapped.publicMessage = wrapped.message;
      throw wrapped;
    }
  })();

  inFlight.set(key, auditPromise);
  try {
    const report = await auditPromise;
    return res.status(200).json({ ...report, cache: { hit: false } });
  } catch (error) {
    return res.status(error.status || 502).json({
      error: error.publicMessage || 'The audit could not be completed.',
      code: error.status === 429 ? 'PAGESPEED_QUOTA_EXCEEDED' : 'AUDIT_FAILED'
    });
  } finally {
    inFlight.delete(key);
  }
}
