// js/ui/rulesModal.js: 공통 게임 규칙 팝업(모달) 제어 전담
import { normalizeGameName, getGameConfig } from '../core/gameRegistry.js';

let isModalInitialized = false;
let currentViewedGame = '';
let pendingChangedGame = '';

function hideChangeBanner() {
    pendingChangedGame = '';
    const card = document.getElementById('rules-modal-card');
    const banner = document.getElementById('rules-change-banner');

    if (card) card.classList.remove('has-game-change');
    if (banner) {
        banner.style.display = 'none';
        banner.classList.remove('is-alerting');
    }
}

export function initRulesModal() {
    if (isModalInitialized) return;

    const modal = document.getElementById('rules-modal');
    const closeIconBtn = document.getElementById('rules-modal-close-x');
    const closeFooterBtn = document.getElementById('rules-modal-close-btn');
    const changeBtn = document.getElementById('rules-change-btn');
    if (!modal) return;

    if (closeIconBtn) closeIconBtn.addEventListener('click', closeGameRules);
    if (closeFooterBtn) closeFooterBtn.addEventListener('click', closeGameRules);

    if (changeBtn) {
        changeBtn.addEventListener('click', () => {
            if (pendingChangedGame) {
                openGameRules(pendingChangedGame);
            }
        });
    }

    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeGameRules();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.style.display === 'flex') {
            closeGameRules();
        }
    });

    isModalInitialized = true;
}

export function openGameRules(rawGameName) {
    initRulesModal();

    const modal = document.getElementById('rules-modal');
    const titleEl = document.getElementById('rules-modal-title');
    const summaryEl = document.getElementById('rules-modal-summary');
    const listEl = document.getElementById('rules-modal-list');
    const tipEl = document.getElementById('rules-modal-tip');
    const hostDetailsEl = document.getElementById('rules-modal-host');
    const hostListEl = document.getElementById('rules-modal-host-list');
    if (!modal || !titleEl || !summaryEl || !listEl || !tipEl) return;

    const cleanName = normalizeGameName(rawGameName);
    currentViewedGame = cleanName;
    hideChangeBanner();

    const rule = getGameConfig(cleanName)?.rules || null;
    listEl.innerHTML = '';

    if (hostDetailsEl && hostListEl) {
        hostDetailsEl.open = false;
        hostListEl.innerHTML = '';
        hostDetailsEl.style.display = 'none';
    }

    if (rule) {
        titleEl.textContent = `${cleanName} 규칙`;
        summaryEl.textContent = rule.summary;

        rule.steps.forEach(stepText => {
            const li = document.createElement('li');
            li.textContent = stepText;
            listEl.appendChild(li);
        });

        if (rule.tip) {
            tipEl.style.display = 'block';
            tipEl.textContent = `TIP · ${rule.tip}`;
        } else {
            tipEl.style.display = 'none';
        }

        if (hostDetailsEl && hostListEl && Array.isArray(rule.hostSteps) && rule.hostSteps.length > 0) {
            rule.hostSteps.forEach(hostText => {
                const li = document.createElement('li');
                li.textContent = hostText;
                hostListEl.appendChild(li);
            });
            hostDetailsEl.style.display = 'block';
        }
    } else {
        titleEl.textContent = `${cleanName || '게임'} 안내`;
        summaryEl.textContent = '아직 구현 중인 게임입니다.';
        const li = document.createElement('li');
        li.textContent = '업데이트가 완료되면 이곳에 자세한 규칙이 표시됩니다.';
        listEl.appendChild(li);
        tipEl.style.display = 'none';
    }

    modal.style.display = 'flex';
}

export function notifySelectedGameChanged(rawNewGameName) {
    const modal = document.getElementById('rules-modal');
    if (!modal || modal.style.display !== 'flex') return;

    const nextCleanName = normalizeGameName(rawNewGameName);
    if (!nextCleanName) return;

    if (nextCleanName === currentViewedGame) {
        hideChangeBanner();
        return;
    }

    const card = document.getElementById('rules-modal-card');
    const banner = document.getElementById('rules-change-banner');
    const textEl = document.getElementById('rules-change-text');
    if (!banner || !textEl) return;

    pendingChangedGame = nextCleanName;
    textEl.textContent = `방장이 [${nextCleanName}]으로 변경했어요!`;
    banner.style.display = 'flex';
    if (card) card.classList.add('has-game-change');

    banner.classList.remove('is-alerting');
    void banner.offsetWidth;
    banner.classList.add('is-alerting');
}

export function closeGameRules() {
    const modal = document.getElementById('rules-modal');
    const hostDetailsEl = document.getElementById('rules-modal-host');
    if (modal) {
        modal.style.display = 'none';
    }
    if (hostDetailsEl) {
        hostDetailsEl.open = false;
    }
    currentViewedGame = '';
    hideChangeBanner();
}