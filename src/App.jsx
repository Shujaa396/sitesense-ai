import React, { useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, BarChart3, Check, CheckCircle2, ChevronDown, CircleHelp, Clock3, Code2, Download, ExternalLink, Gauge, Globe2, LayoutDashboard, Lightbulb, LoaderCircle, LockKeyhole, Menu, Search, ShieldCheck, Sparkles, Target, WandSparkles, X, Zap } from 'lucide-react';

const categories = [
  { key: 'performance', label: 'Performance', icon: Gauge, color: 'blue' },
  { key: 'seo', label: 'SEO', icon: Search, color: 'violet' },
  { key: 'accessibility', label: 'Accessibility', icon: ShieldCheck, color: 'green' },
  { key: 'best-practices', label: 'Best practices', icon: BadgeCheck, color: 'amber' },
];
const demo = {
  url: 'https://example.com',
  title: 'Example Domain',
  scores: { performance: 96, seo: 92, accessibility: 88, 'best-practices': 100 },
  metrics: [
    { label: 'First Contentful Paint', value: '0.8 s', status: 'good' },
    { label: 'Largest Contentful Paint', value: '1.2 s', status: 'good' },
    { label: 'Total Blocking Time', value: '40 ms', status: 'good' },
    { label: 'Cumulative Layout Shift', value: '0.01', status: 'good' },
  ],
  issues: [
    { category: 'accessibility', severity: 'warning', title: 'Some images may be missing alternative text', detail: 'Add concise, descriptive alt text to meaningful images so assistive technologies can communicate their purpose.', fix: 'Review image elements and add meaningful alt attributes.' },
    { category: 'seo', severity: 'warning', title: 'Improve the page description', detail: 'A clear meta description can help searchers understand the page before opening it.', fix: 'Write a unique description that accurately summarizes the page.' },
    { category: 'performance', severity: 'info', title: 'Keep an eye on image payload size', detail: 'Modern image formats and responsive sizing help keep pages fast on mobile connections.', fix: 'Serve appropriately sized WebP or AVIF images.' },
  ],
  recommendations: ['Prioritize meaningful alt text on content images.', 'Write a unique meta description for the page.', 'Keep images responsive and use modern formats.'],
  source: 'sample',
};
const scoreColor = (n) => n >= 90 ? 'good' : n >= 50 ? 'mid' : 'poor';
function ScoreRing({ score, size = 116 }) {
  const color = scoreColor(score);
  return <div className={`score-ring ${color}`} style={{ '--score': score, '--ring-size': size + 'px' }}><div className="ring-inner"><strong>{score}</strong><span>/ 100</span></div></div>;
}
function App() {
  const [url, setUrl] = useState('');
  const [strategy, setStrategy] = useState('mobile');
  const [result, setResult] = useState(null);
  const [active, setActive] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [showSample, setShowSample] = useState(false);
  const [history, setHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sitesense-audit-history') || '[]'); }
    catch { return []; }
  });
  const [showHistory, setShowHistory] = useState(false);
  const [comparison, setComparison] = useState(null);
  const overall = useMemo(() => result ? Math.round(Object.values(result.scores).reduce((a,b)=>a+b,0) / 4) : 0, [result]);
  const issues = result?.issues || [];
  const visibleIssues = active === 'overview' ? issues : issues.filter(i => i.category === active);
  async function runAudit(e) {
    e?.preventDefault();
    if (!url.trim()) { setError('Enter a website URL to begin.'); return; }
    setLoading(true); setError(''); setResult(null); setActive('overview');
    try {
      const response = await fetch('/api/audit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: url.trim(), strategy }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'The audit could not be completed.');
      setResult(data);
      const previous = history.find(item => item.url === data.url && item.strategy === strategy);
      setComparison(previous || null);
      const saved = { ...data, savedAt: new Date().toISOString() };
      setHistory(current => {
        const next = [saved, ...current.filter(item => !(item.url === data.url && item.strategy === strategy))].slice(0, 8);
        try { localStorage.setItem('sitesense-audit-history', JSON.stringify(next)); } catch {}
        return next;
      });
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally { setLoading(false); }
  }
  function loadSample() { setUrl('https://example.com'); setResult(demo); setComparison(null); setActive('overview'); setError(''); setShowSample(false); }
  function openHistoryItem(item) {
    setResult(item); setUrl(item.url); setStrategy(item.strategy || 'mobile');
    setComparison(null); setActive('overview'); setError(''); setShowHistory(false);
  }
  function clearHistory() {
    setHistory([]);
    try { localStorage.removeItem('sitesense-audit-history'); } catch {}
  }
  function downloadReport() {
    if (!result) return;
    const lines = [
      'SITESENSE AI — WEBSITE AUDIT REPORT', '===================================', '',
      'Website: ' + result.url, 'Page: ' + (result.title || 'Unknown'), 'Strategy: ' + (result.strategy || 'mobile'), 'Overall score: ' + overall + '/100', '',
      'CATEGORY SCORES', ...categories.map(c => c.label + ': ' + result.scores[c.key] + '/100'), '',
      'ISSUES', ...issues.map((i,n) => (n+1)+'. ['+i.severity.toUpperCase()+'] '+i.title+'\n   '+i.detail+'\n   Suggested fix: '+i.fix), '',
      'Generated by SiteSense AI'
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'sitesense-audit-report.txt'; a.click(); URL.revokeObjectURL(a.href);
  }
  const nav = <><button className={active==='overview'?'nav-item selected':'nav-item'} onClick={()=>setActive('overview')}><LayoutDashboard size={17}/> Overview</button>{categories.map(c=><button key={c.key} className={active===c.key?'nav-item selected':'nav-item'} onClick={()=>setActive(c.key)}><c.icon size={17}/>{c.label}</button>)}</>;
  return <div className="app-shell">
    <aside className={mobileMenu?'sidebar open':'sidebar'}>
      <a className="brand" href="#" onClick={()=>{setResult(null);setActive('overview')}}><span className="brand-mark"><Activity size={21}/></span><span>site<span className="brand-accent">sense</span><small>AI WEBSITE INTELLIGENCE</small></span></a>
      <div className="side-label">WORKSPACE</div><nav>{nav}</nav>
      <div className="side-bottom"><div className="help-card"><span className="help-icon"><Lightbulb size={17}/></span><strong>Make every page count.</strong><p>Turn technical signals into clear next steps.</p><button onClick={()=>setShowSample(true)}>Explore sample report <ArrowUpRight size={14}/></button></div><div className="profile"><div className="avatar">S</div><div><strong>SiteSense workspace</strong><span>Free plan</span></div><ChevronDown size={16}/></div></div>
    </aside>
    {mobileMenu && <button className="mobile-scrim" onClick={()=>setMobileMenu(false)} aria-label="Close menu"/>}
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileMenu(!mobileMenu)}><Menu size={20}/></button><div className="crumb">Workspace <span>/</span> <b>Website audit</b></div><div className="top-actions"><span className="status-pill"><span/> Systems operational</span><button className="icon-button" title="Help"><CircleHelp size={18}/></button><div className="top-avatar">S</div></div></header>
      <div className="content">
        <div className="page-heading"><div><div className="eyebrow"><Sparkles size={14}/> YOUR WEBSITE, DECODED</div><h1>Website audit</h1><p>Understand what's working, what isn't, and what to improve next.</p></div><div className="heading-badge"><ShieldCheck size={16}/> Independent analysis</div></div>
        <section className="audit-panel">
          <div className="audit-copy"><div className="panel-icon"><WandSparkles size={20}/></div><div><h2>Start with a URL</h2><p>Get a clear picture of your website's health in a few moments.</p></div><div className="strategy-picker" role="group" aria-label="Audit device"><button type="button" className={strategy==='mobile'?'active':''} onClick={()=>setStrategy('mobile')}>Mobile</button><button type="button" className={strategy==='desktop'?'active':''} onClick={()=>setStrategy('desktop')}>Desktop</button></div></div>
          <form className="url-form" onSubmit={runAudit}><div className="url-input-wrap"><Globe2 size={18}/><input type="url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://yourwebsite.com" aria-label="Website URL"/></div><button className="primary-button" disabled={loading}>{loading?<><LoaderCircle className="spin" size={17}/> Analysing</>:<>Analyse website <ArrowRight size={17}/></>}</button></form>
          {error && <div className="error-message"><X size={15}/>{error}</div>}
          <div className="audit-foot"><span><LockKeyhole size={13}/> Public pages only. No account access required.</span><div className="audit-foot-actions"><button onClick={() => setShowHistory(value => !value)}>Recent audits ({history.length}) <Clock3 size={13}/></button><button onClick={loadSample}>Try a sample report <ArrowUpRight size={13}/></button></div></div>
        </section>
        {showHistory && <section className="history-panel"><div className="history-heading"><div><strong>Recent audits</strong><span>Saved in this browser only · up to 8 reports</span></div>{history.length > 0 && <button onClick={clearHistory}>Clear history</button>}</div>{history.length ? <div className="history-list">{history.map((item,index) => <button className="history-item" key={item.url + item.strategy + index} onClick={() => openHistoryItem(item)}><span className="history-item-main"><strong>{item.title || item.url}</strong><small>{item.url} · {(item.strategy || 'mobile').toUpperCase()} · {item.savedAt ? new Date(item.savedAt).toLocaleString() : 'Saved report'}</small></span><span className="history-score">{Math.round(Object.values(item.scores || {}).reduce((sum,value) => sum + value, 0) / 4)}<small>/100</small></span><ArrowUpRight size={15}/></button>)}</div> : <p className="history-empty">Your completed audits will appear here.</p>}</section>}
        {loading && <section className="loading-panel"><div className="loader-orbit"><LoaderCircle className="spin" size={28}/></div><h3>Reading your website signals</h3><p>Checking performance, search readiness, accessibility and best practices.</p><div className="loading-track"><span/></div></section>}
        {!result && !loading && <section className="empty-state"><div className="empty-illustration"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="empty-core"><Activity size={31}/></div><span className="float-chip chip-a"><Gauge size={15}/></span><span className="float-chip chip-b"><Search size={15}/></span><span className="float-chip chip-c"><ShieldCheck size={15}/></span></div><h2>Your next website breakthrough starts here.</h2><p>Run your first audit to see a practical breakdown of your site's technical health.</p><div className="empty-points"><span><CheckCircle2 size={15}/> Four audit categories</span><span><CheckCircle2 size={15}/> Prioritised findings</span><span><CheckCircle2 size={15}/> Actionable next steps</span></div></section>}
        {result && <div className="results">
          <div className="results-top"><div><div className="result-label"><span className="live-dot"/> AUDIT COMPLETE <span className="dot-sep">·</span> {(result.strategy || 'mobile').toUpperCase()} <span className="dot-sep">·</span> {result.source==='sample'?'SAMPLE DATA':'PAGESPEED INSIGHTS'}</div><h2>{result.title || 'Website overview'}</h2><a href={result.url} target="_blank" rel="noreferrer">{result.url} <ExternalLink size={13}/></a></div><button className="secondary-button" onClick={downloadReport}><Download size={16}/> Export report</button></div>
          <div className="overview-grid"><section className="overall-card"><div className="card-overline">OVERALL HEALTH <span className="info-dot">i</span></div><div className="overall-main"><ScoreRing score={overall} size={128}/><div><strong className="health-title">{overall>=90?'Looking healthy':overall>=70?'Good foundation':overall>=50?'Room to improve':'Needs attention'}</strong><p>Average score across four audit categories.</p><span className="trend"><ArrowUpRight size={14}/> Your improvement roadmap</span></div></div><div className="overall-bottom"><span>Audit target</span><strong>{result.url.replace(/^https?:\/\//,'').replace(/\/$/,'')}</strong></div></section>
            <section className="category-card"><div className="card-overline">CATEGORY SCORES <span className="muted-small">Out of 100</span></div><div className="category-list">{categories.map(c=><button key={c.key} className="category-row" onClick={()=>setActive(c.key)}><span className={'category-icon '+c.color}><c.icon size={17}/></span><span className="category-name">{c.label}</span><span className="mini-track"><i style={{width:result.scores[c.key]+'%'}}/></span><strong>{result.scores[c.key]}</strong><ArrowUpRight size={14} className="row-arrow"/></button>)}</div></section></div>
          {comparison && <section className="comparison-panel"><div className="comparison-heading"><div><strong>Progress since your previous audit</strong><span>Compared with {new Date(comparison.fetchedAt || comparison.savedAt || Date.now()).toLocaleDateString()} · same device strategy</span></div><button onClick={() => setComparison(null)} aria-label="Dismiss comparison"><X size={16}/></button></div><div className="comparison-grid">{categories.map(category => { const delta = (result.scores[category.key] || 0) - (comparison.scores?.[category.key] || 0); return <div className="comparison-stat" key={category.key}><span>{category.label}</span><strong className={delta > 0 ? 'improved' : delta < 0 ? 'declined' : ''}>{delta > 0 ? '+' : ''}{delta}</strong><small>points</small></div>; })}</div></section>}
          {result.metrics?.length>0 && <section className="metrics-panel"><div className="card-overline">CORE WEB VITALS & PERFORMANCE <span className="muted-small">{(result.strategy || 'mobile').toUpperCase()} audit</span></div><div className="metrics-grid">{result.metrics.map((m,i)=><div className="metric-tile" key={i}><span>{m.label}</span><strong>{m.value}</strong><em className={m.status}>{m.status==='good'?'Good':m.status==='mid'?'Needs work':'Poor'}</em></div>)}</div></section>}
          {result.recommendations?.length>0 && <section className="recommendations-panel"><div className="recommendation-heading"><span className="recommendation-spark"><Sparkles size={16}/></span><div><strong>Improvement roadmap</strong><span>{result.aiEnhanced?'AI-prioritised recommendations':'Suggested next steps'}</span></div></div><ol>{result.recommendations.map((item,i)=><li key={i}><span>{i+1}</span>{item}</li>)}</ol></section>}
          <div className="section-heading"><div><h3>{active==='overview'?'Key findings':categories.find(c=>c.key===active)?.label+' findings'}</h3><p>{visibleIssues.length} items to review, sorted by priority.</p></div><button className="filter-button" onClick={()=>setActive(active==='overview'?'performance':'overview')}>{active==='overview'?'Performance only':'Show all findings'} <ChevronDown size={15}/></button></div>
          <div className="findings-list">{visibleIssues.length?visibleIssues.map((item,i)=><article className="finding" key={i}><div className={'severity-mark '+item.severity}>{item.severity==='warning'?<Target size={17}/>:item.severity==='critical'?<X size={17}/>:<Lightbulb size={17}/>}</div><div className="finding-content"><div className="finding-meta"><span className={'severity-tag '+item.severity}>{item.severity}</span><span>{categories.find(c=>c.key===item.category)?.label || item.category}</span></div><h4>{item.title}</h4><p>{item.detail}</p><div className="fix-line"><Check size={15}/><span>{item.fix}</span></div></div><ArrowUpRight size={17} className="finding-arrow"/></article>):<div className="no-findings"><CheckCircle2 size={22}/> No findings in this category. Nice work!</div>}</div>
          <section className="next-steps"><div className="next-icon"><Sparkles size={19}/></div><div><span className="eyebrow">YOUR NEXT MOVE</span><h3>Make progress, one improvement at a time.</h3><p>Start with the warnings above, then run another audit to measure the difference.</p></div><button onClick={()=>{setResult(null);setUrl('')}}>New audit <ArrowRight size={16}/></button></section>
          <p className="disclaimer">Scores and findings are based on Google PageSpeed Insights Lighthouse audits. Recommendations are automated and should be reviewed in the context of your website.</p>
        </div>}
        <footer><span>© 2026 SiteSense AI</span><span>Built for a better web <span className="footer-heart">✳</span></span><a href="https://pagespeed.web.dev/" target="_blank" rel="noreferrer">Powered by PageSpeed Insights <ExternalLink size={12}/></a></footer>
      </div>
    </main>
    {showSample && <div className="modal-backdrop" onClick={()=>setShowSample(false)}><div className="sample-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setShowSample(false)}><X size={18}/></button><div className="panel-icon"><BarChart3 size={20}/></div><h2>See SiteSense in action</h2><p>Explore a sample audit report with category scores, findings and practical recommendations. Sample data is illustrative, not a live audit.</p><button className="primary-button" onClick={loadSample}>Open sample report <ArrowRight size={16}/></button></div></div>}
  </div>;
}
export default App;