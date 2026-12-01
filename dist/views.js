(function defineViews(root) {
  'use strict';
  const game = root.DarkVaultGame;
  const number = new Intl.NumberFormat('zh-CN');
  const date = new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Shanghai',
  });
  const amount = value => number.format(value);
  const signed = value => `${value > 0 ? '+' : ''}${amount(value)}`;
  const safe = value => String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
  const balance = value => `<strong class="balance ${value > 0 ? 'positive' : value < 0 ? 'negative' : ''}">${signed(value)}</strong>`;
  const QUALITY = { white: '白色品质', green: '绿色品质', blue: '蓝色品质', purple: '紫色品质', orange: '橙色品质', red: '红色品质' };
  const itemsByName = new Map(game.COLLECTION_ITEMS.map(item => [item.name, item]));
  const artUrl = (item, size) => `assets/collectibles/${item.artId}-${size}.webp${size === 'detail' ? '?v=24' : ''}`;
  const profitCoinRule = `每净赚 ${game.CHIPS_PER_PROFIT_COIN} 筹码得 1 光核币，单局盈利奖最多 ${game.PROFIT_COIN_CAP} 光核币`;
  const outOfTime = '倒计时结束，已自动带出剩余货物。';
  const TOPICS = {
    stop: { title: '第一箱净赚 200，你会马上撤吗？', prompt: '12% 的盘查风险会改变你的决定吗？说说你会在什么价位收手。' },
    clue: { title: '哪类货箱值得用一次扫描？', prompt: '留给起拍价高的货箱，还是留到后几轮？可以带上货箱编号和你的出价。' },
    loss: { title: '亏得最多的一箱，你当时怎么估价？', prompt: '回想一下出价、扫描和撤离顺序。再遇到类似的箱签，你会改哪一步？' },
  };

  function scenarioMeter(label, low, high) {
    return `<div><dt>${label}</dt><dd>${low}–${high}%</dd>
      <dd class="lot-scale" aria-hidden="true" style="--low:${low}%;--high:${high}%"></dd></div>`;
  }

  function scenarios(state) {
    const active = state.run && game.findScenario(state.run.scenarioId);
    const ongoing = active ? `<div class="scenario-resume panel"><p><strong>${safe(active.name)}</strong>的竞拍进行中。</p>
      <a class="button primary small" href="#arena" data-nav="arena">返回本局</a></div>` : '';
    return `${ongoing}<ul class="scenario-grid">${game.SCENARIOS.map(scenario => {
      const { id, name, fee, chips, risk } = scenario;
      const affordable = state.wallet >= fee;
      const action = active ? '本局结束后可进入' : affordable ? '进入竞拍' : '光核币不足';
      // The range covers rounds 1–3 through round 5.
      const redMin = game.redChance(scenario, 0);
      const redMax = game.redChance(scenario, game.ROUNDS - 1);
      const riskMax = risk[risk.length - 1];
      return `<li class="panel scenario-card" data-scenario="${safe(id)}">
        <div class="lot-plate"><img class="scenario-preview" src="assets/scene-${safe(id)}-thumb.webp" alt="" width="320" height="130" loading="lazy" decoding="async">
          <h3>${safe(name)}</h3></div>
        <div class="lot-instruments"><dl class="lot-chips"><dt>开局筹码</dt><dd>${amount(chips)}</dd></dl>
          <dl class="lot-meters">${scenarioMeter('红色主件概率', redMin, redMax)}${scenarioMeter('持货盘查', risk[0], riskMax)}</dl></div>
        <div class="lot-admit"><p><span>入场费</span><strong>${fee ? `${fee}<small> 光核币</small>` : '免费'}</strong></p>
          <button type="button" class="button small ${fee ? 'subtle' : 'primary'}" data-action="start" data-scenario-id="${safe(id)}"
            aria-label="${safe(name)}，${action}${fee && affordable && !active ? `，消耗 ${fee} 光核币` : ''}" ${active || !affordable ? 'disabled' : ''}>${action}</button></div></li>`;

    }).join('')}</ul>`;
  }

  function task(name, detail, action) {
    return `<div class="task-row"><div><h4>${name}</h4><p>${detail}</p></div>${action}</div>`;
  }

  function tasks(state, now) {
    const today = game.dayKey(now);
    const latest = state.history.find(report => report.rounds > 0);
    const checkin = state.checkinDay === today
      ? '<span class="confirmed">已签到</span>'
      : '<button type="button" class="button primary small" data-action="checkin" aria-label="每日签到">签到</button>';
    const share = latest
      ? `<button type="button" class="button subtle small" data-action="share-dialog" data-id="${safe(latest.id)}">分享战报</button>`
      : '<button type="button" class="button subtle small" data-action="choose-scenario">去竞拍</button>';
    return task('每日签到', `+${game.CHECK_IN} 光核币`, checkin)
      + task('完成有效对局', rewardSummary(state, now), '<button type="button" class="button subtle small" data-action="choose-scenario">去竞拍</button>')
      + task('分享撤离战报', state.shareDay === today ? '今日分享奖励已领取' : `每日首次复制或分享有效战报 +${game.SHARE} 光核币`, share)
      + task('指定游戏任务', '待联动方确认游戏、任务及奖励', '<span class="pending">待接入</span>');
  }

  function milestones(state) {
    return game.MILESTONES.map(({ level, coins, permits }) => {
      const claimed = state.claimed.includes(level);
      const ready = state.milestoneRuns >= level;
      const reward = claimed ? '<span class="confirmed">已领取</span>' : ready
        ? `<button type="button" class="button primary small" data-action="milestone" data-level="${level}" aria-label="领取第 ${level} 场里程碑">领取</button>`
        : `<span class="pending mono" aria-label="已计入 ${state.milestoneRuns} 场，共需 ${level} 场">${state.milestoneRuns}/${level}</span>`;
      return `<div class="milestone-row"><div><h4>完成 <strong>${level}</strong> 场</h4><p>${coins} 光核币 · 护运签 ×${permits}</p></div>${reward}</div>`;
    }).join('');
  }

  function activityProgress(state, now) {
    const today = game.dayKey(now);
    const { used } = game.participationStatus(state, now);
    const dailyMax = game.PARTICIPATION_AWARDS.length;
    const milestoneMax = game.MILESTONES[game.MILESTONES.length - 1].level;
    const milestoneProgress = Math.min(state.milestoneRuns, milestoneMax);
    const unclaimed = game.MILESTONES.filter(({ level }) => !state.claimed.includes(level));
    const ready = unclaimed.filter(({ level }) => state.milestoneRuns >= level).length;
    const milestonesNote = ready ? `${ready} 档奖励可领取` : unclaimed.length ? `下一档需 ${unclaimed[0].level} 场` : '奖励已全部领取';
    const checked = state.checkinDay === today;
    const shared = state.shareDay === today;
    const awardSlots = game.PARTICIPATION_AWARDS.map((coins, i) =>
      `<li class="${i < used ? 'complete' : ''}"><span>第 ${i + 1} 场</span><b>${coins} 币</b><small>${i < used ? '已领取' : '待完成'}</small></li>`).join('');
    const stops = game.MILESTONES.map(({ level }) =>
      `<li class="${state.milestoneRuns >= level ? 'complete' : ''}"><span>${level} 场</span><small>${state.claimed.includes(level) ? '已领' : state.milestoneRuns >= level ? '可领' : '未达'}</small></li>`).join('');
    return `<article class="panel activity-card"><h3>签到与分享</h3>
        <ul class="dispatch-checks"><li class="${checked ? 'complete' : ''}">每日签到<strong>${checked ? '已签到' : '待签到'}</strong></li>
        <li class="${shared ? 'complete' : ''}">分享战报<strong>${shared ? '奖励已领取' : '待分享'}</strong></li></ul></article>
      <article class="panel activity-card"><h3>每日目标</h3>
        <p class="dispatch-count">有效局参与奖 <strong>${used}<small> / ${dailyMax} 场</small></strong></p>
        <ul class="dispatch-awards" aria-label="每日参与奖领取状态">${awardSlots}</ul></article>
      <article class="panel activity-card"><h3>参与里程碑</h3>
        <p class="dispatch-count">累计计入 <strong>${milestoneProgress}<small> / ${milestoneMax} 场</small></strong></p>
        <ul class="dispatch-stops" aria-label="里程碑奖励状态">${stops}</ul>
        <button type="button" class="text-button dispatch-milestone" data-action="hub" data-hub="activity" data-target="hub-milestones">${milestonesNote}<span aria-hidden="true"> ↗</span></button></article>`;
  }

  const HUB_TABS = { activity: '活动与进度', discussion: '策略草稿', ranking: '个人排行' };

  function activityHub(state, now) {
    return `<section aria-labelledby="hub-daily" class="hub-block">
        <h3 id="hub-daily" tabindex="-1" data-help-topic="activity">每日活动</h3>${tasks(state, now)}</section>
      <section aria-labelledby="hub-milestones" class="hub-block">
        <h3 id="hub-milestones" tabindex="-1" data-help-topic="milestones">参与里程碑</h3>${milestones(state)}</section>`;
  }

  function ranking(state) {
    const ranked = state.history.filter(report => report.eligible ?? report.participation > 0)
      .sort((a, b) => b.net - a.net || b.finishedAt - a.finishedAt).slice(0, 10);
    const scores = ranked.length ? `<ol class="rank-list">${ranked.map((report, index) =>
      `<li><span class="rank-number mono">${index + 1}</span><span><strong>${safe(game.findScenario(report.scenarioId).name)}</strong>
        <small>${safe(report.id)} · ${report.rounds} 轮</small></span>${balance(report.net)}
        <button type="button" class="button subtle small" data-action="share-dialog" data-id="${safe(report.id)}" aria-label="查看 ${safe(report.id)} 战报">战报</button></li>`).join('')}</ol>`
      : '<div class="empty"><p>完成一场有效对局后即可上榜。</p><button type="button" class="button subtle small" data-action="choose-scenario">去竞拍</button></div>';
    return `<h3 data-help-topic="ranking">个人排行</h3>${scores}
      <button type="button" class="text-button" data-action="stats">个人试玩数据与导出</button>`;
  }

  function hub(state, now, tab) {
    const tabs = Object.entries(HUB_TABS).map(([id, label]) => `<button type="button" class="button subtle small" data-action="hub" data-hub="${id}" aria-pressed="${id === tab}">${label}</button>`).join('');
    const content = tab === 'discussion'
      ? `<h3 data-help-topic="discussion">策略草稿</h3><div class="topic-list">${topicList(state)}</div>
        <button type="button" class="button subtle small" data-action="discussion-board">看公开战报讨论</button>
        <a class="button subtle small hub-community" href="https://guanghe.qq.com/" target="_blank" rel="noopener noreferrer" data-community-official>前往光核玩家社区官网</a>`
      : tab === 'ranking' ? ranking(state) : activityHub(state, now);
    return `<nav class="hub-nav" aria-label="活动中心栏目">${tabs}</nav><div id="hub-content" data-tab="${tab}">${content}</div>`;
  }

  const shopArt = {
    'escort-permit': '红绳系着压印船锚盾徽的通行签',
    'scratch-card': '轮船票面右侧覆有银色刮层',
    'slot-lock': '黄铜旋钮驱动的锁爪扣住一枚币牌',
  };

  function shop(state) {
    return `<ul class="shop-grid">${game.SHOP_ITEMS.map(item => {
      const affordable = state.wallet >= item.price;
      return `<li class="panel shop-card" data-product="${safe(item.id)}">
        <div class="shop-display">${shopArt[item.id] ? `<picture><source media="(max-width: 520px)" srcset="assets/shop/${safe(item.id)}-small.webp" width="352" height="384"><img src="assets/shop/${safe(item.id)}.webp" width="576" height="384" decoding="async" alt="${safe(shopArt[item.id])}"></picture>` : ''}
          <span class="shop-stamp" aria-hidden="true">已入库</span></div>
        <div class="shop-label"><span class="shop-category">${safe(item.category)}</span><h3>${safe(item.name)}</h3>
          <p>${safe(item.description)}</p><span class="shop-stock">已持有 <strong class="mono">${amount(state[item.inventory] ?? 0)}</strong> ${item.unit}</span></div>
        <div class="shop-card-foot"><div class="shop-price"><strong class="mono">${item.price}</strong> 光核币</div>
          <button class="button primary small" type="button" data-action="exchange" data-id="${safe(item.id)}" ${affordable ? '' : 'disabled'}
            aria-label="消耗 ${item.price} 光核币兑换 1 ${item.unit}${safe(item.name)}">${affordable ? '兑换' : '光核币不足'}</button></div></li>`;
    }).join('')}</ul>`;
  }

  function scratch(state) {
    const count = state.scratchCards ?? 0;
    const last = state.lastScratch;
    return `<article class="panel scratch-ticket" aria-labelledby="scratch-heading">
      <div class="scratch-copy"><h2 id="scratch-heading">刮卡台</h2>
        <p>持有 <strong class="mono">${amount(count)}</strong> 张补给刮刮卡</p>
      </div>
      <div class="scratch-controls">
        <p class="scratch-window" data-revealed="${last != null}">${last != null ? `上张刮出 <strong class="mono">+${last}</strong> 光核币` : '银膜未揭开'}</p>
        <button type="button" class="button primary small" data-action="scratch-card" ${count ? '' : 'disabled'}>刮开一张</button>
      </div>
    </article>`;
  }

  function slotResult(result) {
    if (!result) return '等待开转';
    if (result.coins) return `获得 ${result.coins} 光核币`;
    if (result.collectible) return `解锁红色藏品「${result.collectible}」`;
    if (result.permits) return `获得护运签 ×${result.permits}`;
    return '本次未命中';
  }

  function slots(state, spinning = false, orderId = 'regular', practiceResult = null) {
    const orders = game.SLOT_ORDERS;
    const order = orders.find(item => item.id === orderId) ?? orders[0];
    const result = practiceResult ?? state.lastSpin;
    const lastOrder = orders.find(item => item.id === result?.order) ?? orders[0];
    const pattern = result && game.slotPattern(result.reels);
    const cost = game.SLOT_COST;
    const busy = spinning ? 'disabled' : '';
    const symbols = Object.fromEntries(game.SLOT_SYMBOLS.map(item => [item.id, item.label]));
    const sequence = Object.keys(symbols);
    const reels = result?.reels ?? sequence;
    const paid = result && (result.coins > 0 || result.permits || result.collectible);
    const face = id => `<div class="slot-reel" data-symbol="${safe(id)}"><i class="slot-icon" aria-hidden="true"></i><span>${symbols[id]}</span></div>`;
    const tracks = reels.map((id, index) => {
      const pinned = result?.lockCoin && index === 0;
      const strip = spinning && !pinned ? [...sequence.slice(index), ...sequence, ...sequence.slice(0,index), id] : [id];
      const hit = paid && !spinning && (pattern !== 'double' || id === 'coin');
      return `<div class="slot-window${pinned ? ' slot-pinned' : ''}${hit ? ' rail-hit' : ''}"><div class="slot-track">${strip.map(face).join('')}</div>${pinned ? '<span class="slot-pin">已锁</span>' : ''}</div>`;
    }).join('');
    const description = { regular: `两币返 ${orders[0].double}`, assorted: `三色返 ${orders[1].mixed}`, express: `三币返 ${orders[2].triple}` };
    const match = { double: '两张币牌', triple: '三张币牌', mixed: '三色各一', rare: '三张藏品牌', permit: '三张道具牌', none: '未组成兑奖图案' };
    const choices = orders.map(item => `<button type="button" data-action="slot-order" data-order="${item.id}" aria-pressed="${item.id === order.id}" ${busy}><strong>${item.name}</strong><span>${description[item.id]}</span></button>`).join('');
    const stamps = state.slotStamps ?? [];
    const stampList = orders.map(item => {
      const earned = stamps.includes(item.id);
      return `<li class="${earned ? 'inked' : ''}"><span class="rail-emblem" data-order="${item.id}"><i aria-hidden="true"></i><strong>${item.name}</strong></span><span class="rail-stamp-target">${item.target}</span><span class="rail-stamp-state">${earned ? '已盖章' : '待盖章'}</span></li>`;
    }).join('');
    const detail = result?.collectible && practiceResult ? `模拟抽中「${safe(result.collectible)}」` : safe(slotResult(result));
    const resultBody = spinning ? '正在配货…' : result ? detail : '等待首张货单';
    const net = result ? result.coins - cost : 0;
    return `<div class="rail-layout">
      <article class="rail-machine" aria-labelledby="rail-console-title">
        <header class="rail-console-head"><h2 id="rail-console-title">发车台</h2><div class="rail-signal" data-state="${spinning ? 'running' : result ? 'stopped' : 'ready'}"><span aria-hidden="true"><i></i><i></i><i></i></span>${spinning ? '转轮运行中' : result ? '转轮已停' : '待发车'}</div></header>
        <div class="rail-deck"><div class="rail-instruments"><span>钱包余额</span><strong><b>${amount(state.wallet)}</b> 光核币</strong></div>
          <div class="slot-reels${spinning ? ' spinning' : ''}" aria-label="${result ? '本次三个图案' : '待机图案'}">${tracks}</div>
          <fieldset class="rail-orders"><legend>选择货单</legend><div>${choices}</div></fieldset>
          <div class="rail-rate" aria-label="所选货单返币表"><span>两张币牌 <b>${order.double} 币</b></span><span>三张币牌 <b>${order.triple} 币</b></span><span>三色各一 <b>${order.mixed} 币</b></span></div>
          <label class="rail-lock"><input type="checkbox" id="slot-lock-coin" ${order.id === 'regular' && state.slotLocks && !spinning ? '' : 'disabled'}><span>锁定首格币牌</span><small>${order.id === 'regular' ? `持有 ×${amount(state.slotLocks ?? 0)}` : '限标准件'}</small></label>
          <div class="rail-controls"><button class="rail-pull" data-action="spin-slots" ${state.wallet >= cost && !spinning ? '' : 'disabled'}><i aria-hidden="true"></i>发车 <span>−${cost} 光核币</span></button>
          <button class="rail-demo" data-action="try-slots" ${busy}>免费试机</button></div>
          ${state.wallet < cost && !spinning ? '<p class="rail-funds">钱包不足 10 币，可免费试机或<a href="#supply" data-nav="supply">去领补给 ↗</a></p>' : ''}
        </div>
      </article>
      <aside class="rail-log">
        <section class="rail-ticket" aria-label="本次结算" data-balance="${result && !spinning ? (net < 0 ? 'debit' : 'credit') : 'waiting'}"><header><span>${practiceResult ? '试机收据 · 未入账' : '配货收据'}</span><b>${result && !spinning ? lastOrder.name : '待出票'}</b></header>
        ${result && !spinning ? `<p class="rail-total">${practiceResult ? '模拟净额' : '钱包净变动'} <strong>${signed(net)} <small>币</small></strong></p>` : ''}
        <p class="slot-result">${resultBody}</p>
        ${result && !spinning ? `<p class="rail-combo">${match[pattern]}${pattern === 'rare' && result.coins ? ' · 红藏已集齐' : ''}</p><div class="rail-bill"><span>投币 <b>−${cost}</b></span><span>返币 <b>+${result.coins}</b></span></div>
        ${result.lockCoin ? '<p>使用锁定器 ×1</p>' : ''}${result.newStamp && !practiceResult ? `<p class="rail-seal">新货印 · ${lastOrder.name}</p>` : ''}` : '<p>停轮后在这里核对图案、返币和净额。</p>'}
        ${result?.collectible && !spinning && !practiceResult ? unlockDisplay([result.collectible]) : ''}
        </section>
        <section class="rail-ledger"><h3>货印册 <span>${stamps.length} / 3</span></h3><ul>${stampList}</ul><p>正式发车命中对应图案，即可盖章。</p></section>
      </aside>
    </div>`;
  }

  function topicList(state) {
    return Object.entries(TOPICS).map(([id, topic]) => `<button type="button" class="topic-button" data-action="topic" data-id="${id}"><span>${topic.title}</span><span ${state.notes[id] ? '' : 'aria-hidden="true"'}>${state.notes[id] ? '有草稿 ↗' : '↗'}</span></button>`).join('');
  }

  function reports(state) {
    const recent = state.history.filter(report => report.rounds > 0).slice(0, 4);
    if (!recent.length) return '<div class="empty"><p>完成一局后，撤离战报会出现在这里。</p><button type="button" class="button subtle small" data-action="start">去竞拍</button></div>';
    return `<div class="report-list">${recent.map(report => `
      <div class="report-row"><div><h4 class="mono">${safe(report.id)}</h4><p>${date.format(report.finishedAt)} · 完成 ${report.rounds} 轮</p></div>
        ${balance(report.net)}<button type="button" class="button subtle small" data-action="share-dialog" data-id="${safe(report.id)}" aria-label="查看 ${safe(report.id)} 战报">战报</button></div>`).join('')}</div>`;
  }

  // The monochrome atlas uses the same eight-column catalog order as the item art.
  const profileSlots = new Map(game.COLLECTION_ITEMS.map((item, index) => [item.artId, index]));
  const galleryArt = item => `assets/gallery/${item.artId}.webp`;

  function galleryStage(owned, item) {
    const current = owned.indexOf(item);
    const name = item ? safe(item.name) : '展台待入藏';
    return `<div class="gallery-chamber">
        <div class="gallery-scene" aria-hidden="true"></div>
        ${item ? `<button type="button" class="gallery-specimen" data-action="inspect-collectible" data-id="${item.artId}" aria-label="检视${name}">
          <img src="${galleryArt(item)}" width="336" height="336" alt="" decoding="async"></button>` : ''}
        <div class="gallery-caption${item ? ' quality-' + item.quality : ''}">
          <span class="gallery-location">主展台</span>
          <h2>${name}</h2>
          <p>${item ? `<span class="gallery-quality">${QUALITY[item.quality]}</span><span>${safe(item.category)}</span>` : '竞得货箱并成功带出，即可展出第一件藏品。'}</p>
          ${item ? `<button class="gallery-key" type="button" data-action="inspect-collectible" data-id="${item.artId}">检视藏品 <span aria-hidden="true">↗</span></button>` : '<a class="gallery-key" href="#arena" data-nav="arena">前往竞拍台 <span aria-hidden="true">→</span></a>'}
        </div>
      </div>
      ${owned.length > 1 ? `<div class="gallery-selector"><button type="button" data-action="gallery-prev" aria-label="上一件展品">‹</button>
        <span aria-live="polite" aria-atomic="true"><span class="sr-only">${name}，第 </span>${current + 1} / ${owned.length}<span class="sr-only"> 件展品</span></span>
        <button type="button" data-action="gallery-next" aria-label="下一件展品">›</button></div>` : ''}`;
  }

  function collectionCard(item, unlocked) {
    const grade = QUALITY[item.quality];
    if (unlocked) {
      return `<li class="collectible unlocked quality-${item.quality}">
        <button type="button" class="gallery-card" data-action="inspect-collectible" data-id="${item.artId}" aria-label="检视${safe(item.name)}">
          <span class="gallery-bay"><img src="${galleryArt(item)}" width="336" height="336" alt="" loading="lazy" decoding="async"></span>
          <span class="gallery-tag"><strong>${safe(item.name)}</strong><span class="gallery-quality">${grade}</span></span>
        </button></li>`;
    }
    const slot = profileSlots.get(item.artId);
    return `<li class="collectible locked quality-${item.quality}">
      <div class="gallery-bay" aria-hidden="true"><span class="gallery-profile" style="--atlas-x:${(slot % 8) * 100 / 7}%;--atlas-y:${Math.floor(slot / 8) * 100 / 6}%"></span></div>
      <div class="gallery-tag"><span class="gallery-quality">${grade}</span><span class="gallery-lock" role="img" aria-label="未解锁"></span></div></li>`;
  }

  function collection(state, filter, grade = 'all') {
    const owned = new Set(state.collection);
    const shelves = game.GRADES.filter(quality => grade === 'all' || grade === quality).map(quality => {
      const tier = game.COLLECTION_ITEMS.filter(item => item.quality === quality);
      const cards = tier.filter(item => filter === 'all' || owned.has(item.name) === (filter === 'owned'))
        .map(item => collectionCard(item, owned.has(item.name)));
      if (!cards.length) return '';
      const progress = tier.filter(item => owned.has(item.name)).length;
      return `<section class="collection-tier quality-${quality}" aria-label="${QUALITY[quality]}"><div class="collection-tier-head">
        <h3>${QUALITY[quality].slice(0, 2)}展柜</h3><span>已入藏 <b>${progress} / ${tier.length}</b></span></div><ul class="collection-shelf">${cards.join('')}</ul></section>`;
    }).join('');
    return shelves || `<p class="collection-empty">${filter === 'owned' ? '所选品质暂无已入藏的藏品。' : '所选品质已全部入藏。'}</p>`;
  }

  function collectibleDetail(item) {
    const size = item.artId.startsWith('part-') ? 624 : 506;
    return `<figure class="collectible-detail gallery-inspection quality-${item.quality}">
      <div class="gallery-lightbox"><img src="${artUrl(item, 'detail')}" width="${size}" height="${size}" alt="${safe(item.name)}藏品细节图" decoding="async"></div>
      <figcaption><dl><div><dt>品质</dt><dd class="gallery-quality">${QUALITY[item.quality]}</dd></div>
        <div><dt>类别</dt><dd>${safe(item.category)}</dd></div><div><dt>来源</dt><dd>${safe(item.source)}</dd></div></dl></figcaption></figure>`;
  }

  function unlockDisplay(names) {
    const grades = game.GRADES;
    const found = names.map(name => itemsByName.get(name)).filter(Boolean)
      .sort((a, b) => grades.indexOf(b.quality) - grades.indexOf(a.quality));
    const featured = found[0];
    if (!featured) return '';
    return `<section class="unlock-display quality-${featured.quality}" aria-label="新增收藏">
      <img class="unlock-art" src="${artUrl(featured, 'thumb')}" width="160" height="160" alt="" decoding="async">
      <div><p class="unlock-count">首次入藏 · 新增 ${found.length} 件</p>
        <h4>${safe(featured.name)}</h4><span class="quality-label quality-${featured.quality}">${QUALITY[featured.quality]}</span>
        ${found.length > 1 ? `<p class="unlock-other">${found.slice(1).map(item => safe(item.name)).join('、')}</p>` : ''}
        <button class="button subtle small" type="button" data-action="inspect-collectible" data-id="${safe(featured.artId)}">查看藏品细节</button>
      </div></section>`;
  }

  function lotBanner(lot, revealed) {
    const title = revealed ? `<p class="reveal-lot">${safe(lot.name)}</p>` : `<h3 data-stage-title tabindex="-1">${safe(lot.name)}</h3>`;
    return `<div class="lot-banner${revealed ? ' revealed' : ''}">
      <div class="lot-scene" aria-hidden="true"></div><div class="lot-shade" aria-hidden="true"></div><div class="scene-entry" aria-hidden="true"></div>
      <header class="lot-title"><span class="ticket">LOT ${safe(lot.id)}</span>${title}${revealed ? '' : `<p>来源 · ${safe(lot.source)}</p>`}</header></div>`;
  }

  function checkpointNotice(checkpoint) {
    if (!checkpoint) return '';
    const messages = {
      hit: `遇到盘查 · ${safe(checkpoint.item?.name ?? '')}已被扣留。${checkpoint.recovered ? `结算时返还 ${checkpoint.recovered} 筹码。` : '已付筹码计入成本。'}`,
      protected: '遇到盘查 · 护运签已生效，货物全部保留。',
      'clear-with-permit': '顺利通过 · 本次未触发盘查，启用的护运签已消耗。',
      clear: '顺利通过 · 本次未触发盘查，货物全部保留。',
    };
    return `<p class="checkpoint ${checkpoint.status}" role="status">${messages[checkpoint.status]}</p>`;
  }

  const itemNumber = index => String(index + 1).padStart(2, '0');

  function scanDetails(item, index) {
    return `<div class="scan-item-head"><h4>货物 <span class="mono">${itemNumber(index)}</span></h4><span class="quality-label quality-${item.quality}">${QUALITY[item.quality]}</span></div>
      <dl><dt>形状</dt><dd>${item.label} · 占 ${item.tiles} 格</dd>
      <dt>可能品类</dt><dd>${item.categories.map(safe).join(' / ')}</dd>
      <dt>单件估价</dt><dd><strong class="mono">${item.low}–${item.high}</strong> 筹码</dd></dl>`;
  }

  function scanLayout(lot, selected, scanning) {
    const items = game.boxItems(lot);
    const active = items[selected] ? selected : 0;
    const buttons = items.map((item, index) => `<button type="button" class="scan-piece quality-${item.quality}"
      style="grid-column:${item.column}/span ${item.width};grid-row:${item.row}/span ${item.height};--piece-width:${item.width};--piece-height:${item.height}"
      data-action="scan-item" data-index="${index}" data-shape="${item.shape}"
      aria-pressed="${index === active}" aria-controls="scan-detail" aria-label="货物 ${itemNumber(index)}，${QUALITY[item.quality]}，${item.label}">
      <span aria-hidden="true">${itemNumber(index)}</span></button>`).join('');
    return `<section id="scan-layout" class="scan-layout" tabindex="-1" aria-labelledby="scan-layout-title"${scanning ? ' data-scanning' : ''}>
      <div class="scan-heading"><h3 id="scan-layout-title" data-help-topic="scan">箱内扫描图</h3><span class="scan-feedback" role="status">${scanning ? '正在扫描…' : `6 × 4 格 · ${items.length} 件货物`}</span></div>
      <div class="scan-body">
        <div class="scan-plate"><div class="scan-grid" role="group" aria-label="箱内货物位置">${buttons}${scanning ? '<span class="scan-beam" aria-hidden="true"></span>' : ''}</div></div>
        <div class="scan-detail" id="scan-detail" aria-live="polite" aria-atomic="true">${scanDetails(items[active], active)}</div>
      </div>
    </section>`;
  }

  function auction(run, bidDraft, scanSelection, scanning) {
    const lot = run.lots[run.index];
    const inactive = game.chipsLeft(run) < lot.reserve;
    const bid = bidDraft ?? (inactive ? '' : lot.reserve);
    const scanned = lot.scanned && !scanning;
    const range = scanned ? [lot.scanLow, lot.scanHigh] : [lot.low, lot.high];
    const minParticipationBid = game.participationBidFloor(lot, run.legacyEconomy);
    const progress = game.participationProgress(run.outcomes, run.legacyEconomy);
    const bidNote = progress.hasQualifyingBid ? '已满足本局参与奖的出价条件。'
      : `本箱达到 ${minParticipationBid} 筹码，计作参与奖所需的有效出价。`;
    const margin = inactive ? '筹码不足，可放弃本箱。'
      : `若拍到，按估价差额 ${signed(range[0] - Number(bid))} 至 ${signed(range[1] - Number(bid))} 筹码`;
    return `<div class="lot-content">
      ${checkpointNotice(run.checkpoint)}
      <dl class="clues"><div><dt>箱签线索</dt><dd>${safe(lot.seal)}</dd></div><div><dt>起拍价</dt><dd><strong class="mono">${lot.reserve}</strong> 筹码</dd></div></dl>
      <div class="scan-row"><div class="scan-info"><span id="lot-estimate-label">${scanned ? '全箱扫描估值' : '全箱初步估值'}</span><strong class="mono" id="lot-estimate">${range.join('–')}</strong><small>筹码</small></div>
        <button class="button subtle small scan-button" type="button" data-action="scan" ${lot.scanned || run.scans === 0 ? 'disabled' : ''}>${scanning ? '扫描中…' : scanned ? '已扫描' : `扫描 (${run.scans})`}</button></div>
      ${lot.scanned ? scanLayout(lot, scanSelection, scanning) : ''}
      <form id="bid-form" class="bid-form" novalidate>
        <label for="bid-value" data-help-topic="bid" data-help-detail="${safe(`最高可出价 ${game.chipsLeft(run)} 筹码。${bidNote}`)}">你的暗标</label>
        <div class="bid-controls"><div class="bid-input-group">
          <button type="button" data-action="bid-step" data-step="-10" aria-label="减少 10 筹码" ${inactive ? 'disabled' : ''}>−</button>
          <input id="bid-value" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="${String(game.findScenario(run.scenarioId).chips).length}" autocomplete="off" value="${safe(bid)}" aria-describedby="bid-qualification bid-error" ${inactive ? 'disabled' : ''}>
          <button type="button" data-action="bid-step" data-step="10" aria-label="增加 10 筹码" ${inactive ? 'disabled' : ''}>+</button>
        </div><button type="submit" class="button primary" ${inactive ? 'disabled' : ''}>提交暗标</button></div>
        <p class="bid-margin mono" id="bid-margin" data-range="${range.join(',')}">${margin}</p>
        <p class="form-note" id="bid-qualification">${inactive ? '' : progress.hasQualifyingBid ? '已达参与奖出价条件' : `参与奖门槛 ${minParticipationBid} 筹码`}</p>
        <p id="bid-error" class="inline-error" aria-live="polite"></p>
      </form>
      <div class="auction-footer"><button class="button subtle small" type="button" data-action="pass">放弃本箱</button></div>
    </div>`;
  }

  function revealedItems(items) {
    if (!items?.length) return '';
    return `<details class="box-reveal"><summary>查看箱内物件与真实估值</summary>
      <ul>${items.map(item => {
        const known = itemsByName.get(item.name);
        const art = known ? `<img src="${artUrl(known, 'thumb')}" alt="" width="40" height="40" loading="lazy" decoding="async">` : '';
        return `<li><span class="revealed-item-name">${art}<span>${safe(item.name)}${QUALITY[item.quality] ? ` <span class="quality-label quality-${item.quality}">${QUALITY[item.quality]}</span>` : ''}</span></span><strong class="mono">${item.value} 筹码</strong></li>`;
      }).join('')}</ul></details>`;
  }

  function revealResult(outcome, lastRound = false) {
    const result = outcome.won ? 'won' : outcome.winner === null ? 'unsold' : outcome.bid === null ? 'passed' : 'lost';
    const [symbol, label, detail] = {
      won: ['✓', '竞得货箱', `已加入到手货箱 · 扣除 ${amount(outcome.bid)} 筹码`],
      lost: ['×', '未竞得', `${safe(outcome.winner)}以 ${amount(Math.max(...outcome.bids))} 筹码竞得 · 本轮未扣筹码`],
      passed: ['−', '已放弃', `${safe(outcome.winner)}竞得 · 本轮未扣筹码`],
      unsold: ['−', '货箱流拍', '本轮无人出价'],
    }[result];
    const heading = lastRound ? `<h4>第 ${game.ROUNDS} 轮 · ${label}</h4>` : `<h3 data-stage-title tabindex="-1">${label}</h3>`;
    return `<div class="reveal-result" data-result="${result}"><span class="reveal-mark" aria-hidden="true">${symbol}</span>
      <div>${heading}<p>${detail}</p></div>${outcome.won ? `<div class="reveal-gain mono">${balance(outcome.value - outcome.bid)}<small>本箱账面差额</small></div>` : ''}</div>`;
  }

  function decision(state, now) {
    const { run } = state;
    const outcome = run.outcomes[run.outcomes.length - 1];
    const risk = game.nextRisk(run);
    const recovery = game.nextRecoveryRate(run);
    const rivalPrice = Math.max(...outcome.bids);
    const riskText = risk
      ? `<p class="next-risk"><strong>${risk}% 盘查概率</strong> · 扣留最高估值货箱${recovery ? `，返还 ${Math.round(recovery * 100)}%` : ''}</p>`
      : '<p class="next-risk clear">空手继续无盘查</p>';
    const permit = risk && state.permits > 0
      ? `<label class="permit-choice"><input type="checkbox" id="use-permit"> 消耗 1 张护运签保护本次通行（持有 ${state.permits} 张）</label>` : '';
    const progress = game.participationProgress(run.outcomes, run.legacyEconomy);
    const { nextCoins } = game.participationStatus(state, now);
    const reward = progress.eligible
      ? (nextCoins ? `现在撤离可领 ${nextCoins} 光核币参与奖，并计入里程碑。` : '本局已达到有效对局条件。')
      : `还需${participationSteps(progress, run.legacyEconomy)}，结算后才算有效对局。`;
    return `<div class="reveal">
      ${revealResult(outcome)}
      <dl class="reveal-data"><div><dt>全箱真实估值</dt><dd class="mono">${outcome.value}</dd></div><div><dt>你的出价</dt><dd class="mono">${outcome.bid === null ? '放弃' : outcome.bid}</dd></div><div><dt>电脑最高价</dt><dd class="mono">${rivalPrice || '未出价'}</dd></div></dl>
      ${revealedItems(outcome.items)}
    </div><div class="decision"><h3 class="decision-title" data-help-topic="risk" data-help-detail="${safe(rewardSummary(state, now))}">撤离还是继续？</h3>
      <div class="decision-actions decision-fork">
        <div><span>现在撤离 · 净收益</span>${balance(game.runNet(run))}
          <button type="button" class="button primary" data-action="extract"><i data-icon="exit" aria-hidden="true"></i>撤离结算</button></div>
        <div><span>继续搜仓 · 下一轮</span>${riskText}<button type="button" class="button subtle" data-action="continue">继续搜仓</button></div>
      </div>${permit}<p class="form-note">${reward}</p>
    </div>`;
  }

  function participationSteps({ roundsLeft, hasQualifyingBid }, legacyEconomy) {
    const steps = [];
    if (roundsLeft) steps.push(`完成 ${roundsLeft} 轮`);
    if (!hasQualifyingBid) steps.push(legacyEconomy ? '提交 1 次有效出价' : `有 1 笔出价达到该箱起拍价 +${game.PARTICIPATION_BID_STEP} 筹码`);
    return steps.join('、');
  }

  function rewardSummary(state, now) {
    const { nextCoins } = game.participationStatus(state, now);
    const quota = nextCoins ? `今日下一场有效局 +${nextCoins} 光核币` : '今日参与奖及里程碑额度已用完';
    return `${quota} · 里程碑累计 ${state.milestoneRuns} 场`;
  }

  function sidebar(state) {
    const { run } = state;
    const total = game.cargoValue(run);
    const resolved = run.phase === 'decision' ? run.outcomes[run.outcomes.length - 1] : null;
    const budgets = run.rivalBudgeted ? game.rivalBalances(run) : null;
    return `<aside class="run-side" aria-label="货物与电脑竞价员">
      <section class="panel"><div class="panel-head"><h3>到手货箱</h3><span class="annot">${run.cargo.length} 箱 · 扣留 ${run.seized.length} 箱</span></div>
        <div class="stash-body"><dl class="stash-totals"><div><dt>当前货值</dt><dd>${amount(total)}</dd></div><div><dt>已付成本</dt><dd>${amount(run.spent)}</dd></div>
          ${run.recovered ? `<div><dt>盘查返还</dt><dd>${amount(run.recovered)}</dd></div>` : ''}
          <div class="stash-net"><dt>现在撤离净收益</dt><dd>${balance(game.runNet(run))}</dd></div></dl>
          <ul class="stash-list">${run.cargo.map(item => `<li><span>${safe(item.name)}</span><span class="mono">${item.value}</span></li>`).join('')}</ul>
          ${run.cargo.length ? '' : '<p class="stash-help">竞得的货物会显示在这里。</p>'}</div>
      </section>
      <section class="panel"><div class="panel-head"><h3>电脑竞价员</h3><span class="annot">${resolved ? '已揭标' : '报价封存'}</span></div>
        <ul class="rivals-list">${game.RIVALS.map((rival, index) => `<li><span class="avatar" aria-hidden="true">${rival.mark}</span><div><strong>${rival.name}</strong><small>${budgets ? rival.style + ' · 剩 ' + amount(budgets[index]) : '按开局规则出价'}</small></div><span class="mono">${resolved ? resolved.bids[index] || '观望' : '···'}</span></li>`).join('')}</ul>
      </section>
    </aside>`;
  }

  function board(state, bidDraft, scanSelection, now, scanning) {
    const { run } = state;
    const scenario = game.findScenario(run.scenarioId);
    const stages = Array.from({ length: game.ROUNDS }, (_, i) => `<li${i <= run.index ? ' class="filled"' : ''}></li>`).join('');
    const revealed = run.phase === 'decision';
    return `<div class="arena-hud" data-phase="${revealed ? 'decision' : 'bidding'}"><div class="hud-location"><span class="phase-light">${revealed ? '已揭标 · 决定去留' : '暗标开放 · 等你出价'}</span><h3>${safe(scenario.name)}</h3><div class="hud-stage"><span class="mono">第 ${run.index + 1} / ${game.ROUNDS} 轮</span><ol class="stages" aria-hidden="true">${stages}</ol></div></div>
      <div class="hud-stat hud-chips"><span>可用筹码</span><strong class="mono">${amount(game.chipsLeft(run))}</strong><small>净赚 ${game.CHIPS_PER_PROFIT_COIN} 筹码换 1 币</small></div>
      <div class="hud-stat hud-cargo"><span>带出净值 · 筹码</span>${balance(game.runNet(run))}<small>持有 ${run.cargo.length} 箱</small></div>
      <div class="hud-stat hud-clock"><span>撤离倒计时</span><time id="run-clock" aria-label="余下时间">06:00</time><small>剩余扫描 ${run.scans} 次</small></div></div>
      ${run.legacyEconomy ? '<p class="checkpoint">本局沿用开局时的拍品与参与条件，下次开局使用新版数值。</p>' : ''}
      <div class="board"><article class="panel arena-lot">${lotBanner(run.lots[run.index], revealed)}
        ${revealed ? decision(state, now) : auction(run, bidDraft, scanSelection, scanning)}</article>${sidebar(state)}</div>`;
  }

  function verdict(report) {
    if (report.net >= 250) return '满载撤离';
    if (report.net > 0) return '盈利撤离';
    if (report.net < 0) return '亏损撤离';
    return report.rounds === 0 ? '超时撤离' : '平账撤离';
  }

  function discussionSeed(mode, name, value, paid, submitted, net) {
    const title = paid != null && paid > value ? `这箱估值 ${value}，出了 ${paid}，你会压到多少？`
      : paid != null ? `这箱 ${paid} 拍下，值 ${value}。你会出多少？`
        : `错过这箱 ${value} 的货，你会怎么出价？`;
    const attachment = `${mode} · ${name} · 全箱真实估值 ${value} 筹码。我的暗标 ${submitted ?? '放弃'}，全局净收益 ${signed(net)} 筹码。`;
    return { title, attachment };
  }

  function soloDiscussion(report) {
    const hook = report.outcomes.reduce((best, round) => {
      const price = round.won ? round.bid : Math.max(...round.bids);
      const gap = Math.abs(round.value - price);
      return gap > best.gap ? { round, price, gap } : best;
    }, { gap: -1 });
    return discussionSeed('单人撤离', hook.round.name, hook.round.value, hook.round.won ? hook.price : null, hook.round.bid, report.net);
  }

  function settlement(report, state, now) {
    const scenario = game.findScenario(report.scenarioId);
    const note = report.reason === 'clock' ? outOfTime : report.reason === 'limit' ? '已完成全部 5 轮，仓库结算完成。' : '你选择带着现有货物撤离。';
    const share = report.rounds ? `<button type="button" class="button subtle" data-action="share-dialog" data-id="${safe(report.id)}">生成战报</button>` : '';
    const discuss = report.outcomes.length ? soloDiscussion(report) : null;
    const entryFee = report.entryFee ?? 0;
    const walletChange = report.bonus + report.participation - entryFee;
    const walletBreakdown = [
      ['筹码净收益', report.net, '筹码'],
      ['折算为盈利奖', report.bonus, '光核币'],
      ['参与奖', report.participation, '光核币'],
      [entryFee ? '入场费（开局已扣）' : '入场费（免费）', 0 - entryFee, '光核币'],
    ];
    const totals = [['带出货值', report.gross], ['盘查返还', report.recovered ?? 0], ['竞拍成本', report.spent]];
    const cargo = report.cargo.map(item => `<li><span>${safe(item.name)}</span><strong>${item.value}</strong></li>`);
    const seized = report.seized.map(item => `<li><span>${safe(item.name)}（盘查扣留）</span><strong class="negative">未带出</strong></li>`);
    const rounds = report.outcomes.length ? `<details class="history-detail"><summary>逐轮复盘</summary><ol class="round-history">${report.outcomes.map((round, index) => `<li><strong>第 ${index + 1} 轮 · ${safe(round.name)}</strong><br>全箱估值 ${round.value}，你的暗标 ${round.bid ?? '放弃'}，${round.winner === null ? '货箱流拍' : safe(round.winner) + '竞得'}。${revealedItems(round.items)}</li>`).join('')}</ol></details>` : '';
    const seconds = Math.floor(report.duration / 1000);
    const duration = `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
    const unlocks = report.newUnlocks?.length ? unlockDisplay(report.newUnlocks) : '';
    const legacy = report.legacyEconomy || report.eligible === undefined;
    const progress = game.participationProgress(report.outcomes, legacy);
    const participationNote = report.participation
      ? '本局已计入有效对局和里程碑。'
      : report.eligible ? '本局计入有效对局，结算时的当日参与奖和里程碑额度已用完。'
        : progress.eligible ? '本局参与奖按当时的结算规则记录。'
          : `本局参与条件还差${participationSteps(progress, legacy)}。`;
    return `<article class="panel settlement">
      <header class="settle-head"><div><div class="code mono">${safe(scenario.name)} · ${safe(report.id)} · ${report.rounds}/${game.ROUNDS} 轮 · ${duration}</div><h3 data-stage-title tabindex="-1">${verdict(report)}</h3><p>${note}</p></div><div class="settle-net"><small>本局钱包增减</small>${balance(walletChange)} <small>光核币</small></div></header>
      <div class="settle-body">${unlocks}${report.reason === 'limit' ? revealResult(report.outcomes[report.outcomes.length - 1], true) : ''}
        <section class="wallet-receipt" aria-labelledby="wallet-receipt-title">
          <h4 id="wallet-receipt-title" data-help-topic="receipt" data-help-detail="${safe(`${participationNote}${rewardSummary(state, now)}`)}">本局结算明细</h4>
          <dl class="wallet-breakdown">${walletBreakdown.map(([label, value, unit]) => `<div><dt>${label}</dt><dd>${balance(value)} <span>${unit}</span></dd></div>`).join('')}</dl>
        </section>
        <ul class="settle-metrics" aria-label="筹码净收益明细">${totals.map(([label, value]) => `<li><span>${label}</span><strong>${amount(value)}</strong> 筹码</li>`).join('')}</ul>
        <p class="settle-note">${participationNote}</p>
        <ul class="settlement-list">${cargo.concat(seized).join('')}</ul>
        ${rounds}
        ${discuss ? `<section class="battle-hook"><div><h4>这局最值得聊的一箱</h4><p>${safe(discuss.title)}</p></div><button type="button" class="button subtle" data-action="discuss-report" data-id="${safe(report.id)}">带这局去讨论</button></section>` : ''}
        <div class="settle-actions"><button type="button" class="button primary" data-action="choose-scenario">选择场景再开一局 <span aria-hidden="true">→</span></button>${share}<a href="#collection" data-nav="collection" class="button subtle">查看收藏室</a><a href="#supply" data-nav="supply" class="button subtle">查看活动补给</a><a href="#community" data-nav="community" class="button subtle">去交流站复盘</a>${report.rounds ? '<a href="#feedback" data-nav="feedback" class="button subtle">体验问卷</a>' : ''}</div>
      </div></article>`;
  }

  const rules = `<ol>
    <li><strong>选场景。</strong>入场费从光核币钱包扣除，按场景发放局内筹码。每局最多拍卖 ${game.ROUNDS} 个箱子，可扫描 2 次，查看物件品质、占格、可能品类和估价。</li>
    <li><strong>交暗标。</strong>每箱出价一次。报价最高的人拿下货物并支付，同价时电脑竞价员优先。你也可以放弃本箱。</li>
    <li><strong>选撤离。</strong>揭标后可带走全部现有货箱。卸货站持货进入第 2 至 5 轮的盘查概率依次为 ${game.RISK.map(rate => `${rate}%`).join('、')}。各档第 4、5 轮货箱估值和出红概率更高。进入这两轮若被扣留，结算时返还该箱估值的 ${Math.round(game.LATE_RECOVERY * 100)}%。护运签可保护本次通行，使用即消耗。</li>
    <li><strong>结算。</strong>第 ${game.ROUNDS} 轮结束或 6 分钟倒计时结束时自动撤离。净收益等于带出货值加盘查返还，再减竞拍成本。${profitCoinRule}。</li>
  </ol><p>完成至少 ${game.MIN_ELIGIBLE_ROUNDS} 轮、至少一笔有效出价达到该箱起拍价 +${game.PARTICIPATION_BID_STEP} 筹码，并完成结算，计作有效对局。每天前两场有效局分别发 ${game.PARTICIPATION_AWARDS.join('、')} 光核币并计入里程碑。空手和亏损均按同一额度发放。</p>`;

  root.DarkVaultViews = { TOPICS, amount, signed, safe, balance, scenarios, tasks, milestones, activityProgress, activityHub, hub,
    shop, scratch, slots, slotResult, topicList, reports, galleryStage, collection, collectibleDetail, board, scanDetails, settlement, verdict, discussionSeed, soloDiscussion, rules };
})(globalThis);
