// games/stopwatch/stopwatchUI.js: 4단계 화면, 로컬 정밀 타이머, 블라인드, 순차 결과 공개 전담
import { getPlayerColor, getFallbackColorIndex } from '../../js/core/playerColor.js';
import {
    MIN_TARGET_SEC,
    MAX_CUSTOM_SEC,
    normalizeArray,
    sanitizeSettings,
    sanitizeCustomSec,
    formatSeconds,
    formatSignedDiff,
    describeSettingsTarget
} from './stopwatchRules.js';

export function createStopwatchUI({ myNickname, onSettingsChange, onStartRound, onSubmitStop }) {
    const hostBar = document.getElementById('sw-host-bar');
    const modeButtons = document.querySelectorAll('.sw-mode-btn');
    const customBox = document.getElementById('sw-custom-box');
    const customInput = document.getElementById('sw-custom-input');
    const blindButtons = document.querySelectorAll('.sw-blind-btn');
    const overburstCheckbox = document.getElementById('sw-overburst-checkbox');

    const statusText = document.getElementById('sw-status-text');
    const ruleChipsEl = document.getElementById('sw-rule-chips');
    const progressBadge = document.getElementById('sw-progress-badge');

    const setupBox = document.getElementById('sw-phase-setup');
    const setupSummary = document.getElementById('sw-setup-summary');
    const setupRules = document.getElementById('sw-setup-rules');
    const setupWaitText = document.getElementById('sw-setup-wait-text');
    const startBtn = document.getElementById('sw-start-btn');

    const countdownBox = document.getElementById('sw-phase-countdown');
    const countdownTarget = document.getElementById('sw-countdown-target');
    const countdownRules = document.getElementById('sw-countdown-rules');
    const countdownNumber = document.getElementById('sw-countdown-number');

    const runningBox = document.getElementById('sw-phase-running');
    const runningTargetLabel = document.getElementById('sw-running-target-label');
    const clockBox = document.getElementById('sw-clock-box');
    const clockDisplay = document.getElementById('sw-clock-display');
    const clockSub = document.getElementById('sw-clock-sub');
    const stopBtn = document.getElementById('sw-stop-btn');
    const mySubmitMsg = document.getElementById('sw-my-submit-msg');
    const submitStatusBar = document.getElementById('sw-submit-status-bar');

    const finishedBox = document.getElementById('sw-phase-finished');
    const resultBanner = document.getElementById('sw-result-banner');
    const resultTargetInfo = document.getElementById('sw-result-target-info');
    const skipRevealBtn = document.getElementById('sw-skip-reveal-btn');
    const resultList = document.getElementById('sw-result-list');
    const missedList = document.getElementById('sw-missed-list');
    const resultFooterNote = document.getElementById('sw-result-footer-note');
    const nextRoundBtn = document.getElementById('sw-next-round-btn');

    // 로컬 타이머 및 연출 상태
    let latestSettings = sanitizeSettings({});
    let activeRunKey = '';
    let localRunStartPerf = 0;
    let activeBlindHideSec = 0;
    let canStopNow = false;
    let localStopped = false;
    let clockRafId = null;

    // 순차 결과 공개 상태
    let revealedResultKey = '';
    let isRevealing = false;
    let revealTimers = [];
    let currentRevealPayload = null;
    let currentHostFlag = false;

    function resolveColor(name, currentPlayers) {
        const idx = currentPlayers?.[name]?.colorIndex;
        return getPlayerColor(Number.isInteger(idx) ? idx : getFallbackColorIndex(name));
    }

    function stopClockLoop() {
        if (clockRafId !== null) {
            cancelAnimationFrame(clockRafId);
            clockRafId = null;
        }
    }

    function clearRevealTimers() {
        revealTimers.forEach(t => clearTimeout(t));
        revealTimers = [];
        isRevealing = false;
    }

    function renderRuleChips(blindMode, overburst) {
        ruleChipsEl.innerHTML = '';

        const blindChip = document.createElement('span');
        blindChip.className = `sw-chip${blindMode === 'full' ? ' is-fullblind' : ''}`;
        blindChip.textContent = blindMode === 'full' ? '🙈 완전 블라인드' : '👁️ 초반 30% 공개';
        ruleChipsEl.appendChild(blindChip);

        if (overburst) {
            const burstChip = document.createElement('span');
            burstChip.className = 'sw-chip is-burst';
            burstChip.textContent = '🔥 오버버스트';
            ruleChipsEl.appendChild(burstChip);
        }
    }

    function emitSettings(partial) {
        latestSettings = sanitizeSettings({ ...latestSettings, ...partial });
        onSettingsChange(latestSettings);
    }

    // === 방장 설정 바 이벤트 연결 ===
    modeButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            emitSettings({ mode: btn.dataset.mode });
        });
    });

    if (customBox) {
        customBox.addEventListener('click', () => {
            if (latestSettings.mode !== 'custom') {
                emitSettings({ mode: 'custom', customSec: sanitizeCustomSec(customInput.value) });
            }
            customInput.focus();
        });
    }

    if (customInput) {
        customInput.addEventListener('focus', () => {
            if (latestSettings.mode !== 'custom') {
                emitSettings({ mode: 'custom', customSec: sanitizeCustomSec(customInput.value) });
            }
        });
        customInput.addEventListener('change', () => {
            const safeVal = sanitizeCustomSec(customInput.value);
            customInput.value = String(safeVal);
            emitSettings({ mode: 'custom', customSec: safeVal });
        });
    }

    blindButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            emitSettings({ blindMode: btn.dataset.blind });
        });
    });

    if (overburstCheckbox) {
        overburstCheckbox.addEventListener('change', () => {
            emitSettings({ overburst: overburstCheckbox.checked });
        });
    }

    function triggerStartClick() {
        if (latestSettings.mode === 'custom' && customInput) {
            const rawNum = Number(customInput.value);
            if (!Number.isFinite(rawNum) || rawNum < MIN_TARGET_SEC || rawNum > MAX_CUSTOM_SEC) {
                alert(`목표 시간은 ${MIN_TARGET_SEC}초 ~ ${MAX_CUSTOM_SEC}초 사이로 입력해주세요!`);
                customInput.focus();
                return;
            }
            latestSettings = sanitizeSettings({ ...latestSettings, customSec: rawNum });
        }
        onStartRound(latestSettings);
    }

    if (startBtn) startBtn.addEventListener('click', triggerStartClick);
    if (nextRoundBtn) nextRoundBtn.addEventListener('click', triggerStartClick);

    function triggerStopClick() {
        if (!canStopNow || localStopped || localRunStartPerf <= 0) return;
        localStopped = true;
        canStopNow = false;
        stopClockLoop();

        const elapsedMs = Math.max(10, performance.now() - localRunStartPerf);
        const recordSec = Math.round(elapsedMs / 10) / 100;

        clockBox.classList.remove('is-blinded');
        clockBox.classList.add('is-submitted');
        clockDisplay.textContent = '🔒 제출 완료!';
        clockSub.textContent = '모든 참가자가 멈추면 기록이 함께 공개됩니다.';
        stopBtn.disabled = true;
        stopBtn.textContent = '✅ 제출 완료';
        mySubmitMsg.textContent = '다른 참가자들을 기다리는 중...';

        onSubmitStop(recordSec);
    }

    if (stopBtn) stopBtn.addEventListener('click', triggerStopClick);

    // Space 단축키 (채팅 입력창 등 입력 요소 포커스 중일 때는 무시)
    const handleKeyDown = (e) => {
        if (e.code !== 'Space' || e.repeat) return;
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) {
            return;
        }
        if (canStopNow && !localStopped) {
            e.preventDefault();
            triggerStopClick();
        }
    };
    document.addEventListener('keydown', handleKeyDown);

    // === 순차 결과 공개 헬퍼 ===
    function buildResultRowElement(row, currentPlayers) {
        const el = document.createElement('div');
        el.className = 'sw-result-row';
        if (row.role === 'jackpot') el.classList.add('is-jackpot');
        else if (row.role === 'loser') el.classList.add('is-loser');
        else if (row.role === 'jackpot_victim') el.classList.add('is-jackpot-victim');

        const left = document.createElement('div');
        left.className = 'sw-res-left';

        const rankSpan = document.createElement('span');
        rankSpan.className = 'sw-res-rank';
        rankSpan.textContent = row.rankLabel;

        const dot = document.createElement('span');
        dot.className = 'sw-color-dot';
        dot.style.backgroundColor = resolveColor(row.name, currentPlayers);

        const nameSpan = document.createElement('span');
        nameSpan.className = 'sw-res-name';
        nameSpan.textContent = row.name === myNickname ? `${row.name} (나)` : row.name;

        left.appendChild(rankSpan);
        left.appendChild(dot);
        left.appendChild(nameSpan);

        const right = document.createElement('div');
        right.className = 'sw-res-right';

        const timeSpan = document.createElement('span');
        timeSpan.className = 'sw-res-time';
        timeSpan.textContent = `${formatSeconds(row.recordSec)}초`;

        const diffSpan = document.createElement('span');
        diffSpan.className = 'sw-res-diff';
        if (row.diffCs === 0) diffSpan.classList.add('is-exact');
        else if (row.diffCs > 0) diffSpan.classList.add('is-over');
        else diffSpan.classList.add('is-under');
        diffSpan.textContent = formatSignedDiff(row.diffCs);

        right.appendChild(timeSpan);
        right.appendChild(diffSpan);

        el.appendChild(left);
        el.appendChild(right);
        return el;
    }

    function applyFinalBannerAndFooter(result, targetSec) {
        resultBanner.className = '';
        const losers = normalizeArray(result.losers);
        const jackpotWinners = normalizeArray(result.jackpotWinners);

        if (result.outcomeType === 'jackpot') {
            resultBanner.classList.add('is-jackpot');
            resultBanner.textContent = losers.length > 0
                ? `👑 신의 손! ${jackpotWinners.join(', ')}님 정확히 ${formatSeconds(targetSec)}초! (당사자 제외 전원 원샷!)`
                : `👑 신의 손! ${jackpotWinners.join(', ')}님 정확히 ${formatSeconds(targetSec)}초 완벽 일치!`;
        } else if (result.outcomeType === 'overburst') {
            resultBanner.classList.add('is-loser-done');
            resultBanner.textContent = `🔥 오버버스트! ${losers.join(', ')}님 목표 초과 당첨!`;
        } else if (result.outcomeType === 'normal' && losers.length > 0) {
            resultBanner.classList.add('is-loser-done');
            resultBanner.textContent = `🍻 꼴찌 당첨! ${losers.join(', ')}님 시원하게 원샷!`;
        } else {
            resultBanner.textContent = '💤 제출된 기록이 없어 이번 라운드는 무효 처리되었습니다.';
        }

        const missedRows = normalizeArray(result.missedRows);
        missedList.innerHTML = '';
        if (missedRows.length > 0) {
            missedList.style.display = 'flex';
            missedRows.forEach(entry => {
                const row = document.createElement('div');
                row.className = 'sw-missed-row';

                const left = document.createElement('span');
                left.textContent = entry.name === myNickname ? `${entry.name} (나)` : entry.name;

                const right = document.createElement('span');
                right.textContent = entry.reason === 'timeout'
                    ? '💤 시간 초과 · 수면방 이동'
                    : '💤 미참여 (수면/퇴장)';

                row.appendChild(left);
                row.appendChild(right);
                missedList.appendChild(row);
            });
        } else {
            missedList.style.display = 'none';
        }

        skipRevealBtn.style.display = 'none';
        updateFinishedFooterButtons();
    }

    function updateFinishedFooterButtons() {
        if (isRevealing) {
            resultFooterNote.textContent = '순위를 차례대로 공개하는 중...';
            nextRoundBtn.style.display = 'none';
            return;
        }
        if (currentHostFlag) {
            resultFooterNote.textContent = '위에서 목표 시간이나 옵션을 바꾼 뒤 바로 다음 판을 시작할 수 있습니다.';
            nextRoundBtn.style.display = 'inline-block';
        } else {
            resultFooterNote.textContent = '👀 방장이 다음 라운드를 준비하고 있습니다...';
            nextRoundBtn.style.display = 'none';
        }
    }

    function revealAllImmediately() {
        if (!currentRevealPayload) return;
        clearRevealTimers();

        const { result, targetSec, currentPlayers } = currentRevealPayload;
        const orderedRows = normalizeArray(result.orderedRows);

        resultList.innerHTML = '';
        orderedRows.forEach(row => {
            resultList.appendChild(buildResultRowElement(row, currentPlayers));
        });
        applyFinalBannerAndFooter(result, targetSec);
    }

    if (skipRevealBtn) {
        skipRevealBtn.addEventListener('click', revealAllImmediately);
    }

    function startSequentialReveal({ result, targetSec, currentPlayers }) {
        clearRevealTimers();
        currentRevealPayload = { result, targetSec, currentPlayers };

        const orderedRows = normalizeArray(result.orderedRows);
        resultList.innerHTML = '';
        missedList.innerHTML = '';
        missedList.style.display = 'none';

        if (orderedRows.length === 0 || document.hidden) {
            revealAllImmediately();
            return;
        }

        isRevealing = true;
        skipRevealBtn.style.display = 'inline-block';
        updateFinishedFooterButtons();

        // 1) 잭팟: 잭팟 당첨자를 맨 위에 대문짝하게 즉시 표시 -> 나머지 순차 공개
        if (result.outcomeType === 'jackpot') {
            const jackpotRows = orderedRows.filter(r => r.role === 'jackpot');
            const otherRows = orderedRows.filter(r => r.role !== 'jackpot');

            const jackpotWinners = normalizeArray(result.jackpotWinners);
            resultBanner.className = 'is-jackpot';
            resultBanner.textContent = otherRows.length > 0
                ? `👑 신의 손! ${jackpotWinners.join(', ')}님 정확히 ${formatSeconds(targetSec)}초! (당사자 제외 전원 원샷!)`
                : `👑 신의 손! ${jackpotWinners.join(', ')}님 정확히 ${formatSeconds(targetSec)}초 완벽 일치!`;

            jackpotRows.forEach(row => {
                resultList.appendChild(buildResultRowElement(row, currentPlayers));
            });

            if (otherRows.length === 0) {
                isRevealing = false;
                applyFinalBannerAndFooter(result, targetSec);
                return;
            }

            let delay = 700;
            otherRows.forEach((row, idx) => {
                const t = setTimeout(() => {
                    resultList.appendChild(buildResultRowElement(row, currentPlayers));
                    if (idx === otherRows.length - 1) {
                        isRevealing = false;
                        applyFinalBannerAndFooter(result, targetSec);
                    }
                }, delay);
                revealTimers.push(t);
                delay += 420;
            });
            return;
        }

        // 2) 일반 / 오버버스트: 1등부터 차례대로 공개하다 마지막에 꼴찌(또는 버스트 전원) 크게 강조
        resultBanner.className = '';
        resultBanner.textContent = '🥁 기록 공개 중... (좋은 기록부터 차례대로!)';

        const safeRows = orderedRows.filter(r => r.role !== 'loser');
        const loserRows = orderedRows.filter(r => r.role === 'loser');

        let delay = 250;
        safeRows.forEach(row => {
            const t = setTimeout(() => {
                resultList.appendChild(buildResultRowElement(row, currentPlayers));
            }, delay);
            revealTimers.push(t);
            delay += 520;
        });

        // 꼴찌(버스트) 공개 직전 짧은 서스펜스 박자
        delay += safeRows.length > 0 ? 350 : 100;

        loserRows.forEach((row, idx) => {
            const t = setTimeout(() => {
                resultList.appendChild(buildResultRowElement(row, currentPlayers));
                if (idx === loserRows.length - 1) {
                    isRevealing = false;
                    applyFinalBannerAndFooter(result, targetSec);
                }
            }, delay);
            revealTimers.push(t);
            delay += 380;
        });
    }

    // === 로컬 고정밀 시계 루프 ===
    function tickLocalClock() {
        if (!canStopNow || localStopped) return;
        const elapsedSec = Math.max(0, (performance.now() - localRunStartPerf) / 1000);

        if (elapsedSec >= activeBlindHideSec) {
            clockBox.classList.add('is-blinded');
            clockDisplay.textContent = '??.??';
            clockSub.textContent = activeBlindHideSec > 0
                ? `🙈 ${formatSeconds(activeBlindHideSec)}초 경과! 감으로 STOP을 누르세요!`
                : '🙈 완전 블라인드! 감으로 STOP을 누르세요!';
        } else {
            clockBox.classList.remove('is-blinded');
            clockDisplay.textContent = formatSeconds(elapsedSec);
            clockSub.textContent = `👁️ ${formatSeconds(activeBlindHideSec)}초 이후 숫자가 가려집니다`;
        }

        clockRafId = requestAnimationFrame(tickLocalClock);
    }

    // === 단계별 렌더링 API ===
    function showPhase(phase) {
        setupBox.style.display = phase === 'setup' ? 'flex' : 'none';
        countdownBox.style.display = phase === 'countdown' ? 'flex' : 'none';
        runningBox.style.display = phase === 'running' ? 'flex' : 'none';
        finishedBox.style.display = phase === 'finished' ? 'flex' : 'none';

        if (phase !== 'running') {
            stopClockLoop();
            canStopNow = false;
        }
        if (phase !== 'finished') {
            clearRevealTimers();
            revealedResultKey = '';
            currentRevealPayload = null;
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
        if (customBox) {
            customBox.classList.toggle('is-active', latestSettings.mode === 'custom');
        }
        if (customInput && document.activeElement !== customInput) {
            customInput.value = String(latestSettings.customSec);
        }
        blindButtons.forEach(btn => {
            btn.classList.toggle('is-active', btn.dataset.blind === latestSettings.blindMode);
        });
        if (overburstCheckbox) {
            overburstCheckbox.checked = latestSettings.overburst;
        }
    }

    function renderSetupPhase({ gameData, amIHost, amISleeping, awakeCount }) {
        const settings = sanitizeSettings(gameData.settings);
        statusText.textContent = '⏱️ 스톱워치 게임 · 준비 중';
        renderRuleChips(settings.blindMode, settings.overburst);
        progressBadge.style.display = 'none';

        setupSummary.textContent = describeSettingsTarget(settings);
        const blindText = settings.blindMode === 'full' ? '완전 블라인드' : '초반 30% 공개';
        const burstText = settings.overburst ? '🔥 오버버스트 (초과 전원 당첨)' : '일반 오차 비교';
        setupRules.textContent = `${blindText} · ${burstText} · 👑 ±0.00초 잭팟`;

        if (amIHost && !amISleeping) {
            startBtn.style.display = 'inline-block';
            startBtn.disabled = awakeCount === 0;
            setupWaitText.textContent = awakeCount === 0
                ? '깨어 있는 참가자가 없습니다.'
                : '설정을 고른 뒤 [라운드 시작]을 누르면 3초 예비 화면 후 시작됩니다.';
        } else {
            startBtn.style.display = 'none';
            setupWaitText.textContent = '👀 방장이 목표 시간을 설정하고 있습니다...';
        }
    }

    function renderCountdownPhase({ gameData, remainSec }) {
        const cfg = gameData.activeConfig || {};
        statusText.textContent = `⏱️ 라운드 ${gameData.roundNumber} · 곧 시작!`;
        renderRuleChips(cfg.blindMode, cfg.overburst);
        progressBadge.style.display = 'none';

        countdownTarget.textContent = `${formatSeconds(cfg.targetSec)}초`;
        const blindText = cfg.blindMode === 'full'
            ? '🙈 시작 즉시 가려짐 (완전 블라인드)'
            : `👁️ ${formatSeconds(cfg.blindHideSec)}초까지 표시 후 가려짐`;
        const burstText = cfg.overburst ? ' · 🔥 목표 초과 시 전원 버스트!' : '';
        countdownRules.textContent = `${blindText}${burstText}`;
        countdownNumber.textContent = remainSec > 0 ? String(remainSec) : 'GO!';
    }

    function renderRunningPhase({ gameData, currentPlayers, awakePlayers, amISleeping }) {
        const cfg = gameData.activeConfig || {};
        const participants = normalizeArray(gameData.participants);
        const submissions = gameData.submissions || {};
        const activeParticipants = participants.filter(name => awakePlayers.includes(name) || submissions[name] !== undefined);
        const doneCount = activeParticipants.filter(name => submissions[name] !== undefined).length;

        statusText.textContent = `⏱️ 라운드 ${gameData.roundNumber} · 측정 중`;
        renderRuleChips(cfg.blindMode, cfg.overburst);
        progressBadge.style.display = 'inline-block';
        progressBadge.textContent = `${doneCount} / ${activeParticipants.length}명 완료`;

        runningTargetLabel.textContent = `🎯 목표: ${formatSeconds(cfg.targetSec)}초`;

        const isParticipant = participants.includes(myNickname);
        const alreadySubmitted = submissions[myNickname] !== undefined;
        const runKey = `${gameData.roundNumber}:${gameData.runStartedAt}`;

        if (activeRunKey !== runKey) {
            activeRunKey = runKey;
            activeBlindHideSec = Number(cfg.blindHideSec || 0);
            localStopped = alreadySubmitted;

            // 방금 시작된 라운드면 로컬 0.00초부터 정밀 시작 (중간 새로고침 시에만 경과 보정)
            const elapsedSinceDbStart = Math.max(0, Date.now() - Number(gameData.runStartedAt || Date.now()));
            const startOffsetMs = elapsedSinceDbStart > 1800 ? elapsedSinceDbStart : 0;
            localRunStartPerf = performance.now() - startOffsetMs;
        }

        if (!isParticipant || amISleeping) {
            stopClockLoop();
            canStopNow = false;
            clockBox.classList.remove('is-blinded', 'is-submitted');
            clockDisplay.textContent = '👀 관전';
            clockSub.textContent = amISleeping
                ? '수면방에 있어 이번 라운드는 관전 중입니다.'
                : '중간 입장하여 다음 라운드부터 참여합니다.';
            stopBtn.disabled = true;
            stopBtn.textContent = '관전 중';
            mySubmitMsg.textContent = '';
        } else if (alreadySubmitted || localStopped) {
            stopClockLoop();
            canStopNow = false;
            localStopped = true;
            clockBox.classList.remove('is-blinded');
            clockBox.classList.add('is-submitted');
            clockDisplay.textContent = '🔒 제출 완료!';
            clockSub.textContent = '모든 참가자가 멈추면 기록이 함께 공개됩니다.';
            stopBtn.disabled = true;
            stopBtn.textContent = '✅ 제출 완료';
            mySubmitMsg.textContent = '내 기록도 결과 공개 전까지 비밀입니다!';
        } else {
            canStopNow = true;
            clockBox.classList.remove('is-submitted');
            stopBtn.disabled = false;
            stopBtn.textContent = '🛑 STOP! (Space)';
            mySubmitMsg.textContent = `※ ${formatSeconds(cfg.autoCloseSec)}초 경과 시 미제출자는 자동 수면 처리됩니다.`;
            if (clockRafId === null) {
                tickLocalClock();
            }
        }

        // 하단 참가자 제출 현황 알약
        submitStatusBar.innerHTML = '';
        activeParticipants.forEach(name => {
            const isDone = submissions[name] !== undefined;
            const pill = document.createElement('div');
            pill.className = `sw-status-pill${isDone ? ' is-done' : ''}`;

            const dot = document.createElement('span');
            dot.className = 'sw-color-dot';
            dot.style.backgroundColor = resolveColor(name, currentPlayers);

            const label = document.createElement('span');
            label.textContent = `${name} ${isDone ? '✓' : '...'}`;

            pill.appendChild(dot);
            pill.appendChild(label);
            submitStatusBar.appendChild(pill);
        });
    }

    function renderFinishedPhase({ gameData, currentPlayers, amIHost, amISleeping }) {
        const cfg = gameData.activeConfig || {};
        const result = gameData.result;
        if (!result) return;

        currentHostFlag = amIHost && !amISleeping;

        statusText.textContent = `🏁 라운드 ${gameData.roundNumber} 결과`;
        renderRuleChips(cfg.blindMode, cfg.overburst);
        progressBadge.style.display = 'none';
        resultTargetInfo.textContent = `🎯 목표 시간: ${formatSeconds(cfg.targetSec)}초`;

        const finishKey = `${gameData.roundNumber}:${gameData.finishedAt}`;
        if (revealedResultKey !== finishKey) {
            revealedResultKey = finishKey;
            startSequentialReveal({
                result,
                targetSec: cfg.targetSec,
                currentPlayers
            });
        } else {
            updateFinishedFooterButtons();
        }
    }

    function handleVisibilityReturn() {
        if (!document.hidden && isRevealing) {
            revealAllImmediately();
        }
    }

    function destroy() {
        stopClockLoop();
        clearRevealTimers();
        document.removeEventListener('keydown', handleKeyDown);
    }

    return {
        showPhase,
        renderHostBar,
        renderSetupPhase,
        renderCountdownPhase,
        renderRunningPhase,
        renderFinishedPhase,
        handleVisibilityReturn,
        destroy
    };
}