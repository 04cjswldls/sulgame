// games/nunchi/nunchiEngine.js: 눈치 게임 Firebase 실시간 동기화, serverTimeOffset 보정, 타이머·뱃지 제어
import { db } from '../../js/core/firebase.js';
import {
    ref,
    set,
    push,
    update,
    onValue,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { setPlayerBadges } from '../../js/room/playerSync.js';
import {
    MIN_PLAY_PLAYERS,
    getAwakePlayers,
    getHostName,
    isAuthority,
    normalizeArray,
    sanitizeSettings,
    createInitialNunchiState,
    createCountdownRoundUpdates,
    evaluateNunchiTimeline
} from './nunchiRules.js';
import { createNunchiUI } from './nunchiUI.js';

export function prepareNunchiGame(roomCode) {
    return set(ref(db, `rooms/${roomCode}/nunchiGame`), createInitialNunchiState());
}

export function startNunchiGame(roomCode, myNickname) {
    const offsetRef = ref(db, '.info/serverTimeOffset');
    const playersRef = ref(db, `rooms/${roomCode}/players`);
    const nunchiGameRef = ref(db, `rooms/${roomCode}/nunchiGame`);

    let serverTimeOffset = 0;
    let currentPlayers = {};
    let playersLoaded = false;
    let currentGameData = null;

    let lastStartedRunRound = 0;
    let lastFinishedRound = 0;
    let latestMyCount = 0;

    function getServerNow() {
        return Date.now() + serverTimeOffset;
    }

    function getContext() {
        const awakePlayers = getAwakePlayers(currentPlayers);
        const hostName = getHostName(currentPlayers);
        const amIHost = hostName === myNickname;
        const amISleeping = currentPlayers[myNickname]?.isSleeping === true;
        return { awakePlayers, hostName, amIHost, amISleeping };
    }

    const ui = createNunchiUI({
        myNickname,
        onSettingsChange: (newSettings) => {
            const { amIHost, amISleeping } = getContext();
            if (!amIHost || amISleeping || !currentGameData) return;
            if (currentGameData.phase !== 'setup' && currentGameData.phase !== 'finished') return;

            update(nunchiGameRef, { settings: sanitizeSettings(newSettings) });
        },
        onStartRound: (latestSettings) => {
            const { awakePlayers, amIHost, amISleeping } = getContext();
            if (!amIHost || amISleeping || !currentGameData) return;
            if (currentGameData.phase !== 'setup' && currentGameData.phase !== 'finished') return;
            if (awakePlayers.length < MIN_PLAY_PLAYERS) {
                alert(`최소 ${MIN_PLAY_PLAYERS}명 이상부터 시작할 수 있습니다.`);
                return;
            }

            const mergedData = {
                ...currentGameData,
                settings: sanitizeSettings(latestSettings)
            };
            update(nunchiGameRef, createCountdownRoundUpdates(mergedData, awakePlayers, getServerNow()));
        },
        onShout: () => {
            if (!currentGameData || currentGameData.phase !== 'running') return;
            ui.markLocalShoutPending(latestMyCount);

            push(ref(db, `rooms/${roomCode}/nunchiGame/shouts`), {
                player: myNickname,
                roundNumber: Number(currentGameData.roundNumber || 0),
                ts: serverTimestamp()
            }).catch((err) => {
                console.error('눈치 게임 외치기 전송 실패:', err);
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

    function finalizeRound(result) {
        if (!currentGameData || currentGameData.phase !== 'running') return;
        const roundNum = Number(currentGameData.roundNumber || 0);
        if (lastFinishedRound === roundNum) return;
        lastFinishedRound = roundNum;

        const nextHitCounts = { ...(currentGameData.hitCounts || {}) };
        (result.losers || []).forEach(name => {
            nextHitCounts[name] = Number(nextHitCounts[name] || 0) + 1;
        });

        // 시간 초과 시에도 수면방 이동 없이 전원 당첨으로만 처리
        update(nunchiGameRef, {
            phase: 'finished',
            finishedAt: getServerNow(),
            result,
            hitCounts: nextHitCounts
        }).catch((err) => {
            console.error('눈치 게임 결과 저장 실패:', err);
            lastFinishedRound = 0;
        });
    }

    function evaluateAndRenderRunning() {
        if (!currentGameData || currentGameData.phase !== 'running') return;

        const { awakePlayers, hostName, amISleeping } = getContext();
        const serverNow = getServerNow();
        const deadlineAt = Number(currentGameData.deadlineAt || 0);
        const isTimedOut = deadlineAt > 0 && serverNow >= deadlineAt;

        const evaluation = evaluateNunchiTimeline({
            rawShouts: currentGameData.shouts,
            roundNumber: currentGameData.roundNumber,
            participants: normalizeArray(currentGameData.participants),
            awakePlayers,
            activeConfig: currentGameData.activeConfig,
            serverNow,
            forceSettle: isTimedOut
        });

        latestMyCount = Number(evaluation.playerCounts?.[myNickname] || 0);

        if (evaluation.status === 'finished' && evaluation.result) {
            if (awakePlayers.length > 0) {
                const authority = isAuthority(awakePlayers, hostName, myNickname);
                const fallback = isTimedOut && (serverNow - deadlineAt >= 1500) && awakePlayers[0] === myNickname;
                if (authority || fallback) {
                    finalizeRound(evaluation.result);
                }
            }
            return;
        }

        const remainSec = Math.max(0, Math.ceil((deadlineAt - serverNow) / 1000));
        ui.renderRunningPhase({
            gameData: currentGameData,
            currentPlayers,
            awakePlayers,
            amISleeping,
            evaluation,
            remainSec
        });
    }

    function tickTimers() {
        if (!currentGameData || !playersLoaded) return;

        const { awakePlayers, hostName } = getContext();
        const serverNow = getServerNow();

        if (currentGameData.phase === 'countdown') {
            const diffMs = Number(currentGameData.runStartsAt || 0) - serverNow;
            const remainSec = Math.max(0, Math.ceil(diffMs / 1000));
            ui.renderCountdownPhase({ gameData: currentGameData, remainSec });

            if (diffMs <= 0 && awakePlayers.length > 0) {
                const authority = isAuthority(awakePlayers, hostName, myNickname);
                const fallback = diffMs <= -1200 && awakePlayers[0] === myNickname;
                const roundNum = Number(currentGameData.roundNumber || 0);

                if ((authority || fallback) && lastStartedRunRound !== roundNum) {
                    lastStartedRunRound = roundNum;
                    const limitSec = Number(currentGameData.activeConfig?.timeLimitSec || 15);
                    const now = getServerNow();

                    update(nunchiGameRef, {
                        phase: 'running',
                        runStartedAt: now,
                        deadlineAt: now + limitSec * 1000
                    }).catch((err) => {
                        console.error('눈치 게임 시작 전환 실패:', err);
                        lastStartedRunRound = 0;
                    });
                }
            }
            return;
        }

        if (currentGameData.phase === 'running') {
            evaluateAndRenderRunning();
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
            const diffMs = Number(currentGameData.runStartsAt || 0) - getServerNow();
            ui.renderCountdownPhase({
                gameData: currentGameData,
                remainSec: Math.max(0, Math.ceil(diffMs / 1000))
            });
        } else if (phase === 'running') {
            evaluateAndRenderRunning();
        } else if (phase === 'finished') {
            ui.renderFinishedPhase({
                gameData: currentGameData,
                currentPlayers,
                amIHost,
                amISleeping
            });
        }
    }

    const timerInterval = setInterval(tickTimers, 80);

    const unsubOffset = onValue(offsetRef, (snapshot) => {
        serverTimeOffset = Number(snapshot.val() || 0);
    });

    const unsubPlayers = onValue(playersRef, (snapshot) => {
        currentPlayers = snapshot.exists() ? snapshot.val() : {};
        playersLoaded = true;
        syncView();
    });

    const unsubGame = onValue(nunchiGameRef, (snapshot) => {
        if (!snapshot.exists()) return;
        currentGameData = snapshot.val();
        syncView();
    });

    return () => {
        clearInterval(timerInterval);
        unsubOffset();
        unsubPlayers();
        unsubGame();
        ui.destroy();
        setPlayerBadges({});
    };
}