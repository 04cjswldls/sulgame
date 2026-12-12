// games/dice/diceUI.js: 주사위 게임 화면 렌더링 및 주사위 굴림 오버레이 연출 전담
import {
    SHOTS_PER_BOTTLE,
    OVERLAY_TOTAL_MS,
    normalizeSeats,
    normalizeCups,
    countFilledCups,
    formatBottleText,
    getOverlayVerdict,
    computeRanking
} from './diceRules.js';

const SOJU_GLASS_SVG = `
    <svg class="soju-glass-svg" viewBox="0 0 56 64" aria-hidden="true">
        <path class="glass-body" d="M8 8 L48 8 L42 54 C41.6 57.5 39 59 35 59 L21 59 C17 59 14.4 57.5 14 54 Z"/>
        <path class="glass-liquid" d="M11 22 L45 22 L41.5 49 L14.5 49 Z"/>
        <ellipse class="glass-liquid-top" cx="28" cy="22" rx="17" ry="3.2"/>
        <path class="glass-base" d="M14.5 49 L41.5 49 L41 53.5 C40.6 56.5 38.5 58 35 58 L21 58 C17.5 58 15.4 56.5 15 53.5 Z"/>
        <ellipse class="glass-rim" cx="28" cy="8" rx="20" ry="3.5"/>
        <path class="glass-outline" d="M8 8 L14 54 C14.4 57.5 17 59 21 59 L35 59 C39 59 41.6 57.5 42 54 L48 8"/>
        <line class="glass-shine" x1="15" y1="15" x2="18" y2="44"/>
    </svg>
`;

const DIE_PIP_MAP = {
    1: [4],
    2: [2, 6],
    3: [2, 4, 6],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8]
};

function renderDieFace(dieEl, value) {
    const activeCells = DIE_PIP_MAP[value] || DIE_PIP_MAP[1];
    dieEl.innerHTML = '';

    for (let i = 0; i < 9; i++) {
        const cell = document.createElement('div');
        cell.className = 'die-pip-cell';
        if (activeCells.includes(i)) {
            const pip = document.createElement('span');
            pip.className = value === 1 ? 'die-pip is-red' : 'die-pip';
            cell.appendChild(pip);
        }
        dieEl.appendChild(cell);
    }
}

