(function battleDiscussions() {
  'use strict';
  const page = document.querySelector('#community');
  const root = document.querySelector('#battle-discussions');
  const { safe } = window.DarkVaultViews;
  const api = '/api/discussions';
  const draftKey = 'guanghe-discussion-draft-v1';
  const authorKey = 'guanghe-discussion-author';
  const makeId = () => window.crypto.randomUUID().replaceAll('-', '');
  let audienceToken = '';
  let draft = null;
  let loadedThread = null;
  let loadCount = 0;
  let publishing = false;
  try {
    audienceToken = localStorage.getItem(authorKey) ?? '';
    draft = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
  } catch {}

  root.innerHTML = `<article class="panel discussion-desk">
    <div class="discussion-head"><div class="forum-heading"><h2>战报讨论</h2><span id="forum-count" hidden></span></div><div>
      <button type="button" class="button subtle small" data-forum="refresh">刷新</button>
      <button type="button" class="button primary small" data-forum="compose">发起讨论</button>
    </div></div>
    <div id="forum-composer" hidden></div>
    <p id="forum-status" role="status"></p>
    <div id="forum-content"></div>
  </article>`;
  const composer = root.querySelector('#forum-composer');
  const status = root.querySelector('#forum-status');
  const content = root.querySelector('#forum-content');
  const threadId = () => location.hash.match(/^#community\/([a-f0-9]{32})$/)?.[1] ?? '';
  const author = id => `玩家 ${safe(id.slice(0, 6).toUpperCase())}`;
  const count = root.querySelector('#forum-count');
  const stamp = value => new Intl.DateTimeFormat('zh-CN', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', timeZone:'Asia/Shanghai'}).format(value);
  const heading = () => content.querySelector('[data-forum-title]');

  function stash() {
    try {
      if (draft) sessionStorage.setItem(draftKey, JSON.stringify(draft));
      else sessionStorage.removeItem(draftKey);
    } catch {}
  }

  function compose(seed = {}) {
    if (!draft?.body.trim()) {
      draft = { id: makeId(), title: seed.title ?? '', body: '', attachment: seed.attachment ?? '' };
      stash();
    }
    if (location.hash !== '#community') location.hash = 'community';
    drawComposer();
    requestAnimationFrame(() => composer.querySelector(draft?.title ? 'textarea' : 'input')?.focus());
  }

  function drawComposer() {
    composer.hidden = !draft;
    if (!draft) {
      composer.replaceChildren();
      return;
    }
    composer.innerHTML = `<form class="discussion-form" data-forum-form="thread">
      <label for="discussion-title">讨论标题</label><input id="discussion-title" name="title" maxlength="60" value="${safe(draft.title)}" required>
      ${draft.attachment ? `<p class="battle-attachment">${safe(draft.attachment)}</p>` : ''}
      <label for="discussion-body">你的判断</label><textarea id="discussion-body" name="body" maxlength="500" rows="3" required placeholder="你当时为什么这样出价？">${safe(draft.body)}</textarea>
      <div class="discussion-actions"><button type="submit" class="button primary">公开发布</button>
        <button type="button" class="button subtle" data-forum="discard">取消</button></div>
    </form>`;
  }

  async function request(route, options) {
    let response, data;
    try {
      response = await fetch(api + route, { ...options, signal: AbortSignal.timeout(9000) });
      data = await response.json();
    } catch { throw new Error('交流站连接暂不可用，请稍后重试。'); }
    if (!response.ok) throw new Error(data.message ?? '交流站暂不可用。');
    return data;
  }

  function drawFeed({ threads }) {
    count.hidden = false;
    count.textContent = `最近 ${threads.length} 篇`;
    content.innerHTML = threads.length ? `<ul class="thread-feed">${threads.map(thread => `<li>
      <div class="thread-by"><i class="sender-mark" aria-hidden="true"></i>${author(thread.author)}<time datetime="${new Date(thread.created).toISOString()}">${stamp(thread.created)}</time></div>
      <a href="#community/${safe(thread.id)}"><strong>${safe(thread.title)}</strong><span>${thread.replies} 条回复</span></a>
      <p>${safe(thread.body)}</p></li>`).join('')}</ul>`
      : '<div class="discussion-empty feed-empty"><i class="receiver" aria-hidden="true"></i><strong>等第一份战报</strong><p>哪一箱最难估价？把你的出价发出来，邀请玩家一起复盘。</p></div>';
  }

  function drawThread({ thread, replies }, draftReply = '') {
    count.hidden = true;
    content.innerHTML = `<a class="text-button" href="#community">返回全部讨论</a>
      <h3 data-forum-title tabindex="-1">${safe(thread.title)}</h3><div class="thread-by"><i class="sender-mark" aria-hidden="true"></i>${author(thread.author)}<time>${stamp(thread.created)}</time></div>
      ${thread.attachment ? `<p class="battle-attachment">${safe(thread.attachment)}</p>` : ''}
      <p class="discussion-post">${safe(thread.body)}</p>
      <h4>玩家回复</h4>
      ${replies.length ? `<ol class="thread-replies">${replies.map(reply => `<li><div class="thread-by"><i class="sender-mark" aria-hidden="true"></i>${author(reply.author)}<time>${stamp(reply.created)}</time></div><p>${safe(reply.body)}</p></li>`).join('')}</ol>`
        : '<p class="discussion-empty">还没有回复。说说你会出多少。</p>'}
      <form class="discussion-form" data-forum-form="reply" data-thread="${safe(thread.id)}">
        <label for="discussion-reply">你的回复</label><textarea id="discussion-reply" name="body" rows="2" maxlength="500" required>${safe(draftReply)}</textarea>
        <div><button type="submit" class="button primary">发布回复</button></div>
      </form>`;
  }

  async function load(force = false) {
    if (page.hidden) return;
    const id = threadId();
    if (!force && loadedThread === id) return;
    if (!force && loadedThread !== null) window.DarkVaultFx.transition();
    loadedThread = id;
    const generation = ++loadCount;
    const previousInput = content.querySelector('textarea');
    const previousReply = previousInput?.form.dataset.thread === id ? previousInput.value : '';
    if (!force) { count.hidden = true; content.replaceChildren(); }
    content.setAttribute('aria-busy', 'true');
    status.textContent = '正在加载讨论…';
    try {
      const data = await request(id ? '?id=' + id : '');
      if (generation !== loadCount) return;
      if (id) {
        drawThread(data, content.querySelector('textarea')?.value ?? previousReply);
        if (!force) heading()?.focus({ preventScroll: true });
      } else drawFeed(data);
      status.textContent = '';
    } catch (error) {
      if (generation === loadCount) { loadedThread = null; status.textContent = error.message; }
    } finally {
      if (generation === loadCount) content.removeAttribute('aria-busy');
    }
  }

  root.addEventListener('input', event => {
    if (event.target.closest('[data-forum-form="thread"]') && draft) {
      draft[event.target.name] = event.target.value;
      stash();
    }
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-forum]');
    if (!button || publishing) return;
    if (button.dataset.forum === 'compose') {
      if (!draft) compose();
      else composer.querySelector('input')?.focus();
    }
    if (button.dataset.forum === 'discard') {
      draft = null;
      stash();
      drawComposer();
    }
    if (button.dataset.forum === 'refresh') void load(true);
  });
  root.addEventListener('submit', async event => {
    const form = event.target.closest('[data-forum-form]');
    if (!form) return;
    event.preventDefault();
    if (publishing) return;
    publishing = true;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    const originalLabel = button.textContent;
    button.textContent = '正在发布…';
    const isThread = form.dataset.forumForm === 'thread';
    try {
      if (!audienceToken) {
        audienceToken = makeId();
        try { localStorage.setItem(authorKey, audienceToken); } catch {}
      }
      const values = Object.fromEntries(new FormData(form));
      const data = await request('', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...values, id: isThread ? draft.id : (form.dataset.replyId ||= makeId()), token: audienceToken,
          ...(isThread ? { attachment: draft.attachment } : { threadId: form.dataset.thread }),
        }),
      });
      if (isThread) {
        draft = null;
        stash();
        drawComposer();
        location.hash = 'community/' + data.thread.id;
      } else if (threadId() === data.thread.id) {
        ++loadCount;
        content.removeAttribute('aria-busy');
        drawThread(data);
        window.DarkVaultFx.confirm(content.querySelector('.thread-replies > li:last-child'), 'posted');
        content.querySelector('textarea')?.focus({ preventScroll: true });
        status.textContent = '回复已发布。';
      }
    } catch (error) {
      status.textContent = error.message || '发布暂未完成，请重试。';
    } finally {
      button.disabled = false;
      button.textContent = originalLabel;
      publishing = false;
    }
  });

  document.addEventListener('vault-screen', () => {
    if (page.hidden) { loadedThread = null; ++loadCount; }
    else void load();
  });
  drawComposer();
  void load();
  window.DarkVaultDiscussions = { compose };
})();
