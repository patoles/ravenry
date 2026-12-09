// The launch page's product pictures, demo content only. <div data-rv="ask"></div> etc.
// Each picture has a fixed size and is scaled to the width of its box.
(function () {
  const RAVEN = '<path d="M95 34 C89 28 82 24 75 23 C66 21 58 24 54 30 C50 36 46 40 40 46 C32 54 24 64 18 74 L6 92 L20 94 L28 84 C36 80 48 78 56 76 C68 72 76 62 76 52 C76 46 74 43 78 40 C84 37 90 36 95 34 Z" fill="currentColor"/><path d="M50 74 h5 v12 h-5 Z M60 72 h5 v14 h-5 Z M34 85 H86 a3 3 0 0 1 0 6 H34 a3 3 0 0 1 0 -6 Z" fill="currentColor"/>';
  const mark = (size, eye = '#0A84FF') => `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(4.77 -2.10) scale(0.8954)">${RAVEN}<circle cx="65" cy="32" r="6.5" fill="${eye}"/></g></svg>`;
  window.RVMARK = mark;
  const ring = '<i class="rv-ring"></i>';
  const askIc = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="2.5" width="12" height="9" rx="2"/><path d="M5 14l2-2.5M5.5 6h5M5.5 8.5h3"/></svg>';
  const runIc = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M4.5 6.5l2 1.5-2 1.5M8 10h3"/></svg>';
  const keyIc = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="5" cy="11" r="3"/><path d="M7.2 8.8L13 3M11 5l2 2"/></svg>';
  const picIc = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M2 11l4-4 3 3 2-2 3 3"/></svg>';
  const touch = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 6.5a4 4 0 0 1 8 0v2M6 7a2 2 0 0 1 4 0v3M8 7.5v4.5M3.5 9.5v1M12 10.5c0 1.5-.5 2.5-1 3.5M5.5 10c0 2 .5 3 1 4"/></svg>';
  const boat = (tilt, hull) => `<svg viewBox="0 0 120 80"><rect width="120" height="80" fill="#D7E6F2"/><path d="M0 58 Q30 ${50 - tilt} 60 58 T120 58 V80 H0Z" fill="#6FA3CF"/><g transform="rotate(${tilt} 60 52)"><path d="M34 50 H86 L78 62 H42Z" fill="${hull}"/><path d="M60 22 V50 M60 24 L80 46 H60" stroke="#333" stroke-width="1.5" fill="#fff"/></g></svg>`;
  const nav = (n, extra = '') => `<div><svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="7" cy="7" r="5"/></svg>${n}${extra}</div>`;

  const sidebar = (o = {}) => `
    <div class="rv-side">
      <div class="rv-lights"><i></i><i></i><i></i></div>
      <div class="rv-brand">${mark(18)}Ravenry<span class="plus">+</span></div>
      <div class="rv-tri"><i></i><i></i><i></i></div>
      <div class="rv-sec you"><div class="rv-sh">${ring}Needs you<span class="rv-cnt">2</span></div>
        <div class="rv-proj">paper-boat<span>12:12</span></div>
        <div class="rv-row on"><div class="rv-r1"><i class="rv-dot you"></i>Tilting the hull<span class="rv-tag">Claude</span><span class="rv-pct hot">59%</span></div><div class="rv-r2">Tilt the hull with the slope too, or keep it level?</div></div>
        <div class="rv-proj">garden-planner<span>12:10</span></div>
        <div class="rv-row"><div class="rv-r1"><i class="rv-dot you"></i>Planting reminders<span class="rv-tag">Claude</span><span class="rv-pct">31%</span></div><div class="rv-r2">Run npm test and commit the reminders?</div></div>
      </div>
      <div class="rv-sec work"><div class="rv-sh">${ring}Working<span class="rv-cnt">2</span></div>
        <div class="rv-proj">notes-app<span>now</span></div>
        <div class="rv-row"><div class="rv-r1"><i class="rv-dot work"></i>Sync settings<span class="rv-tag">Codex</span><span class="rv-pct">12%</span></div></div>
        <div class="rv-proj">recipe-box<em><svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" style="vertical-align:-1px;margin-right:3px"><rect x="1.5" y="1.5" width="9" height="4" rx="1"/><rect x="1.5" y="6.5" width="9" height="4" rx="1"/><circle cx="3.6" cy="3.5" r=".5" fill="currentColor"/><circle cx="3.6" cy="8.5" r=".5" fill="currentColor"/></svg>studio</em><span>now</span></div>
        <div class="rv-row"><div class="rv-r1"><i class="rv-dot work"></i>Old recipe import<span class="rv-tag">Claude</span><span class="rv-pct">40%</span></div></div>
      </div>
      <div class="rv-sec idle"><div class="rv-sh">${ring}Idle<span class="rv-cnt">3</span></div></div>
      ${o.nav === false ? '' : `<div class="rv-nav">${nav('Objectives')}${nav('Plans', '<b>1 running</b>')}${nav('Ideas')}${nav('Rules')}${nav('Ship')}${nav('Decisions')}</div>
      <div class="rv-foot"><i></i><i></i><i></i><i></i><span>Claude 2.8 GB</span></div>`}
    </div>`;

  const askCard = (o = {}) => `
    <div class="rv-card">
      <div class="rv-ch">${askIc}Claude asks<span>waiting 2 min</span></div>
      <div class="rv-q">Tilt the hull with the slope too, or keep it level?</div>
      <div class="rv-p">The slope is 8 degrees on the test pond.</div>
      ${o.dec === false ? '' : `<div class="rv-dec"><b>Checked your decisions first</b><p>"Test on the pond before the bath" today</p><p>"The hull stays level on slopes under 10 degrees" Nov 13</p></div>`}
      <div class="rv-opt"><i>1</i>Tilt it with the slope</div>
      <div class="rv-opt"><i>2</i>Keep it level</div>
      <div class="rv-opt"><i>3</i>Try both and show me</div>
      <div class="rv-own">Or answer in your own words<span>↑</span></div>
    </div>`;
  const approveCard = () => `
    <div class="rv-card">
      <div class="rv-ch">${runIc}Claude wants to run<span>waiting 1 min</span></div>
      <div class="rv-cmd mono">npm publish --tag beta</div>
      <dl class="rv-kv"><dt>Folder</dt><dd class="mono">~/Projects/notes-app</dd><dt>Machine</dt><dd>This Mac</dd></dl>
      <div class="rv-warn">⚠<span>Ravenry's guess: <b>publishing can't be undone</b></span></div>
      <div class="rv-acts"><span class="rv-btn pri rv-touch">${touch}Run on this Mac</span><span class="rv-btn">Edit</span><span class="rv-btn red">Refuse</span></div>
    </div>`;
  const secretCard = () => `
    <div class="rv-card">
      <div class="rv-ch">${keyIc}Claude needs a secret<span>waiting 2 min</span></div>
      <div class="rv-q">Paste the API token for the map tiles</div>
      <div class="rv-p">For <span class="mono">tiles secret put TILES_TOKEN</span> in ~/Projects/garden-planner</div>
      <div class="rv-field"><span class="rv-dots">••••••••••••••••</span><span>◉</span></div>
      <div class="rv-lock">Goes straight to that command, not to Claude</div>
      <div class="rv-lock">Not kept in logs, history or on your phone</div>
      <div class="rv-acts"><span class="rv-btn pri">Send to the terminal</span><span class="rv-btn ghost">Not now</span></div>
    </div>`;
  const pickCard = () => `
    <div class="rv-card">
      <div class="rv-ch">${picIc}Claude asks you to pick<span>waiting 1 min</span></div>
      <div class="rv-q">Which hull colour?</div>
      <div class="rv-pics"><div>${boat(0, '#C45640')}<span>A. Red</span></div><div class="on">${boat(5, '#4878BE')}<span>B. Blue</span></div><div>${boat(-4, '#5AA060')}<span>C. Green</span></div></div>
      <div class="rv-acts"><span class="rv-btn pri">Pick B</span><span class="rv-btn ghost">None of these</span></div>
    </div>`;

  const decisions = () => `<div class="rv-list" style="width:420px">
    <div class="rv-li"><q>The hull stays level on slopes under 10 degrees.</q><small><b>paper-boat</b> · Nov 13 · from a question you answered</small></div>
    <div class="rv-li"><q>Test on the pond before the bath.</q><small><b>paper-boat</b> · today · from a question you answered</small></div>
    <div class="rv-li"><q>Reminders go out a week before sowing.</q><small><b>garden-planner</b> · Nov 11 · from a picture you picked</small></div>
    <div class="rv-li"><q>Never publish without a dry run first.</q><small><b>All projects</b> · Nov 9 · a rule you wrote</small></div>
  </div>`;
  const handoff = () => `<div class="rv-list" style="width:420px;padding:14px 16px">
    <div style="display:flex;justify-content:space-between;font-weight:600;font-size:13px;margin-bottom:8px">Hand-off<span style="color:var(--tx2);font-weight:400">at 50% of context</span></div>
    <div class="rv-bar"><i style="width:50%"></i><b></b></div>
    <div style="font-size:13.5px;font-weight:500;margin-bottom:4px">Sowing windows and frost dates are in.</div>
    <div style="color:var(--tx2);font-size:12px;margin-bottom:10px">Next: the reminder card, then the settings screen. Open items: one question on the first frost-free day.</div>
    <div style="display:flex;gap:8px"><span class="rv-btn pri">Continue in a fresh session</span><span class="rv-btn">Read the brief</span></div>
  </div>`;
  const board = () => `<div class="rv-mac" style="width:260px;height:auto;padding:6px">${sidebar({ nav: false })}</div>`;

  // The Sessions page (SESS-029): the memory by state, the idle ones ticked,
  // the ones left for you unticked with the reason, Recently closed with Reopen.
  const check = '<svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 5.2l2 2L8 3" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const crow = (on, name, mem, line, age, why = '') => `<div class="rv-crow"><span class="rv-tick${on ? ' on' : ''}">${on ? check : ''}</span><div class="rv-cm"><div class="rv-c1"><b>${name}</b>${why ? `<span class="rv-why">${why}</span>` : ''}<span class="rv-mem">${mem}</span></div><div class="rv-c2"><span>${line}</span><em>${age}</em></div></div></div>`;
  const scard = (title, sub, body) => `<div class="rv-scard"><div class="rv-sch">${title}<span>${sub}</span></div>${body}</div>`;
  const sessions = () => `<div class="rv-mac rv-sess" style="width:460px;height:auto;flex-direction:column;gap:0;padding:8px 8px 10px">
    <div class="rv-lights" style="padding:6px 6px 12px"><i></i><i></i><i></i></div>
    <div class="rv-shead"><div><h4>Sessions</h4><p>7 sessions hold <b>4.1 GB</b> of memory.</p></div><span class="rv-btn pri">Close 2 sessions, frees 1.1 GB</span></div>
    <div class="rv-mbar"><i style="flex:1210;background:var(--you)"></i><i style="flex:1499;background:var(--work)"></i><i style="flex:1506;background:var(--idle)"></i></div>
    <div class="rv-legend"><span><i style="background:var(--you)"></i>Needs you <b>1.2 GB</b></span><span><i style="background:var(--work)"></i>Working <b>1.5 GB</b></span><span><i style="background:var(--idle)"></i>Idle <b>1.5 GB</b></span></div>
    ${scard('Handed off', '1 session, 803 MB', crow(true, 'trail-log', '803 MB', 'Map tiles cached for offline use.', 'handed off 2 d'))}
    ${scard('No activity for 1 h or more', '1 session, 291 MB', crow(true, 'weather-widget', '291 MB', 'Done: whole degrees everywhere, tests pass.', '3 d'))}
    ${scard('Left for you', '2 sessions, 1.0 GB', crow(false, 'garden-planner', '598 MB', 'Run npm test and commit the reminders?', '12 min', 'Asked you a question') + crow(false, 'pocket-scanner', '412 MB', 'Scan receipts into the monthly sheet', '5 h', 'Half-typed reply'))}
    ${scard('Recently closed', '1 session, kept for 14 days', `<div class="rv-crow rv-closed"><div class="rv-cm"><div class="rv-c1"><b>lighthouse</b><em>closed 1 d ago</em><span class="rv-mem">402 MB</span></div><div class="rv-c2"><span>Audit scores up to 98 on every page.</span></div></div><span class="rv-btn">Reopen</span></div>`)}
  </div>`;

  const termOnly = () => `<div class="rv-mac" style="width:900px;height:520px;padding:0;gap:0"><div class="rv-mid" style="border-radius:12px"><div class="rv-tabs"><span style="display:flex;gap:7px;margin:0 10px 0 4px" class="rv-lights"><i></i><i></i><i></i></span><span class="rv-tab">›_ zsh ~</span><span class="rv-tab on"><i class="rv-dot work"></i>Sync settings <span class="p">notes-app</span></span><span class="rv-tab">Old recipe import <span class="p">recipe-box</span></span><span class="rv-tab">+</span></div>
    <div style="display:flex;flex:1;min-height:0"><div class="rv-term mono" style="flex:1;border-right:1px solid #2A2A2E"><span class="g">~/Projects/notes-app ›</span> codex
<span class="w">Codex</span> <span class="g">in ~/Projects/notes-app</span>

<span class="pr"><span class="g">›</span> Sync the settings across devices</span>
<span class="b">•</span> Reading src/settings/*.ts
<span class="b">•</span> Adding a sync store with a last-write-wins merge
<span class="b">•</span> Running the tests
  <span class="o">✓ 118 passed</span>  <span class="g">in 2.4 s</span>
<span class="b">•</span> Writing the migration for old settings files<span class="g">…</span></div>
    <div class="rv-term mono" style="flex:0.8"><span class="g">~/Projects/notes-app ›</span> npm run dev

  <span class="o">ready</span> in 412 ms
  Local: <span class="b">http://localhost:5173/</span>

<span class="g">17:24:02</span> page reload src/settings/sync.ts
<span class="g">17:24:09</span> page reload src/settings/store.ts</div></div></div></div>`;

  // The phones: the Android app's real screens, emulator screenshots on
  // the demo board.
  // board: the question in place on the board; alerts: the notification shade.
  const phoneShot = (name) => () => `<div class="rv-phone"><div class="rv-screen"><img src="assets/phone-${name}.webp" alt="" width="600" height="1334" loading="lazy"></div></div>`;
  // The first screen (the C1L picture): an agent's question with A pressed,
  // one press, and the call answered on the Mac's Desk and on the phone, with
  // Undo. Today's Desk, redrawn: decide is the row for wide screens, decidePh
  // the column for phones (the question, one tap, the answered card).
  const IC = {
    q: '<path d="M3 3h10v7H7l-3 3v-3H3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M6 6.5h4" stroke="currentColor" stroke-width="1.5"/>',
    sh: '<path d="M8 2l5 2v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
    key: '<circle cx="5.5" cy="10.5" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M7.7 8.3L13 3M11 5l1.6 1.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
    desk: '<rect x="2.5" y="2.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5 6h6M5 8.5h6M5 11h4" stroke="currentColor" stroke-width="1.3"/>',
    talk: '<path d="M2.5 3h11v7.5H6.5l-3 2.5v-2.5h-1z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
    idea: '<path d="M8 2.5a4 4 0 00-2.4 7.2V11h4.8V9.7A4 4 0 008 2.5zM6 13.5h4" fill="none" stroke="currentColor" stroke-width="1.4"/>',
    rules: '<rect x="3.5" y="2.5" width="9" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6 6h4M6 8.5h4M6 11h2.5" stroke="currentColor" stroke-width="1.2"/>',
    ship: '<path d="M8 2v9M8 3.5l4 5H8M2.5 11.5h11l-1.5 2h-8z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
    more: '<circle cx="3.5" cy="8" r="1.3" fill="currentColor"/><circle cx="8" cy="8" r="1.3" fill="currentColor"/><circle cx="12.5" cy="8" r="1.3" fill="currentColor"/>',
    undo: '<path d="M5 6H10a3 3 0 010 6H7M5 6l2.5-2.5M5 6l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  };
  const ic = (n, cls = '') => `<span${cls ? ` class="${cls}"` : ''}><svg viewBox="0 0 16 16">${IC[n]}</svg></span>`;
  const pointer = '<svg viewBox="0 0 24 24"><path d="M5 2.5l13.5 12.2-6.2.6 3.6 7.3-2.7 1.3-3.6-7.4-4.6 4.3z" fill="#fff" stroke="#000" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  const undo = (tag = 'div') => `<${tag} class="undo">${ic('undo', 'ui')}Undo<span>0:59</span></${tag}>`;
  const question = (cursor) => `
    <div class="before"><div class="card">
      <div class="band"><span class="k o">${ic('q')}Question</span>Step 2 of 3<span class="r">waiting 2 min</span></div>
      <div class="steps"><i class="d"></i><i class="c"></i><i></i></div>
      <div class="cb"><div class="proj">garden-planner</div><div class="work">Planting reminders · Claude Code</div>
        <div class="q">A week before sowing, or on the first frost-free day?</div>
        <div class="opts"><div class="opt press"><span class="l">A</span>A week before sowing<span class="ch">›</span></div><div class="opt"><span class="l">B</span>On the first frost-free day<span class="ch">›</span></div></div>
        <div class="say">Or say it in words<span>↑</span></div>
      </div>
    </div><div class="ripple"></div>${cursor ? `<div class="cursor">${pointer}</div>` : ''}</div>`;
  const arrow = (word) => `<div class="arr"><svg viewBox="0 0 70 24"><path d="M2 12h60M52 3l10 9-10 9" fill="none" stroke="#F5F5F7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${word}</span></div>`;
  const answered = () => `
    <div class="ans">
      <div class="t"><span class="k">✓ Answered</span>· <b>garden-planner</b> · just now</div>
      <div class="m"><div><div class="s">You picked A: A week before sowing</div><div class="x">Saved as your decision on reminders. Agents read it before they ask.</div></div>${undo()}</div>
      <div class="bar"></div>
    </div>`;
  const fold = (kind, icon, cls, proj, wait) => `<div class="fold"><div class="t"><span class="k ${cls}">${ic(icon)}${kind}</span>· ${proj}${wait ? `<span class="r">${wait}</span>` : ''}</div><div class="s">${{ 'site-web': 'Add the date library for the plan dates', 'recipe-box': 'The map tiles need an API key' }[proj]}</div></div>`;
  const deskWin = () => `
    <div class="win">
      <div class="top"><div class="dots"><i></i><i></i><i></i></div><div class="ttl"><span class="rvm">${mark(15)}</span>Desk</div><div class="sp"></div><span class="chip w"><i></i>3 working</span><span class="chip y"><i></i>2 calls wait for you</span></div>
      <div class="body">
        <div class="side">
          <div class="it on">${ic('desk')}Desk<span class="n">2</span></div>
          <div class="it">${ic('talk')}Talk</div><div class="it">${ic('idea')}Ideas</div><div class="it">${ic('rules')}Rules</div><div class="it">${ic('ship')}Ship</div>
          <div class="hd">PROJECTS · NEEDS YOU</div>
          <div class="pr"><i></i>site-web<span class="n">1</span></div><div class="pr"><i></i>recipe-box<span class="n">1</span></div>
          <div class="hd">WORKING</div>
          <div class="pr wk"><i></i>garden-planner</div><div class="pr wk"><i></i>paper-boat</div><div class="pr wk"><i></i>chord-lab</div>
        </div>
        <div class="main">
          <div class="calls-h">Your calls <b>· 2</b></div>
          ${answered()}
          <div class="rule">Seen, still waiting · 2</div>
          ${fold('Codex asks', 'sh', 'p', 'site-web', 'waiting 6 min')}
          ${fold('Secret', 'key', 'o', 'recipe-box', 'waiting 12 min')}
        </div>
      </div>
    </div>`;
  const deskPhone = () => `
    <div class="ph"><div class="scr">
      <div class="sb"><span>9:41</span><span>●●● 5G</span></div>
      <div class="dh"><span class="rvm">${mark(17)}</span>Desk<span class="plus">+</span></div>
      <div class="chips"><span class="chip y">2 calls</span><span class="chip w">3 working</span></div>
      <div class="pc">
        <div class="calls-h">Your calls <b>· 2</b></div>
        <div class="ans">
          <div class="t"><span class="k">✓ Answered</span> <b>garden-planner</b></div>
          <div class="s">You picked A: A week before sowing</div>
          <div class="undo-row">${undo('span')}</div>
          <div class="bar"></div>
        </div>
        ${fold('Codex asks', 'sh', 'p', 'site-web')}
      </div>
      <div class="tabs"><div class="on">${ic('desk')}Desk</div><div>${ic('talk')}Talk</div><div>${ic('idea')}Ideas</div><div>${ic('more')}More</div></div>
    </div></div>`;
  const decide = () => `<div class="rv-hero">${question(true)}${arrow('One press')}${deskWin()}${deskPhone()}</div>`;
  const decidePh = () => `<div class="rv-hero col">${question(false)}${arrow('One tap')}<div class="after">${answered()}</div></div>`;

  const SIZES = { board: [260, 0, board], ask: [340, 0, askCard], approve: [340, 0, approveCard], secret: [340, 0, secretCard], pick: [340, 0, pickCard], decisions: [420, 0, decisions], handoff: [420, 0, handoff], phone: [380, 800, phoneShot('board')], shade: [380, 800, phoneShot('alerts')], term: [900, 520, termOnly], sessions: [460, 0, sessions], decide: [1100, 0, decide], decidePh: [320, 0, decidePh] };
  function mount() {
    for (const el of document.querySelectorAll('[data-rv]')) {
      const [w, h, fn] = SIZES[el.dataset.rv];
      el.classList.add('rv-fit');
      const inner = document.createElement('div');
      inner.className = 'rv rv-inner'; inner.dataset.theme = el.dataset.theme || 'dark';
      inner.style.width = w + 'px';
      inner.innerHTML = fn();
      if (el.dataset.rv === 'board' || el.dataset.rv === 'term' || el.dataset.rv === 'sessions') inner.firstElementChild.classList.add('rv'), inner.firstElementChild.dataset.theme = inner.dataset.theme;
      if (el.dataset.rv === 'phone' || el.dataset.rv === 'shade') inner.style.padding = '10px';
      el.appendChild(inner);
      const fit = () => { const s = el.clientWidth / w; inner.style.transform = `scale(${s})`; el.style.height = (h || inner.offsetHeight) * s + 'px'; };
      fit(); new ResizeObserver(fit).observe(el);
    }
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', mount) : mount();
})();
