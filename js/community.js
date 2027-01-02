(()=>{
'use strict';
const $=id=>document.getElementById(id);
const METRICS={};
let currentRange='30d',showUsers=true,showBots=true,request=0,staff=false,rows=[],filter='all',visible=6;
const format=new Intl.NumberFormat('en-US');
const date=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const fullDate=new Intl.DateTimeFormat('en-US',{dateStyle:'long'});
const labels={features:'Features',design:'Design',fixes:'Fixes'};
const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
function trend(id,current,previous){
  const el=$(id);el.hidden=previous==null||Number(previous)===0;
  if(!el.hidden){const p=(Number(current)-Number(previous))/Number(previous)*100;el.textContent=(p>0?'+':'')+p.toFixed(1)+'%';}
}
function spark(values){
  const max=Math.max(1,...values),points=values.map((v,i)=>((values.length===1?.5:i/(values.length-1))*96).toFixed(1)+','+(25-v/max*22).toFixed(1)).join(' ');
  $('sparkUsers').innerHTML='<polyline points="'+points+'" fill="none" stroke="#ff8fbe" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
}
async function loadStats(range){
  const token=++request;
  $('chartSubtitle').textContent='Loading statistics…';
  try{
    const d=await RT.communityGrowth(range);if(token!==request)return;
    const series=d.series||[];
    METRICS[range]={labels:series.map(x=>date.format(new Date(x.date+'T00:00:00Z'))),userSeries:series.map(x=>Number(x.users)),botSeries:series.map(x=>Number(x.bots))};
    const set=(id,v)=>$(id).textContent=format.format(Number(v));
    set('kpiUsersValue',d.users);set('kpiBotsValue',d.bots);set('kpiUpdatesValue',d.updates);set('kpiOnlineNow',d.members);
    trend('kpiUsersTrend',d.users,d.users_prev);trend('kpiBotsTrend',d.bots,d.bots_prev);
    const total=Number(d.bots),pct=total?Math.round(Number(d.public_bots)/total*100):0;
    $('kpiPublicPct').textContent=total?pct+'%':'—';
    $('kpiPrivatePct').textContent=total?(100-pct)+'%':'—';
    $('kpiPublicBar').style.width=pct+'%';$('kpiPrivateBar').style.width=(total?100-pct:0)+'%';
    $('kpiLatestVersion').hidden=!d.latest_version;
    $('kpiLatestVersion').textContent=d.latest_version||'';
    $('kpiUpdatesPeriod').textContent=range==='all'?'Published since launch':range==='7d'?'Published in the last 7 days':'Published in the last 30 days';
    $('chartSubtitle').textContent=range==='all'?'New members and created bots since launch':range==='7d'?'New members and created bots over the last 7 days':'New members and created bots over the last 30 days';
    $('lastSyncedLabel').textContent=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit'}).format(new Date());
    spark(METRICS[range].userSeries);if(series.length)renderChart(range);
  }catch{if(token===request){$('chartSubtitle').textContent='Statistics are temporarily unavailable.';for(const id of ['kpiUsersValue','kpiBotsValue','kpiUpdatesValue','kpiOnlineNow','kpiPublicPct','kpiPrivatePct','lastSyncedLabel'])$(id).textContent='—';for(const id of ['kpiUsersTrend','kpiBotsTrend','kpiLatestVersion'])$(id).hidden=true;$('kpiPublicBar').style.width='0%';$('kpiPrivateBar').style.width='0%';$('growthChart').replaceChildren();$('sparkUsers').replaceChildren();}}
}
      function renderChart(rangeKey) {
        const d = METRICS[rangeKey];
        const svg = document.getElementById('growthChart');
        const tooltip = document.getElementById('chartTooltip');
        const container = document.getElementById('chartContainer');
        const W = 760;
        const H = 260;
        const pad = { top: 20, right: 20, bottom: 34, left: 48 };
        const plotW = W - pad.left - pad.right;
        const plotH = H - pad.top - pad.bottom;

        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

        const activeValues = [];
        if (showUsers) activeValues.push(...d.userSeries);
        if (showBots) activeValues.push(...d.botSeries);
        const maxVal = Math.max(4, Math.ceil((Math.max(0,...activeValues)*1.12)/4)*4);

        const xAt = (i) => pad.left + (d.labels.length===1 ? .5 : i / (d.labels.length - 1)) * plotW;
        const yAt = (v) => pad.top + plotH - (v / maxVal) * plotH;

        const makePath = (series) =>
          series.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`).join(' ');

        const makeArea = (series) =>
          `${makePath(series)} L ${xAt(series.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

        let html = `
          <defs>
            <linearGradient id="usersGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#ff8fbe" stop-opacity="0.30"/>
              <stop offset="100%" stop-color="#ff8fbe" stop-opacity="0.01"/>
            </linearGradient>
            <linearGradient id="botsGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#39ff9e" stop-opacity="0.24"/>
              <stop offset="100%" stop-color="#39ff9e" stop-opacity="0.01"/>
            </linearGradient>
          </defs>
        `;

        // Horizontal grid lines + y labels
        for (let i = 0; i <= 4; i++) {
          const val = Math.round((maxVal / 4) * i);
          const y = yAt(val);
          html += `
            <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="rgba(247,214,230,0.12)" stroke-dasharray="4 4"/>
            <text x="${pad.left - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="rgba(201,177,189,0.55)">${val >= 1000 ? (val / 1000).toFixed(1) + 'k' : val}</text>
          `;
        }

        // X labels
        d.labels.forEach((lbl, i) => {
          html += `<text x="${xAt(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="rgba(201,177,189,0.6)">${lbl}</text>`;
        });

        // Areas & lines
        if (showUsers) {
          html += `<path d="${makeArea(d.userSeries)}" fill="url(#usersGrad)" />`;
          html += `<path d="${makePath(d.userSeries)}" fill="none" stroke="#ff8fbe" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
        }
        if (showBots) {
          html += `<path d="${makeArea(d.botSeries)}" fill="url(#botsGrad)" />`;
          html += `<path d="${makePath(d.botSeries)}" fill="none" stroke="#39ff9e" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`;
        }

        // Hover guide line
        html += `<line id="hoverGuide" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotH}" stroke="rgba(255,143,190,0.4)" stroke-width="1" stroke-dasharray="3 3" opacity="0"/>`;

        // Points & interactive hit columns
        d.labels.forEach((lbl, i) => {
          const x = xAt(i);
          if (showUsers) {
            html += `<circle cx="${x}" cy="${yAt(d.userSeries[i])}" r="4" fill="#080f0d" stroke="#ff8fbe" stroke-width="2.2"/>`;
          }
          if (showBots) {
            html += `<circle cx="${x}" cy="${yAt(d.botSeries[i])}" r="4" fill="#080f0d" stroke="#39ff9e" stroke-width="2.2"/>`;
          }
          const colW = plotW / Math.max(1,d.labels.length - 1);
          html += `<rect data-idx="${i}" x="${x - colW / 2}" y="${pad.top}" width="${colW}" height="${plotH}" fill="transparent" class="cursor-pointer"/>`;
        });

        svg.innerHTML = html;

        const guide = svg.querySelector('#hoverGuide');
        svg.querySelectorAll('rect[data-idx]').forEach((rect) => {
          rect.addEventListener('mouseenter', () => {
            const idx = Number(rect.getAttribute('data-idx'));
            const x = xAt(idx);
            guide.setAttribute('x1', x);
            guide.setAttribute('x2', x);
            guide.setAttribute('opacity', '1');

            const pctX = (x / W) * 100;
            tooltip.style.left = `${Math.min(Math.max(pctX, 14), 86)}%`;
            tooltip.style.top = `24%`;
            tooltip.innerHTML = `
              <div class="text-[11px] font-bold text-white mb-1">${d.labels[idx]}</div>
              ${showUsers ? `<div class="flex items-center justify-between gap-4 text-xs text-emerald-100/85"><span class="inline-flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-[#ff8fbe]"></span>Members</span><strong class="text-white">${d.userSeries[idx].toLocaleString()}</strong></div>` : ''}
              ${showBots ? `<div class="flex items-center justify-between gap-4 text-xs text-emerald-100/85 mt-0.5"><span class="inline-flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-[#39ff9e]"></span>Bots</span><strong class="text-white">${d.botSeries[idx].toLocaleString()}</strong></div>` : ''}
            `;
            tooltip.classList.add('visible');
          });
        });

        container.onmouseleave = () => {
          guide.setAttribute('opacity', '0');
          tooltip.classList.remove('visible');
        };
      }


const roseMarkup="<svg class=\"h-4 w-4 text-[#ff8fbe]\" viewBox=\"0 0 100 100\" fill=\"currentColor\" fill-rule=\"evenodd\" aria-hidden=\"true\"><path d=\"M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5Z\"/></svg>";
const badgeClass=cat=>cat==='design'?'border-[#39ff9e]/30 bg-[#39ff9e]/12 text-[#39ff9e]':cat==='fixes'?'border-[#f7d6e6]/30 bg-[#f7d6e6]/12 text-[#f7d6e6]':'border-[#ff8fbe]/30 bg-[#ff8fbe]/12 text-[#ff8fbe]';
function makeCard(row){
  const article=node('article','rt-card rt-post-card p-5 flex flex-col gap-3.5');
  const top=node('div','flex flex-wrap items-center justify-between gap-2'),badges=node('div','flex items-center gap-2');
  if(row.version)badges.append(node('span','inline-flex rounded-full border border-[#ff8fbe]/35 bg-[#ff8fbe]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#ffb1d0]',row.version));
  badges.append(node('span','inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold '+badgeClass(row.category),labels[row.category]||'Features'));
  const time=node('time','text-xs text-emerald-100/55',fullDate.format(new Date(row.created_at)));time.dateTime=row.created_at;top.append(badges,time);
  const author=node('div','flex items-center gap-2.5'),icon=node('span','flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#ff8fbe]/28 bg-[#10281f]');icon.innerHTML=roseMarkup;
  const by=node('div','min-w-0');by.append(node('div','text-xs font-semibold text-white truncate','Rosethorn Team'),node('div','text-[11px] text-emerald-100/50','Official release note'));author.append(icon,by);
  const content=node('div'),title=node('h3','rt-font-slab text-lg font-bold text-white leading-snug mb-1.5',row.title),body=node('p','community-news-body text-sm leading-relaxed text-emerald-100/80',row.body);content.append(title,body);
  article.append(top,author,content);
  if(row.body.length>280||row.body.split('\n').length>5){
    body.classList.add('is-collapsed');const bottom=node('div','mt-auto flex items-center justify-between gap-2 border-t border-white/8 pt-3'),read=node('button','text-xs font-semibold text-[#ff8fbe] hover:text-[#ff5da8] transition cursor-pointer','Read more →');read.type='button';read.setAttribute('aria-expanded','false');
    read.onclick=()=>{const collapsed=body.classList.toggle('is-collapsed');read.textContent=collapsed?'Read more →':'Show less ↑';read.setAttribute('aria-expanded',String(!collapsed));};bottom.append(read);article.append(bottom);
  }
  return article;
}
function renderNews(){
  const q=$('updatesSearch').value.trim().toLowerCase();
  const list=rows.filter(r=>(filter==='all'||r.category===filter)&&(!q||[r.title,r.body,r.version,labels[r.category]].join(' ').toLowerCase().includes(q)));
  $('updatesFeed').replaceChildren(...list.slice(0,visible).map(makeCard));
  $('updatesEmpty').hidden=list.length>0;
  $('updatesEmpty').textContent=rows.length?'No site updates match your current filter or search query.':'No site updates have been published yet.';
  $('loadMoreBtn').hidden=visible>=list.length;
}
async function loadNews(){try{rows=await RT.communityNewsAll();renderNews();}catch{$('updatesEmpty').hidden=false;$('updatesEmpty').textContent='Could not load updates. Please refresh the page.';}}
for(const b of document.querySelectorAll('[data-range]'))b.onclick=()=>{currentRange=b.dataset.range;for(const x of document.querySelectorAll('[data-range]')){x.classList.toggle('active',x===b);x.setAttribute('aria-selected',String(x===b));}loadStats(currentRange)};
for(const b of document.querySelectorAll('[data-filter]'))b.onclick=()=>{filter=b.dataset.filter;visible=6;for(const x of document.querySelectorAll('[data-filter]'))x.classList.toggle('active',x===b);renderNews()};
$('toggleUsersSeries').onclick=()=>{showUsers=!showUsers;$('toggleUsersSeries').dataset.active=String(showUsers);if(METRICS[currentRange])renderChart(currentRange)};
$('toggleBotsSeries').onclick=()=>{showBots=!showBots;$('toggleBotsSeries').dataset.active=String(showBots);if(METRICS[currentRange])renderChart(currentRange)};
$('updatesSearch').oninput=()=>{visible=6;renderNews()};$('loadMoreBtn').onclick=()=>{visible+=6;renderNews()};
$('newNews').onclick=()=>{if(staff){$('newsError').textContent='';$('newsEditor').showModal();$('newsTitle').focus();}};
$('closeNews').onclick=()=>$('newsEditor').close();
$('newsForm').onsubmit=async e=>{
  e.preventDefault();if(!staff)return;
  const form=e.currentTarget,button=form.querySelector('[type=submit]');button.disabled=true;$('newsError').textContent='';
  try{await RT.publishCommunityNews($('newsTitle').value,$('newsBody').value,$('newsCategory').value,$('newsVersion').value);form.reset();$('newsEditor').close();filter='all';visible=6;for(const x of document.querySelectorAll('[data-filter]'))x.classList.toggle('active',x.dataset.filter==='all');await Promise.all([loadNews(),loadStats(currentRange)]);}
  catch{$('newsError').textContent='Could not publish news. Check the fields and your moderator access.';}finally{button.disabled=false;}
};
(async()=>{await RT.ready;await Promise.all([loadStats(currentRange),loadNews(),RT.isAdmin().then(ok=>{staff=!!ok;$('newNews').hidden=!staff;}).catch(()=>{})]);})();
})();
