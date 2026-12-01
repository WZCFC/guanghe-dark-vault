/* First solo run: all prompts point at the game's existing controls. */
(() => {
  'use strict';
  const arena = document.getElementById('arena');
  const note = document.createElement('aside');
  note.className = 'arena-coach';
  note.setAttribute('aria-label', '首局操作提示');
  note.innerHTML = '<span class="coach-copy" id="arena-coach-text" role="status"></span><button type="button"></button>';
  const copy = note.firstElementChild;
  const dismiss = note.lastElementChild;
  let owner, record, target, host, step;
  const cache = new Map();

  function load(name) {
    const key = 'dark-vault:arena-guide:1:' + (name ? 'account:' + name : 'guest');
    if (owner === key) return;
    hide();
    owner = key;
    try { record = JSON.parse(localStorage.getItem(key)); } catch { record = null; }
    record = record || cache.get(key) || {};
  }

  function save() {
    cache.set(owner, record);
    try { localStorage.setItem(owner, JSON.stringify(record)); } catch { /* Session fallback. */ }
  }

  function hide() {
    arena.querySelectorAll('.coach-target').forEach(control => {
      control.classList.remove('coach-target');
      const ids = (control.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== copy.id);
      if (ids.length) control.setAttribute('aria-describedby', ids.join(' '));
      else control.removeAttribute('aria-describedby');
    });
    note.remove();
    target = host = step = null;
  }

  function align() {
    if (!target?.isConnected || !note.isConnected) return;
    const origin = note.getBoundingClientRect();
    arena.querySelectorAll('.coach-target').forEach((control, index) => {
      const box = control.getBoundingClientRect();
      const x = box.left + box.width / 2 - origin.left;
      note.style.setProperty(index ? '--second-arrow-x' : '--arrow-x', Math.max(14, Math.min(origin.width - 14, x)) + 'px');
    });
  }
  const observer = window.ResizeObserver && new ResizeObserver(align);
  observer?.observe(arena);
  window.addEventListener('resize', align);

  function point(id, selector, row, text, last = false) {
    const next = arena.querySelector(selector);
    const after = arena.querySelector(row);
    if (!next || !after) return hide();
    if (step === id && target === next && host === after) return align();
    hide();
    target = next; host = after; step = id;
    const controls = id === 'decision' ? after.querySelectorAll('button') : [target];
    for (const control of controls) {
      control.classList.add('coach-target');
      control.setAttribute('aria-describedby', [control.getAttribute('aria-describedby'), copy.id].filter(Boolean).join(' '));
    }
    note.dataset.step = id;
    copy.textContent = text;
    dismiss.textContent = last ? '知道了' : '跳过引导';
    after.after(note);
    align();
    requestAnimationFrame(() => {
      if (step !== id || !note.isConnected || arena.hidden || document.querySelector('dialog[open]')) return;
      const top = target.getBoundingClientRect().top;
      const bottom = note.getBoundingClientRect().bottom;
      if (top < 8 || bottom > innerHeight - 12) {
        window.scrollBy(0, top < 8 ? top - 12 : Math.min(top - 12, bottom - innerHeight + 12));
      }
    });
  }

  function render(state, name) {
    load(name);
    const run = state.run;
    const report = state.history[0];
    if (record.done || arena.hidden) return hide();
    if (!run) {
      if (!report && !state.finished) return point('entry', '[data-action="arena-first-start"]', '[data-action="arena-first-start"]', '点这里，免费开第一局。');
      if (report && record.run === report.id) return point('receipt', '.settle-net', '.settle-head', '看钱包增减，入场费已计入。', true);
      return hide();
    }
    if (record.run !== run.id) {
      if (state.finished || report || record.run) return hide();
      record = {run: run.id, round: run.index};
      save();
    }
    if (run.index !== record.round) return hide();
    if (run.phase === 'decision') {
      return point('decision', '[data-action="extract"]', '.decision-fork', run.cargo.length ? '撤离带走货物，继续可能遇到盘查。' : '空手也能结算，或继续拍下一箱。');
    }
    const lot = run.lots[run.index];
    if (arena.querySelector('[data-scanning]')) return hide();
    if (!lot.scanned && run.scans > 0) return point('scan', '.scan-button', '.scan-row', '点扫描，看箱内货物。');
    if (lot.scanned && !record.inspected) return point('inspect', '.scan-grid', '.scan-grid', '点有编号的色块，看品质和估价。');
    if (arena.querySelector('#bid-value:disabled')) return point('pass', '[data-action="pass"]', '.auction-footer', '筹码不足，点这里放弃本箱。');
    point('bid', '#bid-form [type="submit"]', '.bid-controls', '填好价格再提交。拍到才扣筹码。');
  }

  dismiss.addEventListener('click', () => {
    const next = target;
    record.done = true;
    save();
    hide();
    if (next?.matches('button, input')) next.focus({preventScroll:true});
    else if (next) { next.setAttribute('tabindex', '-1'); next.focus({preventScroll:true}); }
  });

  window.addEventListener('storage', event => {
    if (event.key !== owner || !event.newValue) return;
    let incoming;
    try { incoming = JSON.parse(event.newValue); } catch { return; }
    if (!incoming || typeof incoming !== 'object') return;
    record = incoming;
    if (record.done) hide();
  });

  window.DarkVaultArenaCoach = {
    render, hide,
    inspect(state, name) {
      load(name);
      if (!record.done && state.run && record.run === state.run.id && !record.inspected) {
        record.inspected = true;
        save();
      }
    },
    replay(state, name) {
      load(name);
      record = {run: state.run?.id || state.history[0]?.id, round: state.run?.index || 0};
      save();
      render(state, name);
      note.scrollIntoView({block:'nearest'});
    }
  };
})();
