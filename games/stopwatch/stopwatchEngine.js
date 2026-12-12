// games/stopwatch/stopwatchEngine.js: 스톱워치 게임 Firebase 실시간 동기화, 3초 카운트다운, 자동 마감·수면·뱃지 제어
import { db } from '../../js/core/firebase.js';
import { ref, set, update, onValue } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { setPlayerSleepStatus, setPlayerBadges } from '../../js/room/playerSync.js';
import {
    DEADLINE_NETWORK_GRACE_MS,
    getAwakePlayers,
    getHostName,
    isAuthority,
    normalizeArray,
    sanitizeSettings,
    createInitialStopwatchState,
    createCountdownRoundUpdates,
    evaluateStopwatchRound
} from './stopwatchRules.js';
import { createStopwatchUI } from './stopwatchUI.js';

export function prepareStopwatchGame(roomCode) {
    return set(ref(db, `rooms/${roomCode}/stopwatchGame`), createInitialStopwatchState());
}

export function startStopwatchGame(roomCode, myNickname) {
    const playersRef = ref(db, `rooms/${roomCode}/players`);
    const swGameRef = ref(db, `rooms/${roomCode}/stopwatchGame`);

    let currentPlayers = {};
    let playersLoaded = false;
    let currentGameData = null;

    let lastStartedRunRound = 0;
    let lastFinishedRound = 0;

    function getContext() {
        const awakePlayers = getAwakePlayers(currentPlayers);
        const hostName = getHostName(currentPlayers);
        const amIHost = hostName === myNickname;
        const amISleeping = currentPlayers[myNickname]?.isSleeping === true;
        return { awakePlayers, hostName, amIHost, amISleeping };
    }

    const ui = createStopwatchUI({
        myNickname,
        onSettingsChange: (newSettings) => {
            const { amIHost, amISleeping } = getContext();
            if (!amIHost || amISleeping || !currentGameData) return;
            if (currentGameData.phase !== 'setup' && currentGameData.phase !== 'finished') return;

            update(swGameRef, { settings: sanitizeSettings(newSettings) });
        },
        onStartRound: (latestSettings) => {
            const { awakePlayers, amIHost, amISleeping } = getContext();
            if (!amIHost || amISleeping || !currentGameData) return;
            if (currentGameData.phase !== 'setup' && currentGameData.phase !== 'finished') return;
            if (awakePlayers.length === 0) {
                alert('깨어 있는 참가자가 없습니다.');
                return;
            }

            const mergedData = {
                ...currentGameData,
                settings: sanitizeSettings(latestSettings)
            };
            update(swGameRef, createCountdownRoundUpdates(mergedData, awakePlayers));
        },
        onSubmitStop: (recordSec) => {
            if (!currentGameData || currentGameData.phase !== 'running') return;
            const mySubmitRef = ref(db, `rooms/${roomCode}/stopwatchGame/submissions/${myNickname}`);
            set(mySubmitRef, recordSec).catch((err) => {
                console.error('스톱워치 기록 제출 실패:', err);
            });
        }
    });

    function updateSidebarBadges() {
        const counts = currentGameData?.hitCounts || {};
        const badges = {};
        Object.keys(currentPlayers).forEach(name => {
            badges[name] = `${Number(counts[name] || 0)}회`;
        });
        setPlayerBadges(badges);
    }

    function finalizeCurrentRound(timedOutPlayers = []) {
        if (!currentGameData || currentGameData.phase !== 'running') return;
        const roundNum = Number(currentGameData.roundNumber || 0);
        if (lastFinishedRound === roundNum) return;
        lastFinishedRound = roundNum;

        const cfg = currentGameData.activeConfig || {};
        const participants = normalizeArray(currentGameData.participants);
        const submissions = currentGameData.submissions || {};

        const result = evaluateStopwatchRound({
            targetSec: cfg.targetSec,
            overburst: cfg.overburst,
            participants,
            submissions,
            timedOutPlayers
        });

        // 누적 당첨 횟수 갱신 (잭팟 시 당사자 제외 전원 +1, 버스트/일반 시 당첨자 +1)
        const nextHitCounts = { ...(currentGameData.hitCounts || {}) };
        result.losers.forEach(name => {
            nextHitCounts[name] = Number(nextHitCounts[name] || 0) + 1;
        });

        update(swGameRef, {
            phase: 'finished',
            finishedAt: Date.now(),
            result,
            hitCounts: nextHitCounts
        }).catch((err) => {
            console.error('스톱워치 결과 저장 실패:', err);
            lastFinishedRound = 0;
        });

        // 시간 초과 미제출자 자동 수면방 이동
        timedOutPlayers.forEach(name => {
            setPlayerSleepStatus(roomCode, name, true);
        });
    }

    function checkAutoFinish() {
        if (!currentGameData || currentGameData.phase !== 'running') return;

        const { awakePlayers, hostName } = getContext();
        if (awakePlayers.length === 0) return;

        const authority = isAuthority(awakePlayers, hostName, myNickname);
        const participants = normalizeArray(currentGameData.participants);
        const submissions = currentGameData.submissions || {};

        // 아직 제출하지 않은 '깨어 있는' 참가자 확인
        const pendingAwake = participants.filter(
            name => awakePlayers.includes(name) && submissions[name] === undefined
        );

        if (pendingAwake.length === 0) {
            if (authority) {
                finalizeCurrentRound([]);
            }
            return;
        }

        const deadlineAt = Number(currentGameData.deadlineAt || 0);
        const diffMs = deadlineAt - Date.now();
        if (deadlineAt > 0 && diffMs <= 0) {
            if (authority || (diffMs <= -1500 && awakePlayers[0] === myNickname)) {
                finalizeCurrentRound(pendingAwake);
            }
        }
    }

    function tickTimers() {
        if (!currentGameData || !playersLoaded) return;

        const { awakePlayers, hostName } = getContext();

        if (currentGameData.phase === 'countdown') {
            const diffMs = Number(currentGameData.runStartsAt || 0) - Date.now();
            const remainSec = Math.max(0, Math.ceil(diffMs / 1000));
            ui.renderCountdownPhase({ gameData: currentGameData, remainSec });

            if (diffMs <= 0 && awakePlayers.length > 0) {
                const authority = isAuthority(awakePlayers, hostName, myNickname);
                const fallback = diffMs <= -1200 && awakePlayers[0] === myNickname;
                const roundNum = Number(currentGameData.roundNumber || 0);

                if ((authority || fallback) && lastStartedRunRound !== roundNum) {
                    lastStartedRunRound = roundNum;
                    const autoCloseSec = Number(currentGameData.activeConfig?.autoCloseSec || 15);
                    const now = Date.now();

                    update(swGameRef, {
                        phase: 'running',
                        runStartedAt: now,
                        deadlineAt: now + Math.round(autoCloseSec * 1000) + DEADLINE_NETWORK_GRACE_MS
                    }).catch((err) => {
                        console.error('스톱워치 시작 전환 실패:', err);
                        lastStartedRunRound = 0;
                    });
                }
            }
            return;
        }

        if (currentGameData.phase === 'running') {
            checkAutoFinish();
        }
    }

    function syncView() {
        if (!currentGameData || !playersLoaded) return;

        const { awakePlayers, amIHost, amISleeping } = getContext();
        const phase = currentGameData.phase;

        updateSidebarBadges();
        ui.renderHostBar({ gameData: currentGameData, amIHost, amISleeping });
        ui.showPhase(phase);

        if (phase === 'setup') {
            ui.renderSetupPhase({
                gameData: currentGameData,
                amIHost,
                amISleeping,
                awakeCount: awakePlayers.length
            });
        } else if (phase === 'countdown') {
            const diffMs = Number(currentGameData.runStartsAt || 0) - Date.now();
            ui.renderCountdownPhase({
                gameData: currentGameData,
                remainSec: Math.max(0, Math.ceil(diffMs / 1000))
            });
        } else if (phase === 'running') {
            ui.renderRunningPhase({
                gameData: currentGameData,
                currentPlayers,
                awakePlayers,
                amISleeping
            });
            checkAutoFinish();
        } else if (phase === 'finished') {
            ui.renderFinishedPhase({
                gameData: currentGameData,
                currentPlayers,
                amIHost,
                amISleeping
            });
        }
    }

    const handleVisibilityChange = () => ui.handleVisibilityReturn();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const timerInterval = setInterval(tickTimers, 150);

    const unsubPlayers = onValue(playersRef, (snapshot) => {
        currentPlayers = snapshot.exists() ? snapshot.val() : {};
        playersLoaded = true;
        syncView();
    });

    const unsubGame = onValue(swGameRef, (snapshot) => {
        if (!snapshot.exists()) return;
        currentGameData = snapshot.val();
        syncView();
    });

    return () => {
        clearInterval(timerInterval);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        unsubPlayers();
        unsubGame();
        ui.destroy();
        setPlayerBadges({});
    };
}