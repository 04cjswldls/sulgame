// games/nunchi/nunchiUI.js: 눈치 게임 4단계 화면, 블라인드 펄스, Space 단축키, 결과 복기 전담
import { getPlayerColor, getFallbackColorIndex } from '../../js/core/playerColor.js';
import {
    MIN_PLAY_PLAYERS,
    RECOMMENDED_PLAYERS,
    normalizeArray,
    sanitizeSettings,
    getDifficultyInfo,
    computeTimeLimitSec
} from './nunchiRules.js';

export function createNunchiUI({ myNickname, onSettingsChange, onStartRound, onShout }) {
    const hostBar = document.getElementById('nunchi-host-bar');
    const modeButtons = document.querySelectorAll('.nunchi-mode-btn');
    const diffButtons = document.querySelectorAll('.nunchi-diff-btn');
    const bombCheckbox = document.getElementById('nunchi-bomb-checkbox');

    const statusText = document.getElementById('nunchi-status-text');
    const ruleChipsEl = document.getElementById('nunchi-rule-chips');
    const remainBadge = document.getElementById('nunchi-remain-badge');
    const timerBadge = document.getElementById('nunchi-timer-badge');

    const setupBox = document.getElementById('nunchi-phase-setup');
    const setupTitle = document.getElementById('nunchi-setup-title');
    const setupSub = document.getElementById('nunchi-setup-sub');
    const playerGuide = document.getElementById('nunchi-player-guide');
    const setupWait = document.getElementById('nunchi-setup-wait');
    const startBtn = document.getElementById('nunchi-start-btn');

    const countdownBox = document.getElementById('nunchi-phase-countdown');
    const countdownMode = document.getElementById('nunchi-countdown-mode');
    const countdownRules = document.getElementById('nunchi-countdown-rules');
    const countdownNumber = document.getElementById('nunchi-countdown-number');

    const runningBox = document.getElementById('nunchi-phase-running');
    const normalBoard = document.getElementById('nunchi-normal-board');
    const nextBanner = document.getElementById('nunchi-next-banner');
    const shoutCardsEl = document.getElementById('nunchi-shout-cards');

    const blindBoard = document.getElementById('nunchi-blind-board');
    const blindPulseBox = document.getElementById('nunchi-blind-pulse-box');
    const blindStatus = document.getElementById('nunchi-blind-status');
    const blindSub = document.getElementById('nunchi-blind-sub');
    const myBlindProgress = document.getElementById('nunchi-my-blind-progress');

    const shoutBtn = document.getElementById('nunchi-shout-btn');
    const actionHint = document.getElementById('nunchi-action-hint');

    const finishedBox = document.getElementById('nunchi-phase-finished');
    const resultBanner = document.getElementById('nunchi-result-banner');
    const losersSection = document.getElementById('nunchi-losers-section');
    const losersGrid = document.getElementById('nunchi-losers-grid');
    const bombRevealBox = document.getElementById('nunchi-bomb-reveal-box');
    const timelineList = document.getElementById('nunchi-timeline-list');
    const resultFooterNote = document.getElementById('nunchi-result-footer-note');
    const nextRoundBtn = document.getElementById('nunchi-next-round-btn');

    let latestSettings = sanitizeSettings({});
    let canShoutNow = false;
    let activeRunRound = 0;
    let localPendingAtCount = -1;
    let lastNormalCardsKey = '';
    let lastBlindShoutCount = 0;
    let blindFlashTimer = null;
    let lastFinishedKey = '';

    function resolveColor(name, currentPlayers) {
        const idx = currentPlayers?.[name]?.colorIndex;
        return getPlayerColor(Number.isInteger(idx) ? idx : getFallbackColorIndex(name));
    }

    function emitSettings(partial) {
        latestSettings = sanitizeSettings({ ...latestSettings, ...partial });
        onSettingsChange(latestSettings);
    }

    function renderRuleChips({ mode, difficulty, bombEnabled }) {
        ruleChipsEl.innerHTML = '';

        const modeChip = document.createElement('span');
        modeChip.className = `nunchi-chip${mode === 'blind_double' ? ' is-blind' : ''}`;
        modeChip.textContent = mode === 'blind_double' ? '🙈 블라인드 더블' : '🙋 기본 모드';
        ruleChipsEl.appendChild(modeChip);

        const diffChip = document.createElement('span');
        diffChip.className = 'nunchi-chip';
        diffChip.textContent = `⚡ ${getDifficultyInfo(difficulty).label}`;
        ruleChipsEl.appendChild(diffChip);

        if (bombEnabled) {
            const bombChip = document.createElement('span');
            bombChip.className = 'nunchi-chip is-bomb';
            bombChip.textContent = '💣 비밀 폭탄';
            ruleChipsEl.appendChild(bombChip);
        }
    }

    function triggerBlindFlash() {
        if (!blindPulseBox) return;
        if (blindFlashTimer) clearTimeout(blindFlashTimer);
        blindPulseBox.classList.remove('is-flash');
        void blindPulseBox.offsetWidth; // 리플로우로 애니메이션 재실행
        blindPulseBox.classList.add('is-flash');
        blindStatus.textContent = '⚡ 누군가 외쳤습니다!';

        blindFlashTimer = setTimeout(() => {
            blindPulseBox.classList.remove('is-flash');
            blindStatus.textContent = '블라인드 더블 진행 중';
            blindFlashTimer = null;
        }, 550);
    }

    // === 이벤트 연결 ===
    modeButtons.forEach(btn => {
        btn.addEventListener('click', () => emitSettings({ mode: btn.dataset.mode }));
    });

    diffButtons.forEach(btn => {
        btn.addEventListener('click', () => emitSettings({ difficulty: btn.dataset.diff }));
    });

    if (bombCheckbox) {
        bombCheckbox.addEventListener('change', () => {
            emitSettings({ bombEnabled: bombCheckbox.checked });
        });
    }

    if (startBtn) startBtn.addEventListener('click', () => onStartRound(latestSettings));
    if (nextRoundBtn) nextRoundBtn.addEventListener('click', () => onStartRound(latestSettings));

    function handleShoutTrigger() {
        if (!canShoutNow) return;
        canShoutNow = false;
        shoutBtn.disabled = true;
        shoutBtn.textContent = '⏳ 판정 중...';
        onShout();
    }

    if (shoutBtn) {
        shoutBtn.addEventListener('click', handleShoutTrigger);
    }

    // Space 단축키 (채팅 입력창 등 포커스 중에는 무시)
    const handleKeyDown = (e) => {
        if (e.code !== 'Space' || e.repeat) return;
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) {
            return;
        }
        if (canShoutNow) {
            e.preventDefault();
            handleShoutTrigger();
        }
    };
    document.addEventListener('keydown', handleKeyDown);

    // === 단계별 렌더링 ===
    function showPhase(phase) {
        setupBox.style.display = phase === 'setup' ? 'flex' : 'none';
        countdownBox.style.display = phase === 'countdown' ? 'flex' : 'none';
        runningBox.style.display = phase === 'running' ? 'flex' : 'none';
        finishedBox.style.display = phase === 'finished' ? 'flex' : 'none';

        if (phase !== 'running') {
            canShoutNow = false;
            localPendingAtCount = -1;
            lastNormalCardsKey = '';
            lastBlindShoutCount = 0;
        }
        if (phase !== 'finished') {
            lastFinishedKey = '';
        }
    }

    function renderHostBar({ gameData, amIHost, amISleeping }) {
        const showBar = amIHost && !amISleeping && (gameData.phase === 'setup' || gameData.phase === 'finished');
        if (!showBar) {
            hostBar.style.display = 'none';
            return;
        }

        hostBar.style.display = 'flex';
        latestSettings = sanitizeSettings(gameData.settings);

        modeButtons.forEach(btn => {
            btn.classList.toggle('is-active', btn.dataset.mode === latestSettings.mode);
        });
        diffButtons.forEach(btn => {
            btn.classList.toggle('is-active', btn.dataset.diff === latestSettings.difficulty);
        });
        if (bombCheckbox) {
            bombCheckbox.checked = latestSettings.bombEnabled;
        }
    }

    function renderSetupPhase({ gameData, amIHost, amISleeping, awakeCount }) {
        const settings = sanitizeSettings(gameData.settings);
        const diffLabel = getDifficultyInfo(settings.difficulty).label;
        const limitSec = computeTimeLimitSec(awakeCount, settings.mode);

        statusText.textContent = '🙋 눈치 게임 · 준비 중';
        renderRuleChips(settings);
        remainBadge.style.display = 'none';
        timerBadge.style.display = 'none';

        setupTitle.textContent = settings.mode === 'blind_double'
            ? `🙈 블라인드 더블 · 난이도 ${diffLabel}`
            : `🙋 기본 모드 · 난이도 ${diffLabel}`;

        const modeDesc = settings.mode === 'blind_double'
            ? '각자 2번 외쳐야 통과 (연속 외침 불가 · 진행 상황 비공개)'
            : '1부터 차례대로 각자 1번씩 외치기 (겹치거나 마지막 1명 당첨)';
        const bombDesc = settings.bombEnabled ? ' · 💣 비밀 폭탄 ON' : '';
        setupSub.textContent = `${modeDesc}${bombDesc}\n제한시간: ${limitSec}초 (현재 ${awakeCount}명 기준 · 시간 초과 시 미완료 전원 당첨)`;
        setupSub.style.whiteSpace = 'pre-line';

        if (awakeCount < MIN_PLAY_PLAYERS) {
            playerGuide.style.display = 'inline-block';
            playerGuide.textContent = `⚠️ 최소 ${MIN_PLAY_PLAYERS}명 이상부터 시작할 수 있습니다. (현재 ${awakeCount}명)`;
        } else if (awakeCount < RECOMMENDED_PLAYERS) {
            playerGuide.style.display = 'inline-block';
            playerGuide.textContent = `💡 ${RECOMMENDED_PLAYERS}명 이상 플레이를 권장합니다. (2명으로도 바로 플레이 가능!)`;
        } else {
            playerGuide.style.display = 'none';
        }

        if (amIHost && !amISleeping) {
            startBtn.style.display = 'inline-block';
            startBtn.disabled = awakeCount < MIN_PLAY_PLAYERS;
            setupWait.textContent = awakeCount >= MIN_PLAY_PLAYERS
                ? '옵션을 고른 뒤 [라운드 시작]을 누르면 3초 예비 화면 후 시작됩니다.'
                : '다른 참가자가 들어오기를 기다리는 중...';
        } else {
            startBtn.style.display = 'none';
            setupWait.textContent = '👀 방장이 눈치 게임 규칙을 설정하고 있습니다...';
        }
    }

    function renderCountdownPhase({ gameData, remainSec }) {
        const cfg = gameData.activeConfig || {};
        statusText.textContent = `🙋 라운드 ${gameData.roundNumber} · 곧 시작!`;
        renderRuleChips(cfg);
        remainBadge.style.display = 'none';
        timerBadge.style.display = 'none';

        countdownMode.textContent = cfg.mode === 'blind_double'
            ? '🙈 블라인드 더블 (각 2회)'
            : '🙋 기본 눈치 게임';

        const parts = [
            `⚡ 난이도 ${cfg.difficultyLabel || '보통'}`,
            `⏳ 제한시간 ${cfg.timeLimitSec || 15}초`
        ];
        if (cfg.mode === 'blind_double') parts.push('연속 외침 불가 · 현황 비공개');
        if (cfg.bombEnabled) parts.push('💣 비밀 폭탄 ON');
        countdownRules.textContent = parts.join(' · ');

        countdownNumber.textContent = remainSec > 0 ? String(remainSec) : 'GO!';
    }

    function renderRunningPhase({ gameData, currentPlayers, awakePlayers, amISleeping, evaluation, remainSec }) {
        const cfg = gameData.activeConfig || {};
        const isBlindDouble = cfg.mode === 'blind_double';
        const requiredShouts = Number(cfg.requiredShouts || (isBlindDouble ? 2 : 1));
        const participants = normalizeArray(gameData.participants);
        const activeParticipants = participants.filter(name => awakePlayers.includes(name));

        const { status, settledShouts, playerCounts, lastSettledShouter, pendingPlayers, nextNumber } = evaluation;
        const myCount = Number(playerCounts[myNickname] || 0);

        // 라운드가 바뀌었거나 내 외침 횟수가 확정되면 로컬 대기 상태 해제
        if (activeRunRound !== gameData.roundNumber) {
            activeRunRound = gameData.roundNumber;
            localPendingAtCount = -1;
            lastBlindShoutCount = settledShouts.length;
        }
        if (localPendingAtCount !== -1 && myCount > localPendingAtCount) {
            localPendingAtCount = -1;
        }

        statusText.textContent = `🙋 라운드 ${gameData.roundNumber} · 진행 중`;
        renderRuleChips(cfg);

        // 상단 남은 인원 & 카운트다운 타이머
        remainBadge.style.display = 'inline-block';
        if (isBlindDouble) {
            remainBadge.textContent = '🙈 진행 현황 비공개';
        } else {
            const remainCount = activeParticipants.filter(name => (playerCounts[name] || 0) < requiredShouts).length;
            remainBadge.textContent = `남은 인원: ${remainCount}명`;
        }

        timerBadge.style.display = 'inline-block';
        timerBadge.textContent = `⏳ ${remainSec}초`;
        timerBadge.classList.toggle('is-urgent', remainSec <= 5);

        // 모드별 중앙 보드 렌더링
        if (isBlindDouble) {
            normalBoard.style.display = 'none';
            blindBoard.style.display = 'flex';

            if (status === 'collision_pending') {
                blindStatus.textContent = '⚡ 충돌 감지! 집계 중...';
                blindSub.textContent = '잠시 후 결과가 공개됩니다!';
            } else {
                if (settledShouts.length > lastBlindShoutCount) {
                    lastBlindShoutCount = settledShouts.length;
                    triggerBlindFlash();
                }
                blindSub.textContent = '누가 몇 번을 외쳤는지 끝날 때까지 비공개입니다!';
            }

            const isDoneAll = myCount >= requiredShouts;
            myBlindProgress.classList.toggle('is-complete', isDoneAll);
            myBlindProgress.textContent = isDoneAll
                ? `✅ 내 외침: ${myCount} / ${requiredShouts}회 완료!`
                : `내 외침: ${myCount} / ${requiredShouts}회`;
        } else {
            normalBoard.style.display = 'flex';
            blindBoard.style.display = 'none';

            nextBanner.classList.toggle('is-collision', status === 'collision_pending');
            nextBanner.textContent = status === 'collision_pending'
                ? '⚡ 동시 외침 감지! 결과 집계 중...'
                : `다음 숫자: ${nextNumber}`;

            const cardsKey = `${gameData.roundNumber}:${settledShouts.map(s => `${s.number}-${s.player}`).join(',')}`;
            if (lastNormalCardsKey !== cardsKey) {
                lastNormalCardsKey = cardsKey;
                shoutCardsEl.innerHTML = '';

                if (settledShouts.length === 0) {
                    const empty = document.createElement('div');
                    empty.className = 'nunchi-shout-empty';
                    empty.textContent = '아직 아무도 외치지 않았습니다. 눈치껏 먼저 눌러보세요!';
                    shoutCardsEl.appendChild(empty);
                } else {
                    settledShouts.forEach(s => {
                        const card = document.createElement('div');
                        card.className = 'nunchi-shout-card';

                        const numEl = document.createElement('div');
                        numEl.className = 'nunchi-shout-num';
                        numEl.textContent = `${s.number}!`;

                        const nameEl = document.createElement('div');
                        nameEl.className = 'nunchi-shout-name';

                        const dot = document.createElement('span');
                        dot.className = 'nunchi-color-dot';
                        dot.style.backgroundColor = resolveColor(s.player, currentPlayers);

                        const nameSpan = document.createElement('span');
                        nameSpan.textContent = s.player === myNickname ? `${s.player} (나)` : s.player;

                        nameEl.appendChild(dot);
                        nameEl.appendChild(nameSpan);
                        card.appendChild(numEl);
                        card.appendChild(nameEl);
                        shoutCardsEl.appendChild(card);
                    });
                }
            }
        }

        // 하단 외치기 버튼 상태 제어
        const isParticipant = participants.includes(myNickname);
        const amIPending = pendingPlayers.includes(myNickname) || localPendingAtCount === myCount;
        const lockedConsecutive = isBlindDouble && lastSettledShouter === myNickname && myCount < requiredShouts;

        shoutBtn.classList.remove('is-done');

        if (!isParticipant || amISleeping) {
            canShoutNow = false;
            shoutBtn.disabled = true;
            shoutBtn.textContent = '👀 관전 중';
            actionHint.textContent = amISleeping
                ? '수면방에 있어 이번 라운드는 관전 중입니다.'
                : '중간 입장하여 다음 라운드부터 참여합니다.';
        } else if (status === 'collision_pending') {
            canShoutNow = false;
            shoutBtn.disabled = true;
            shoutBtn.textContent = '⚡ 결과 집계 중...';
            actionHint.textContent = '동시 외침이 감지되어 라운드가 곧 종료됩니다.';
        } else if (myCount >= requiredShouts) {
            canShoutNow = false;
            shoutBtn.disabled = true;
            shoutBtn.classList.add('is-done');
            shoutBtn.textContent = isBlindDouble ? '✅ 2회 외침 완료!' : '✅ 외침 완료!';
            actionHint.textContent = cfg.bombEnabled
                ? '생존 대기 중... (단, 비밀 폭탄을 밟지 않았길 빌어보세요!)'
                : '다른 참가자들이 끝날 때까지 잠시 기다려주세요!';
        } else if (amIPending) {
            canShoutNow = false;
            shoutBtn.disabled = true;
            shoutBtn.textContent = '⏳ 판정 중...';
            actionHint.textContent = '다른 사람과 겹치지 않았는지 확인하고 있습니다...';
        } else if (lockedConsecutive) {
            canShoutNow = false;
            shoutBtn.disabled = true;
            shoutBtn.textContent = '🔒 다른 사람 외침 대기 중';
            actionHint.textContent = '블라인드 더블에서는 연속으로 2번 외칠 수 없습니다.';
        } else {
            canShoutNow = true;
            shoutBtn.disabled = false;
            shoutBtn.textContent = isBlindDouble && myCount === 1
                ? '🙋 2번째 외치기! (Space)'
                : '🙋 외치기! (Space)';
            actionHint.textContent = '시간이 끝나기 전에 눈치껏 버튼을 눌러주세요!';
        }
    }

    function markLocalShoutPending(currentMyCount) {
        localPendingAtCount = currentMyCount;
    }

    function renderFinishedPhase({ gameData, currentPlayers, amIHost, amISleeping }) {
        const cfg = gameData.activeConfig || {};
        const result = gameData.result;
        if (!result) return;

        statusText.textContent = `🏁 라운드 ${gameData.roundNumber} 결과`;
        renderRuleChips(cfg);
        remainBadge.style.display = 'none';
        timerBadge.style.display = 'none';

        const finishKey = `${gameData.roundNumber}:${gameData.finishedAt}`;
        if (lastFinishedKey !== finishKey) {
            lastFinishedKey = finishKey;

            const losers = normalizeArray(result.losers);
            const collidedPlayers = normalizeArray(result.collidedPlayers);
            const lastRemainingPlayers = normalizeArray(result.lastRemainingPlayers);
            const timedOutPlayers = normalizeArray(result.timedOutPlayers);
            const shouts = normalizeArray(result.shouts);
            const bombNumber = result.bombNumber ? Number(result.bombNumber) : null;
            const bombVictim = result.bombVictim || null;

            // 1) 결과 배너 (시간 차 초 표시 없음)
            resultBanner.className = '';
            const bombSuffix = bombVictim ? ` + 💣 폭탄(${bombNumber}번): ${bombVictim}!` : '';

            if (result.outcomeType === 'collision') {
                resultBanner.textContent = `💥 ${result.collidedNumber}번 동시 외침 충돌! ${collidedPlayers.join(', ')}님 당첨!${bombSuffix}`;
            } else if (result.outcomeType === 'last_remaining') {
                resultBanner.textContent = `💀 막차 당첨! ${lastRemainingPlayers.join(', ')}님 원샷!${bombSuffix}`;
            } else if (result.outcomeType === 'timeout') {
                resultBanner.textContent = `⏰ 시간 초과! 미완료 전원(${timedOutPlayers.join(', ')}) 당첨!${bombSuffix}`;
            } else if (result.outcomeType === 'cancelled') {
                resultBanner.classList.add('is-neutral');
                resultBanner.textContent = '💤 참가 인원이 부족해 이번 라운드가 취소되었습니다.';
            } else {
                resultBanner.classList.add('is-neutral');
                resultBanner.textContent = bombVictim
                    ? `💣 비밀 폭탄(${bombNumber}번) 적중! ${bombVictim}님 당첨!`
                    : '라운드가 종료되었습니다.';
            }

            // 2) 당첨자 카드
            losersGrid.innerHTML = '';
            if (losers.length > 0) {
                losersSection.style.display = 'block';
                losers.forEach(name => {
                    const tags = [];
                    if (collidedPlayers.includes(name)) tags.push(`💥 ${result.collidedNumber}번 동시 충돌`);
                    if (lastRemainingPlayers.includes(name)) tags.push('💀 막차 당첨');
                    if (timedOutPlayers.includes(name)) tags.push('⏰ 시간 초과');
                    if (bombVictim === name) tags.push(`💣 폭탄(${bombNumber}번)`);

                    const isBombOnly = tags.length === 1 && bombVictim === name;
                    const card = document.createElement('div');
                    card.className = `nunchi-loser-card${isBombOnly ? ' is-bomb-only' : ''}`;

                    const nameEl = document.createElement('div');
                    nameEl.className = 'nunchi-loser-name';

                    const dot = document.createElement('span');
                    dot.className = 'nunchi-color-dot';
                    dot.style.backgroundColor = resolveColor(name, currentPlayers);

                    const textSpan = document.createElement('span');
                    textSpan.textContent = name === myNickname ? `${name} (나)` : name;

                    nameEl.appendChild(dot);
                    nameEl.appendChild(textSpan);

                    const tagsWrap = document.createElement('div');
                    tagsWrap.className = 'nunchi-loser-tags';
                    tags.forEach(t => {
                        const tagEl = document.createElement('span');
                        tagEl.className = 'nunchi-loser-tag';
                        tagEl.textContent = t;
                        tagsWrap.appendChild(tagEl);
                    });

                    card.appendChild(nameEl);
                    card.appendChild(tagsWrap);
                    losersGrid.appendChild(card);
                });
            } else {
                losersSection.style.display = 'none';
            }

            // 3) 비밀 폭탄 숫자 공개 박스
            if (bombNumber) {
                bombRevealBox.style.display = 'block';
                bombRevealBox.classList.toggle('is-safe', !bombVictim);
                bombRevealBox.textContent = bombVictim
                    ? `💣 비밀 폭탄 숫자는 [${bombNumber}번]이었습니다! — ${bombVictim}님 폭탄 적중!`
                    : `💣 비밀 폭탄 숫자는 [${bombNumber}번]이었습니다! — 아무도 밟지 않고 종료!`;
            } else {
                bombRevealBox.style.display = 'none';
            }

            // 4) 전체 외침 기록 복기 타임라인
            timelineList.innerHTML = '';
            shouts.forEach(s => {
                const isBomb = bombNumber && s.number === bombNumber;
                const pill = document.createElement('span');
                pill.className = `nunchi-timeline-pill${isBomb ? ' is-bomb' : ''}`;

                const dot = document.createElement('span');
                dot.className = 'nunchi-color-dot';
                dot.style.backgroundColor = resolveColor(s.player, currentPlayers);

                const label = document.createElement('span');
                label.textContent = `${s.number}번 ${s.player}${isBomb ? ' 💣' : ''}`;

                pill.appendChild(dot);
                pill.appendChild(label);
                timelineList.appendChild(pill);
            });

            if (result.outcomeType === 'collision' && collidedPlayers.length > 0) {
                const pill = document.createElement('span');
                pill.className = 'nunchi-timeline-pill is-collision';
                pill.textContent = `${result.collidedNumber}번 💥 ${collidedPlayers.join(' · ')} 충돌!`;
                timelineList.appendChild(pill);
            } else if (result.outcomeType === 'last_remaining' && lastRemainingPlayers.length > 0) {
                const pill = document.createElement('span');
                pill.className = 'nunchi-timeline-pill is-missed';
                pill.textContent = `💀 막차: ${lastRemainingPlayers.join(', ')}`;
                timelineList.appendChild(pill);
            } else if (result.outcomeType === 'timeout' && timedOutPlayers.length > 0) {
                const pill = document.createElement('span');
                pill.className = 'nunchi-timeline-pill is-missed';
                pill.textContent = `⏰ 미완료: ${timedOutPlayers.join(', ')}`;
                timelineList.appendChild(pill);
            }

            if (timelineList.children.length === 0) {
                const empty = document.createElement('span');
                empty.className = 'nunchi-timeline-pill';
                empty.textContent = '외침 기록 없음';
                timelineList.appendChild(empty);
            }
        }

        if (amIHost && !amISleeping) {
            resultFooterNote.textContent = '위에서 모드·난이도·폭탄 옵션을 바꾼 뒤 바로 다음 판을 시작할 수 있습니다.';
            nextRoundBtn.style.display = 'inline-block';
        } else {
            resultFooterNote.textContent = '👀 방장이 다음 라운드를 준비하고 있습니다...';
            nextRoundBtn.style.display = 'none';
        }
    }

    function destroy() {
        if (blindFlashTimer) clearTimeout(blindFlashTimer);
        document.removeEventListener('keydown', handleKeyDown);
    }

    return {
        showPhase,
        renderHostBar,
        renderSetupPhase,
        renderCountdownPhase,
        renderRunningPhase,
        renderFinishedPhase,
        markLocalShoutPending,
        destroy
    };
}