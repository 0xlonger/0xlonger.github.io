/* 全站交互：主题、顶栏滚动状态、移动菜单、跳转链接 */
(function () {
    'use strict';

    var root = document.documentElement;
    var THEME_KEY = 'theme-preference';
    var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

    /* ---------------- 主题 ---------------- */

    function readTheme() {
        try {
            var value = localStorage.getItem(THEME_KEY);
            return value === 'light' || value === 'dark' ? value : null;
        } catch (error) {
            return null;
        }
    }

    function saveTheme(value) {
        try {
            if (value) {
                localStorage.setItem(THEME_KEY, value);
            } else {
                localStorage.removeItem(THEME_KEY);
            }
        } catch (error) {
            /* 隐私模式下忽略存储失败 */
        }
    }

    function applyTheme(value) {
        if (value === 'light' || value === 'dark') {
            root.setAttribute('data-theme', value);
        } else {
            root.removeAttribute('data-theme');
        }
    }

    // 尽早应用，减少主题闪烁
    applyTheme(readTheme());

    var THEME_ICONS = {
        system: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
        light: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
        dark: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/></svg>'
    };

    var THEME_NAMES = {
        system: '跟随系统',
        light: '浅色模式',
        dark: '深色模式'
    };

    function currentMode() {
        return readTheme() || 'system';
    }

    function effectiveMode() {
        return readTheme() || (darkQuery.matches ? 'dark' : 'light');
    }

    function renderThemeButton(button) {
        var mode = currentMode();
        button.innerHTML = THEME_ICONS[mode];
        button.setAttribute('aria-label', '切换主题，当前为' + THEME_NAMES[mode]);
        button.setAttribute('title', '当前：' + THEME_NAMES[mode] + '（实际显示' + (effectiveMode() === 'dark' ? '深色' : '浅色') + '），点击切换');
    }

    function setupTheme() {
        var button = document.getElementById('theme-toggle');
        if (!button) return;

        // 兼容旧标记：把 <a> 换成真正的 <button>
        if (button.tagName !== 'BUTTON') {
            var replacement = document.createElement('button');
            replacement.id = button.id;
            replacement.type = 'button';
            replacement.className = button.className;
            button.replaceWith(replacement);
            button = replacement;
        }

        renderThemeButton(button);

        button.addEventListener('click', function () {
            var next = currentMode() === 'system' ? 'light' : currentMode() === 'light' ? 'dark' : null;
            saveTheme(next);
            applyTheme(next);
            renderThemeButton(button);
        });

        var sync = function () {
            if (currentMode() === 'system') renderThemeButton(button);
        };
        if (darkQuery.addEventListener) {
            darkQuery.addEventListener('change', sync);
        } else if (darkQuery.addListener) {
            darkQuery.addListener(sync);
        }
    }

    /* ---------------- 顶栏 ---------------- */

    function setupHeader() {
        var navbar = document.querySelector('.navbar');
        if (!navbar) return;

        var syncScroll = function () {
            navbar.classList.toggle('is-scrolled', window.scrollY > 32);
        };
        syncScroll();
        window.addEventListener('scroll', syncScroll, { passive: true });

        var container = navbar.querySelector('.container');
        var menu = container ? container.querySelector(':scope > ul') : null;
        if (!container || !menu) return;

        if (!menu.id) menu.id = 'site-menu';

        var toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'nav-toggle';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-controls', menu.id);
        toggle.setAttribute('aria-label', '打开菜单');
        toggle.innerHTML = '<span></span><span></span><span></span>';
        container.appendChild(toggle);

        var scrim = document.createElement('div');
        scrim.className = 'nav-scrim';
        scrim.setAttribute('aria-hidden', 'true');
        document.body.appendChild(scrim);

        var isOpen = false;
        var desktopQuery = window.matchMedia('(min-width: 761px)');

        function focusableItems() {
            return Array.prototype.filter.call(
                navbar.querySelectorAll('a[href], button:not([disabled])'),
                function (el) {
                    return el.offsetParent !== null;
                }
            );
        }

        function setOpen(next, restoreFocus) {
            if (next === isOpen) return;
            isOpen = next;
            navbar.classList.toggle('is-open', next);
            scrim.classList.toggle('is-open', next);
            document.body.classList.toggle('nav-open', next);
            toggle.setAttribute('aria-expanded', String(next));
            toggle.setAttribute('aria-label', next ? '关闭菜单' : '打开菜单');

            if (next) {
                var first = menu.querySelector('a[href], button');
                if (first) first.focus();
            } else if (restoreFocus) {
                toggle.focus();
            }
        }

        toggle.addEventListener('click', function () {
            setOpen(!isOpen, false);
        });

        scrim.addEventListener('click', function () {
            setOpen(false, true);
        });

        menu.addEventListener('click', function (event) {
            if (event.target.closest('a')) setOpen(false, false);
        });

        document.addEventListener('keydown', function (event) {
            if (!isOpen) return;

            if (event.key === 'Escape') {
                event.preventDefault();
                setOpen(false, true);
                return;
            }

            if (event.key !== 'Tab') return;

            var items = focusableItems();
            if (!items.length) return;
            var first = items[0];
            var last = items[items.length - 1];

            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        });

        var closeOnDesktop = function () {
            if (desktopQuery.matches) setOpen(false, false);
        };
        if (desktopQuery.addEventListener) {
            desktopQuery.addEventListener('change', closeOnDesktop);
        } else if (desktopQuery.addListener) {
            desktopQuery.addListener(closeOnDesktop);
        }
    }

    /* ---------------- 首屏背景半速视差 ---------------- */

    function setupHeroParallax() {
        var hero = document.querySelector('.home-hero');
        var bg = hero ? hero.querySelector('.hero-bg') : null;
        if (!bg) return;

        var reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        var ticking = false;

        var sync = function () {
            ticking = false;
            if (reduceQuery.matches) {
                bg.style.setProperty('--hero-shift', '0px');
                return;
            }
            var rect = hero.getBoundingClientRect();
            // 首屏顶部越过视口顶部的距离，图片向下补一半，
            // 叠加容器自身的上移后，图片相对视口只滚动 0.5 倍距离
            var passed = Math.max(0, Math.min(-rect.top, rect.height));
            bg.style.setProperty('--hero-shift', (passed / 2).toFixed(2) + 'px');
        };

        var requestSync = function () {
            if (ticking) return;
            ticking = true;
            window.requestAnimationFrame(sync);
        };

        sync();
        window.addEventListener('scroll', requestSync, { passive: true });
        window.addEventListener('resize', requestSync, { passive: true });
        window.addEventListener('load', requestSync);
        if (reduceQuery.addEventListener) {
            reduceQuery.addEventListener('change', requestSync);
        } else if (reduceQuery.addListener) {
            reduceQuery.addListener(requestSync);
        }
    }

    /* ---------------- 其他 ---------------- */

    function setupSkipLink() {
        var main = document.getElementById('main');
        if (!main || document.querySelector('.skip-link')) return;

        main.setAttribute('tabindex', '-1');

        var skip = document.createElement('a');
        skip.className = 'skip-link';
        skip.href = '#main';
        skip.textContent = '跳到主要内容';
        document.body.insertBefore(skip, document.body.firstChild);
    }

    function setupExternalLinks() {
        document.querySelectorAll('a[target="_blank"]').forEach(function (link) {
            var rel = link.getAttribute('rel') || '';
            if (rel.indexOf('noopener') === -1) {
                link.setAttribute('rel', (rel ? rel + ' ' : '') + 'noopener');
            }
        });
    }

    function setupPlaceholderLinks() {
        document.addEventListener('click', function (event) {
            var link = event.target.closest('a[href="#"]');
            if (link) event.preventDefault();
        });
    }

    function init() {
        setupTheme();
        setupHeader();
        setupHeroParallax();
        setupSkipLink();
        setupExternalLinks();
        setupPlaceholderLinks();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
