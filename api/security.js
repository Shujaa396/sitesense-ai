import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';

const MAX_BODY = 64 * 1024;
const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 9000;

function isPrivateIPv4(address) {
  const p = address.split('.').map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a,b,c] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && c === 0) || (b === 0 && c === 2) || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113);
}
function isPrivateIPv6(address) {
  const value = address.toLowerCase().split('%')[0];
  if (value === '::' || value === '::1' || value.startsWith('fc') || value.startsWith('fd') ||
      value.startsWith('fe8') || value.startsWith('fe9') || value.startsWith('fea') ||
      value.startsWith('feb') || value.startsWith('ff') || value.startsWith('2001:db8')) return true;
  const mapped = value.match(/^(?:::ffff:)(\d+\.\d+\.\d+\.\d+)$/);
  return mapped ? isPrivateIPv4(mapped[1]) : false;
}
function isPublicAddress(address) {
  const family = isIP(address);
  if (family === 4) return !isPrivateIPv4(address);
  if (family === 6) return !isPrivateIPv6(address);
  return false;
}
async function resolvePublicHost(hostname) {
  const literalFamily = isIP(hostname);
  const records = literalFamily
    ? [{ address: hostname, family: literalFamily }]
    : await lookup(hostname, { all: true, verbatim: true });
  if (!records.length || records.some(record => !isPublicAddress(record.address))) {
    throw new Error('The website resolves to a non-public network address and cannot be scanned.');
  }
  return records;
}
function requestOnce(target) {
  return new Promise(async (resolve, reject) => {
    let records;
    try { records = await resolvePublicHost(target.hostname); } catch (error) { reject(error); return; }
    const transport = target.protocol === 'https:' ? https : http;
    const selected = records[0];
    const req = transport.request({
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || undefined,
      path: target.pathname + target.search,
      method: 'GET',
      headers: {
        'User-Agent': 'SiteSense-Security-Audit/1.0',
        'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Range': 'bytes=0-' + (MAX_BODY - 1),
        'Connection': 'close'
      },
      timeout: TIMEOUT_MS,
      servername: target.protocol === 'https:' ? target.hostname : undefined,
      lookup: (hostname, options, callback) => {
        if (options?.all) callback(null, records);
        else callback(null, selected.address, selected.family);
      }
    }, response => {
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        if (size >= MAX_BODY) { response.destroy(); return; }
        const part = chunk.subarray(0, MAX_BODY - size);
        chunks.push(part); size += part.length;
      });
      response.on('end', () => resolve({
        status: response.statusCode || 0,
        headers: response.headers,
        body: Buffer.concat(chunks).toString('utf8')
      }));
      response.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('The website took too long to respond.')));
    req.on('error', reject);
    req.end();
  });
}
async function safeFetch(startUrl) {
  let target = new URL(startUrl);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const response = await requestOnce(target);
    if (![301,302,303,307,308].includes(response.status)) return { ...response, finalUrl: target.toString() };
    const location = response.headers.location;
    if (!location) return { ...response, finalUrl: target.toString() };
    if (i === MAX_REDIRECTS) throw new Error('The website redirected too many times.');
    target = new URL(location, target);
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) {
      throw new Error('The website redirected to an unsupported URL.');
    }
  }
  throw new Error('Unable to complete the website request.');
}
function addFinding(findings, severity, title, detail, recommendation) {
  findings.push({ severity, title, detail, recommendation });
}
function inspectHeaders(headers, findings) {
  const hsts = headers['strict-transport-security'];
  if (!hsts) addFinding(findings, 'high', 'HTTP Strict Transport Security is missing', 'The response does not tell browsers to prefer HTTPS on future visits.', 'Enable Strict-Transport-Security with an appropriate max-age after confirming HTTPS works across the site.');
  if (!headers['content-security-policy']) addFinding(findings, 'medium', 'Content Security Policy is missing', 'No Content-Security-Policy header was detected. This reduces browser-side restrictions on loaded resources.', 'Define a Content-Security-Policy that allows only the scripts, styles, images and connections the site needs.');
  if (!headers['x-content-type-options']) addFinding(findings, 'low', 'MIME-sniffing protection is missing', 'The X-Content-Type-Options header was not present.', 'Set X-Content-Type-Options: nosniff.');
  if (!headers['referrer-policy']) addFinding(findings, 'low', 'Referrer Policy is missing', 'The response does not declare how much referrer information browsers should send.', 'Set a policy such as strict-origin-when-cross-origin.');
  if (!headers['permissions-policy']) addFinding(findings, 'low', 'Permissions Policy is missing', 'Browser features are not explicitly restricted by a Permissions-Policy header.', 'Disable browser features the site does not use, such as camera, microphone and geolocation.');
  if (!headers['x-frame-options'] && !String(headers['content-security-policy'] || '').toLowerCase().includes('frame-ancestors')) {
    addFinding(findings, 'medium', 'Clickjacking protection was not detected', 'Neither X-Frame-Options nor a CSP frame-ancestors directive was found.', 'Set frame-ancestors in Content-Security-Policy, or use X-Frame-Options as a legacy fallback.');
  }
}
function inspectCookies(headers, findings) {
  const cookies = headers['set-cookie'] || [];
  for (const cookie of (Array.isArray(cookies) ? cookies : [cookies])) {
    const name = String(cookie).split('=')[0] || 'Cookie';
    const lower = String(cookie).toLowerCase();
    const missing = [];
    if (!lower.includes('; secure')) missing.push('Secure');
    if (!lower.includes('; httponly')) missing.push('HttpOnly');
    if (!lower.includes('samesite=')) missing.push('SameSite');
    if (missing.length) addFinding(findings, 'medium', 'Cookie ' + name + ' is missing security attributes', 'A cookie was set without: ' + missing.join(', ') + '.', 'Review whether this cookie needs ' + missing.join(', ') + ' attributes. Apply them to session and authentication cookies wherever appropriate.');
  }
}
function inspectBody(body, finalUrl, findings) {
  if (new URL(finalUrl).protocol === 'https:' && /(?:src|href|action)\s*=\s*["']http:\/\//i.test(body)) {
    addFinding(findings, 'medium', 'Potential mixed-content resources detected', 'The HTML contains resource or link attributes that begin with http:// on an HTTPS page.', 'Update active resources such as scripts, stylesheets and images to HTTPS, or use relative URLs.');
  }
  if (!/rel=["'][^"']*canonical/i.test(body) && !/<link[^>]+canonical/i.test(body)) {
    addFinding(findings, 'info', 'Canonical URL was not detected in the HTML sample', 'No canonical link element was found in the portion of HTML inspected.', 'Add a canonical URL when the page has duplicate or near-duplicate URL variants.');
  }
}
function scoreFindings(findings) {
  const deductions = { critical: 25, high: 15, medium: 8, low: 3, info: 1 };
  return Math.max(0, 100 - findings.reduce((sum, finding) => sum + deductions[finding.severity], 0));
}
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  let target;
  try { target = new URL(typeof req.body?.url === 'string' ? req.body.url.trim() : ''); }
  catch { return res.status(400).json({ error: 'Enter a valid website URL.' }); }
  if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || !target.hostname) {
    return res.status(400).json({ error: 'Only public HTTP and HTTPS website URLs are supported.' });
  }
  try {
    const response = await safeFetch(target.toString());
    const findings = [];
    const finalUrl = new URL(response.finalUrl);
    if (target.protocol === 'http:' && finalUrl.protocol !== 'https:') {
      addFinding(findings, 'high', 'Website does not upgrade HTTP to HTTPS', 'The submitted HTTP address did not finish on HTTPS.', 'Redirect all HTTP traffic to HTTPS and enable HSTS after validating the HTTPS configuration.');
    }
    if (finalUrl.protocol === 'https:') inspectHeaders(response.headers, findings);
    else addFinding(findings, 'critical', 'Website is served over HTTP', 'The final page URL is not encrypted in transit.', 'Configure a valid TLS certificate and redirect all HTTP requests to HTTPS.');
    inspectCookies(response.headers, findings);
    inspectBody(response.body, response.finalUrl, findings);
    const server = response.headers.server;
    const powered = response.headers['x-powered-by'];
    if (server || powered) {
      const values = [server ? 'Server: ' + server : '', powered ? 'X-Powered-By: ' + powered : ''].filter(Boolean);
      addFinding(findings, 'low', 'Technology-identifying response headers are exposed', values.join('; ') + '.', 'Remove or minimize unnecessary server-identifying response headers where practical.');
    }
    const score = scoreFindings(findings);
    const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    findings.forEach(item => counts[item.severity]++);
    return res.status(200).json({
      url: target.toString(), finalUrl: response.finalUrl, status: response.status,
      score, grade: score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 65 ? 'C' : score >= 50 ? 'D' : 'F',
      findings, counts, scannedAt: new Date().toISOString(),
      disclaimer: 'This is a limited, passive HTTP configuration check. It is not a penetration test and does not prove that a website is secure.'
    });
  } catch (error) {
    return res.status(502).json({ error: error.message || 'The website could not be scanned safely.' });
  }
}