export function createDiceUI(myNickname) {
    const bottleBadge = document.getElementById('dice-bottle-badge');
    const directionBadge = document.getElementById('dice-direction-badge');
    const timerBadge = document.getElementById('dice-timer-badge');

    const setupBox = document.getElementById('dice-phase-setup');
    const setupHost = document.getElementById('dice-setup-host');
    const setupWaiting = document.getElementById('dice-setup-waiting');
    const quickButtons = document.querySelectorAll('.dice-quick-btn');
    const bottleInput = document.getElementById('dice-bottle-input');
    const shotsPreview = document.getElementById('dice-setup-shots-preview');
    const startBtn = document.getElementById('dice-start-btn');

    const playingBox = document.getElementById('dice-phase-playing');
    const rollBtn = document.getElementById('dice-roll-btn');
    const earlyNewWrap = document.getElementById('dice-early-new-wrap');
    const earlyNewBtn = document.getElementById('dice-early-new-btn');
    const orderList = document.getElementById('dice-order-list');

    const finishedBox = document.getElementById('dice-phase-finished');
    const resultSummary = document.getElementById('dice-result-summary');
    const rankingList = document.getElementById('dice-ranking-list');
    const newGameBtn = document.getElementById('dice-new-game-btn');

    const rollOverlay = document.getElementById('dice-roll-overlay');
    const overlayDie = document.getElementById('dice-overlay-die');
    const overlayCaption = document.getElementById('dice-overlay-caption');
    const overlayVerdict = document.getElementById('dice-overlay-verdict');

    // 소주잔 5개 SVG 삽입 (Live Server 잘림 방지)
    const cupElements = {};
    for (let i = 1; i <= 5; i++) {
        const cupEl = document.querySelector(`.dice-cup[data-cup="${i}"]`);
        if (cupEl) {
            cupEl.innerHTML = `${SOJU_GLASS_SVG}<span class="dice-cup-num">${i}</span>`;
        }
        cupElements[i] = cupEl;
    }

    let lastFinishedKey = '';
    let overlayPlaying = false;
    let overlaySpinInterval = null;
    let overlayLandTimeout = null;
    let overlayCloseTimeout = null;

    function clearOverlayTimers() {
        if (overlaySpinInterval) { clearInterval(overlaySpinInterval); overlaySpinInterval = null; }
        if (overlayLandTimeout) { clearTimeout(overlayLandTimeout); overlayLandTimeout = null; }
        if (overlayCloseTimeout) { clearTimeout(overlayCloseTimeout); overlayCloseTimeout = null; }
    }

    function playRollOverlay(rollInfo, onComplete) {
        clearOverlayTimers();
        overlayPlaying = true;

        rollBtn.classList.remove('is-drink-btn', 'is-other-drink');
        rollOverlay.style.display = 'flex';
        rollOverlay.classList.remove('is-drink-hit');
        overlayDie.classList.remove('is-landed', 'is-six');
        overlayDie.classList.add('is-tumbling');
        overlayCaption.textContent = `${rollInfo.player}님이 주사위를 굴리는 중...`;
        overlayVerdict.className = '';
        overlayVerdict.textContent = '';

        let previewFace = Math.floor(Math.random() * 6) + 1;
        renderDieFace(overlayDie, previewFace);

        overlaySpinInterval = setInterval(() => {
            previewFace = (previewFace % 6) + 1;
            renderDieFace(overlayDie, previewFace);
        }, 70);

        overlayLandTimeout = setTimeout(() => {
            if (overlaySpinInterval) {
                clearInterval(overlaySpinInterval);
                overlaySpinInterval = null;
            }
            renderDieFace(overlayDie, rollInfo.value);
            overlayDie.classList.remove('is-tumbling');
            overlayDie.classList.toggle('is-six', rollInfo.value === 6);
            overlayDie.classList.add('is-landed');
            overlayCaption.textContent = `${rollInfo.player}님 🎲 ${rollInfo.value}`;

            const verdict = getOverlayVerdict(rollInfo);
            overlayVerdict.textContent = verdict.text;
            if (verdict.cls) overlayVerdict.classList.add(verdict.cls);

            if (rollInfo.outcome === 'drink' || rollInfo.outcome === 'finish') {
                rollOverlay.classList.add('is-drink-hit');
            }
        }, 450);

        overlayCloseTimeout = setTimeout(() => {
            rollOverlay.style.display = 'none';
            rollOverlay.classList.remove('is-drink-hit');
            overlayDie.classList.remove('is-tumbling', 'is-landed', 'is-six');
            overlayPlaying = false;
            if (onComplete) onComplete();
        }, OVERLAY_TOTAL_MS);
    }

    function syncSetupBottleUI(bottlesValue) {
        const num = Math.floor(Number(bottlesValue));
        const valid = Number.isFinite(num) && num >= 1 ? num : 0;

        quickButtons.forEach(btn => {
            btn.classList.toggle('is-active', Number(btn.dataset.bottles) === valid);
        });

        shotsPreview.textContent = valid > 0
            ? `(총 ${(valid * SHOTS_PER_BOTTLE).toLocaleString()}잔)`
            : '(1병 이상 입력하세요)';
    }

    function showPhase(phase) {
        setupBox.style.display = phase === 'setup' ? 'flex' : 'none';
        playingBox.style.display = phase === 'playing' ? 'flex' : 'none';
        finishedBox.style.display = phase === 'finished' ? 'flex' : 'none';
    }

    function renderSetupPhase({ awakePlayers, amIHost, amISleeping }) {
        bottleBadge.classList.remove('is-empty');
        bottleBadge.textContent = '🎲 주사위 게임 설정';
        directionBadge.style.display = 'none';
        timerBadge.style.display = 'none';

        if (amIHost && !amISleeping) {
            setupHost.style.display = 'flex';
            setupWaiting.style.display = 'none';
            startBtn.disabled = awakePlayers.length === 0;
            syncSetupBottleUI(bottleInput.value);
        } else {
            setupHost.style.display = 'none';
            setupWaiting.style.display = 'flex';
        }
    }

    function renderOrderList(seats, currentPlayer, direction, isDrinkReroll) {
        orderList.innerHTML = '';
        if (seats.length === 0) return;

        const arrowSymbol = direction === -1 ? '←' : '→';

        seats.forEach((name, idx) => {
            const item = document.createElement('div');
            item.className = 'dice-order-item';

            const seat = document.createElement('div');
            seat.className = 'dice-seat';
            if (name === myNickname) seat.classList.add('is-me');
            if (name === currentPlayer) {
                seat.classList.add(isDrinkReroll ? 'is-drinking' : 'is-turn');
            }
            seat.textContent = name;
            item.appendChild(seat);

            if (idx < seats.length - 1) {
                const arrow = document.createElement('span');
                arrow.className = 'dice-order-arrow';
                arrow.textContent = arrowSymbol;
                item.appendChild(arrow);
            }

            orderList.appendChild(item);
        });
    }

    function renderPlayingPhase({ gameData, amIHost, amISleeping }) {
        const seats = normalizeSeats(gameData.seats);
        const cups = normalizeCups(gameData.cups);
        const remaining = Number(gameData.remainingBottleShots || 0);
        const total = Number(gameData.totalShots || 0);
        const filledCount = countFilledCups(cups);
        const currentPlayer = gameData.currentPlayer || null;
        const isDrinkReroll = gameData.isDrinkReroll === true;
        const direction = gameData.direction === -1 ? -1 : 1;

        const isMyTurn = !amISleeping && currentPlayer === myNickname;
        const isMyDrink = isMyTurn && isDrinkReroll;

        if (remaining > 0) {
            bottleBadge.classList.remove('is-empty');
            bottleBadge.textContent = formatBottleText(remaining, total);
        } else {
            bottleBadge.classList.add('is-empty');
            bottleBadge.textContent = `🔥 병 소진! 남은 잔 ${filledCount}개`;
        }

        directionBadge.style.display = 'inline-block';
        directionBadge.textContent = direction === 1 ? '→ 정방향' : '← 역방향';

        for (let i = 1; i <= 5; i++) {
            cupElements[i]?.classList.toggle('is-full', cups[i]);
        }

        rollBtn.classList.remove('is-drink-btn', 'is-other-drink');
        if (!currentPlayer || seats.length === 0) {
            rollBtn.disabled = true;
            rollBtn.textContent = '대기 중';
        } else if (isMyDrink) {
            rollBtn.disabled = false;
            rollBtn.classList.add('is-drink-btn');
            rollBtn.textContent = '마시고 다시 굴리기';
        } else if (isMyTurn) {
            rollBtn.disabled = false;
            rollBtn.textContent = '🎲 주사위 굴리기';
        } else if (isDrinkReroll) {
            rollBtn.disabled = true;
            rollBtn.classList.add('is-other-drink');
            rollBtn.textContent = `${currentPlayer}님 마시는 중...`;
        } else {
            rollBtn.disabled = true;
            rollBtn.textContent = `${currentPlayer}님 차례`;
        }

        if (earlyNewWrap) {
            const showEarlyNew = remaining === 0 && amIHost && !amISleeping;
            earlyNewWrap.style.display = showEarlyNew ? 'flex' : 'none';
        }

        renderOrderList(seats, currentPlayer, direction, isDrinkReroll);
    }

    function renderFinishedPhase({ gameData, currentPlayers, amIHost, amISleeping }) {
        const endedEarly = gameData.endedEarly === true;

        bottleBadge.classList.remove('is-empty');
        bottleBadge.textContent = endedEarly
            ? `✅ 게임 종료 (${gameData.bottles}병 소진)`
            : `✅ 게임 종료 (${gameData.bottles}병 · 총 ${gameData.totalShots}잔)`;
        directionBadge.style.display = 'none';
        timerBadge.style.display = 'none';

        const finishedKey = `${gameData.gameId}:${gameData.turnNumber}`;
        if (lastFinishedKey !== finishedKey) {
            lastFinishedKey = finishedKey;

            resultSummary.textContent = endedEarly
                ? `🍾 ${gameData.bottles}병을 모두 비워 게임을 마무리했습니다!`
                : `🍾 ${gameData.bottles}병(${gameData.totalShots}잔)을 모두 비웠습니다!`;
            rankingList.innerHTML = '';

            const ranking = computeRanking(gameData.drinkCounts, currentPlayers);
            ranking.forEach(entry => {
                const row = document.createElement('div');
                row.className = entry.isTop ? 'dice-rank-row is-top' : 'dice-rank-row';

                const left = document.createElement('div');
                left.className = 'dice-rank-left';

                const rankSpan = document.createElement('span');
                rankSpan.className = 'dice-rank-num';
                rankSpan.textContent = `${entry.rank}위`;

                const nameSpan = document.createElement('span');
                nameSpan.textContent = entry.name === myNickname ? `${entry.name} (나)` : entry.name;

                left.appendChild(rankSpan);
                left.appendChild(nameSpan);

                const countSpan = document.createElement('span');
                countSpan.className = 'dice-rank-count';
                countSpan.textContent = `${entry.count}잔`;

                row.appendChild(left);
                row.appendChild(countSpan);
                rankingList.appendChild(row);
            });
        }

        newGameBtn.style.display = (amIHost && !amISleeping) ? 'inline-block' : 'none';
    }

    function hideTimer() {
        timerBadge.style.display = 'none';
    }

    function renderTimer(remainSec, isDrinkReroll) {
        timerBadge.style.display = 'inline-block';
        timerBadge.textContent = isDrinkReroll ? `🍻 ${remainSec}초` : `⏳ ${remainSec}초`;
        timerBadge.classList.toggle('is-drink', isDrinkReroll && remainSec > 5);
        timerBadge.classList.toggle('is-urgent', remainSec <= 5);
    }

    return {
        elements: { quickButtons, bottleInput, startBtn, rollBtn, earlyNewBtn, newGameBtn },
        isOverlayPlaying: () => overlayPlaying,
        clearOverlayTimers,
        playRollOverlay,
        syncSetupBottleUI,
        showPhase,
        renderSetupPhase,
        renderPlayingPhase,
        renderFinishedPhase,
        hideTimer,
        renderTimer
    };
}