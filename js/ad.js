fetch('/partials/ad.html')
  .then(response => response.text())
  .then(data => {
    document.getElementById('ad').innerHTML = data;
    initLongerMC();
  })
  .catch(error => {
    console.error('Error loading ad:', error);
  })

// 官方推荐：LongerMC 推荐卡（复制地址 + 实时状态）
function initLongerMC() {
  const card = document.getElementById('lmc');
  if (!card) return;

  // 所有复制按钮：地址卡 + 底部「服务器地址」统计卡
  card.querySelectorAll('[data-lmc-copy]').forEach(button => {
    const label = button.querySelector('[data-lmc-copy-label]');
    const original = label ? label.textContent : '';
    let timer = null;

    button.addEventListener('click', () => {
      const text = button.dataset.lmcCopy || '';

      const show = ok => {
        if (label) label.textContent = ok ? '已复制' : '请手动复制';
        button.classList.toggle('is-copied', ok);
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (label) label.textContent = original;
          button.classList.remove('is-copied');
        }, 1800);
      };

      copyText(text).then(() => show(true), () => show(false));
    });
  });

  const stateText = card.querySelector('.lmc-state-text');
  const liveText = card.querySelector('.lmc-live-text');
  const liveCountWrap = card.querySelector('.lmc-live-count');
  const liveCount = card.querySelector('.lmc-live-count b');
  const playersValue = card.querySelector('.lmc-stat-players');
  const versionValue = card.querySelector('.lmc-stat-version');
  const motd = card.querySelector('.lmc-motd');

  // 去掉 Minecraft 格式化代码（§a、§l 之类）
  const clean = value => String(value == null ? '' : value).replace(/§./g, '').trim();

  const loadStatus = () => {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 10000);

    fetch('https://api.mcsrvstat.us/3/play.mc.longer.xin', {
      signal: ctrl.signal,
      cache: 'no-store'
    })
      .then(response => {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then(data => {
        clearTimeout(timeout);

        const isOnline = !!data.online;
        const players = data.players || {};
        const online = Number(players.online) || 0;
        const max = Number(players.max) || 0;

        card.dataset.state = isOnline ? 'on' : 'off';

        if (stateText) stateText.textContent = isOnline ? '在线' : '离线';
        if (liveText) liveText.textContent = isOnline ? '服务器在线' : '服务器维护中';
        if (liveCount) liveCount.textContent = String(online);
        if (liveCountWrap) liveCountWrap.hidden = !isOnline;
        if (playersValue) playersValue.textContent = max > 0 ? online + ' / ' + max : String(online);

        // 版本号以接口返回为准（可能带格式化代码）
        if (versionValue && data.version) {
          const version = clean(data.version);
          versionValue.textContent = version || '1.21.11';
        }

        // MOTD（clean 行数组 / 单行字符串）
        const lines = data.motd && data.motd.clean;
        let motdText = '';
        if (Array.isArray(lines)) {
          motdText = lines.map(clean).filter(Boolean).join(' · ');
        } else if (typeof lines === 'string') {
          motdText = clean(lines);
        }
        if (motd && motdText) motd.textContent = motdText;
      })
      .catch(() => {
        clearTimeout(timeout);
        card.dataset.state = 'unknown';
        if (stateText) stateText.textContent = '状态未知';
        if (liveText) liveText.textContent = '服务器状态未知';
        if (liveCountWrap) liveCountWrap.hidden = true;
      });
  };

  // 卡片快滚到眼前时才请求一次，拿不到就不显示
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      io.disconnect();
      loadStatus();
    }, { rootMargin: '200px' });
    io.observe(card);
  } else {
    loadStatus();
  }
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return fallbackCopy(text);
}

function fallbackCopy(text) {
  return new Promise((resolve, reject) => {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.cssText = 'position: fixed; top: -1000px; opacity: 0;';
    document.body.appendChild(textarea);
    textarea.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    textarea.remove();
    ok ? resolve() : reject(new Error('copy failed'));
  });
}
