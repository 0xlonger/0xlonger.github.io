const tabs = document.getElementById('author-button-container');

if (tabs) {
    tabs.addEventListener('click', function (event) {
        const button = event.target.closest('button[data-author]');
        if (button) switchToSystem(button.dataset.author);
    });

    // 左右方向键在制作者之间切换
    tabs.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        const buttons = Array.from(tabs.querySelectorAll('button[data-author]'));
        const current = buttons.indexOf(document.activeElement);
        if (current === -1) return;
        event.preventDefault();
        const step = event.key === 'ArrowRight' ? 1 : -1;
        const next = buttons[(current + step + buttons.length) % buttons.length];
        next.focus();
        switchToSystem(next.dataset.author);
    });
}

function switchToSystem(author) {
    document.querySelectorAll('#author-button-container button[data-author]').forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.author === author));
    });

    document.querySelectorAll('.system-panel').forEach(function (panel) {
        panel.classList.toggle('hidden', panel.dataset.author !== author);
    });
}
