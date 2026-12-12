// js/core/themeManager.js: 멀티 테마 전환, localStorage 저장, 좌측 하단 테마 선택기 UI
const STORAGE_KEY = 'alcohol_game_theme';
const DEFAULT_THEME_ID = 'navy';

export const THEMES = [
    {
        id: 'navy',
        name: '네이비',
        icon: '🌙',
        desc: '기본 다크',
        swatches: ['#090f1e', '#131d33', '#bae6fd']
    },
    {
        id: 'cream',
        name: '크림',
        icon: '☀️',
        desc: '따뜻한 라이트',
        swatches: ['#f5f1e8', '#ffffff', '#fde08d']
    },
    {
        id: 'wine',
        name: '와인',
        icon: '🍷',
        desc: '감성 다크',
        swatches: ['#130b14', '#211424', '#fbcfe8']
    }
];

function isValidTheme(id) {
    return THEMES.some(theme => theme.id === id);
}

export function getSavedTheme() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && isValidTheme(saved)) return saved;
    } catch (_) {
        // 프라이빗 모드 등 storage 제한 시 기본 테마 사용
    }
    return DEFAULT_THEME_ID;
}

export function applyTheme(themeId) {
    const validId = isValidTheme(themeId) ? themeId : DEFAULT_THEME_ID;
    document.documentElement.dataset.theme = validId;

    try {
        localStorage.setItem(STORAGE_KEY, validId);
    } catch (_) {
        // 저장 실패 무시
    }

    return validId;
}

export function initThemeManager() {
    let activeThemeId = applyTheme(getSavedTheme());

    if (document.getElementById('theme-switcher')) return;

    const root = document.createElement('div');
    root.id = 'theme-switcher';

    const popover = document.createElement('div');
    popover.id = 'theme-popover';
    popover.setAttribute('role', 'menu');

    const title = document.createElement('div');
    title.className = 'theme-popover-title';
    title.textContent = '테마 선택';
    popover.appendChild(title);

    const optionsWrap = document.createElement('div');
    optionsWrap.className = 'theme-options-list';
    popover.appendChild(optionsWrap);

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.id = 'theme-toggle-btn';
    toggleBtn.setAttribute('aria-label', '테마 선택');
    toggleBtn.setAttribute('aria-expanded', 'false');

    const optionButtons = new Map();

    function syncUI() {
        const current = THEMES.find(t => t.id === activeThemeId) || THEMES[0];
        toggleBtn.textContent = current.icon;
        toggleBtn.title = `현재 테마: ${current.name} (클릭해서 변경)`;

        optionButtons.forEach((btn, id) => {
            btn.classList.toggle('is-active', id === activeThemeId);
        });
    }

    function setOpen(open) {
        root.classList.toggle('is-open', open);
        toggleBtn.setAttribute('aria-expanded', String(open));
    }

    THEMES.forEach(theme => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'theme-option-btn';

        const left = document.createElement('div');
        left.className = 'theme-option-left';

        const iconSpan = document.createElement('span');
        iconSpan.className = 'theme-option-icon';
        iconSpan.textContent = theme.icon;

        const textWrap = document.createElement('div');
        textWrap.className = 'theme-option-text';

        const nameEl = document.createElement('strong');
        nameEl.textContent = theme.name;

        const descEl = document.createElement('span');
        descEl.textContent = theme.desc;

        textWrap.appendChild(nameEl);
        textWrap.appendChild(descEl);
        left.appendChild(iconSpan);
        left.appendChild(textWrap);

        const swatches = document.createElement('div');
        swatches.className = 'theme-option-swatches';
        theme.swatches.forEach(color => {
            const dot = document.createElement('span');
            dot.className = 'theme-swatch-dot';
            dot.style.backgroundColor = color;
            swatches.appendChild(dot);
        });

        btn.appendChild(left);
        btn.appendChild(swatches);

        btn.addEventListener('click', () => {
            activeThemeId = applyTheme(theme.id);
            syncUI();
            setOpen(false);
        });

        optionButtons.set(theme.id, btn);
        optionsWrap.appendChild(btn);
    });

    toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setOpen(!root.classList.contains('is-open'));
    });

    document.addEventListener('pointerdown', (e) => {
        if (root.classList.contains('is-open') && !root.contains(e.target)) {
            setOpen(false);
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && root.classList.contains('is-open')) {
            setOpen(false);
        }
    });

    root.appendChild(popover);
    root.appendChild(toggleBtn);
    document.body.appendChild(root);

    syncUI();
}