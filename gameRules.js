// gameRules.js: 게임별 규칙 데이터 및 공통 규칙 팝업(모달) 제어

const GAME_RULES = {
    "랜덤 뽑기": {
        summary: "참가자 중 무작위로 당첨자를 뽑아 마시는 기본 술게임",
        steps: [
            "방장이 뽑기 버튼을 누르면 참여 중인 인원 중 1명이 무작위로 당첨됩니다.",
            "왼쪽 명단에 개인별 누적 당첨 횟수와 최근 당첨 기록(3회)이 실시간으로 기록됩니다.",
            "수면방에 들어가 있는 인원은 뽑기 대상에서 제외됩니다."
        ],
        tip: "게임 중 자리를 비워야 할 때는 방장이 명단 옆 💤 버튼으로 수면방에 보낼 수 있습니다."
    },
    "주루마블": {
        summary: "주사위 1개로 보드판을 돌며 칸별 미션을 수행하는 술게임",
        steps: [
            "방장이 목표 바퀴 수(1~3바퀴 또는 무한)를 정하고, 원하는 칸 카드를 왼쪽 보드 영역에 넣고 개수를 조절해 시작합니다.",
            "차례가 되면 20초 안에 주사위를 굴려 말을 이동하고, 중앙에 뜬 미션을 수행한 뒤 본인이 [미션 완료 · 다음 턴]을 누릅니다.",
            "🌀 랜덤 워프 칸에 걸리면 무작위 칸으로 이동해 도착한 칸의 미션을 이어서 수행합니다.",,
            "🍾 술 적립 칸을 밟을 때마다 적립 술통에 1잔씩 쌓이며, 💣 적립 원샷 칸에 걸린 사람이 쌓인 술을 모두 마십니다.",
            "🏝️ 무인도에 걸리면 다음 1턴을 자동으로 쉬며, 목표 바퀴를 가장 먼저 완주한 사람이 나오면 순위표와 함께 종료됩니다."
        ],
        tip: "미션 수행 중 방장이 왼쪽 명단의 💤 버튼으로 수면방에 보내면 말이 잠시 숨겨지며 다음 사람에게 턴이 넘어갑니다."
    },
    "투표 게임": {
        summary: "소수결 밸런스 게임과 익명 인물 지목 투표를 번갈아 즐기는 게임",
        steps: [
            "출제자가 [⚖️ 소수결 밸런스] 또는 [🎯 인물 지목] 중 하나를 골라 질문을 출제합니다.",
            "소수결 밸런스: A와 B 중 더 적은 표를 받은 쪽(소수파)을 고른 사람들이 마십니다.",
            "인물 지목: 질문에 가장 어울리는 사람을 익명으로 투표해 최다 득표자가 마십니다.",
            "방장은 상단 바에서 투표 제한시간과 다음 출제자 규칙을 바꿀 수 있습니다."
        ],
        tip: "제한시간 안에 투표하지 않으면 자동으로 수면방으로 이동합니다."
    },
    "주사위 게임": {
        summary: "소주잔 5개와 주사위 하나로 정해진 병 수를 모두 비우는 게임",
        steps: [
            "방장이 목표 병 수(소주 1병 = 7잔)를 정해 시작하면 순서가 랜덤으로 배치됩니다.",
            "1~5 (빈 잔): 병에 술이 남아 있으면 해당 잔을 채우고 다음 사람에게 턴이 넘어갑니다.",
            "1~5 (술이 찬 잔): 술을 한 잔 마신 뒤 주사위를 한 번 더 굴립니다. (빈 잔이나 6이 나올 때까지 반복)",
            "6 등장: 진행 방향(→ ↔ ←)이 반대로 바뀌며, 바뀐 방향의 다음 사람에게 턴이 넘어갑니다.",
            "병이 모두 비면 빈 잔이 나와도 더 채워지지 않고 통과하며, 남은 잔을 모두 비우거나 방장이 [결과 보고 끝내기]를 누르면 종료됩니다."
        ],
        tip: "일반 턴은 20초, 술을 마시고 다시 굴리는 턴은 35초이며 시간 초과 시 수면방으로 이동합니다."
    }
};

let isModalInitialized = false;
let currentViewedGame = '';
let pendingChangedGame = '';

function normalizeGameName(rawGameName) {
    return (rawGameName || '').replace('(미구현)', '').trim();
}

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
    if (!modal || !titleEl || !summaryEl || !listEl || !tipEl) return;

    const cleanName = normalizeGameName(rawGameName);
    currentViewedGame = cleanName;
    hideChangeBanner();

    const rule = GAME_RULES[cleanName];
    listEl.innerHTML = '';

    if (rule) {
        titleEl.innerText = `📖 ${cleanName} 규칙`;
        summaryEl.innerText = rule.summary;

        rule.steps.forEach(stepText => {
            const li = document.createElement('li');
            li.innerText = stepText;
            listEl.appendChild(li);
        });

        if (rule.tip) {
            tipEl.style.display = 'block';
            tipEl.innerText = `💡 ${rule.tip}`;
        } else {
            tipEl.style.display = 'none';
        }
    } else {
        titleEl.innerText = `📖 ${cleanName || '게임'} 안내`;
        summaryEl.innerText = '아직 구현 중인 게임입니다.';
        const li = document.createElement('li');
        li.innerText = '업데이트가 완료되면 이곳에 자세한 규칙이 표시됩니다.';
        listEl.appendChild(li);
        tipEl.style.display = 'none';
    }

    modal.style.display = 'flex';
}

// 대기방에서 규칙 팝업을 열어둔 채 방장이 다른 게임으로 변경했을 때 호출
export function notifySelectedGameChanged(rawNewGameName) {
    const modal = document.getElementById('rules-modal');
    if (!modal || modal.style.display !== 'flex') return;

    const nextCleanName = normalizeGameName(rawNewGameName);
    if (!nextCleanName) return;

    // 방장이 다시 현재 보고 있는 게임으로 되돌린 경우 배너 숨김
    if (nextCleanName === currentViewedGame) {
        hideChangeBanner();
        return;
    }

    const card = document.getElementById('rules-modal-card');
    const banner = document.getElementById('rules-change-banner');
    const textEl = document.getElementById('rules-change-text');
    if (!banner || !textEl) return;

    pendingChangedGame = nextCleanName;
    textEl.innerText = `📢 방장이 [${nextCleanName}]으로 변경했어요!`;
    banner.style.display = 'flex';
    if (card) card.classList.add('has-game-change');

    // 연속으로 바꿀 때도 흔들림 애니메이션이 다시 실행되도록 리셋
    banner.classList.remove('is-alerting');
    void banner.offsetWidth;
    banner.classList.add('is-alerting');
}

export function closeGameRules() {
    const modal = document.getElementById('rules-modal');
    if (modal) {
        modal.style.display = 'none';
    }
    currentViewedGame = '';
    hideChangeBanner();
}