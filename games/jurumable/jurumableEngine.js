// games/jurumable/jurumableEngine.js: 주루마블 Firebase 실시간 동기화, 타이머, 지목/팝업 액션 제어
import { db } from '../../js/core/firebase.js';
import { ref, set, update, onValue } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { setPlayerSleepStatus, setPlayerBadges } from '../../js/room/playerSync.js';
import {
    TIMEOUT_GRACE_MS,
    getAwakePlayers,
    getHostName,
    isAuthority,
    createInitialJurumableState,
    createPlayingJurumableState,
    computePlayerSyncUpdates,
    computeRollActionUpdates,
    computePickTargetUpdates,
    computeMissionCompleteUpdates,
    computeTimeoutUpdates
} from './jurumableRules.js';
import { createJurumableSetupUI } from './jurumableSetupUI.js';
import { createJurumablePlayUI } from './jurumablePlayUI.js';
import { sendSystemMessage } from '../../js/room/chatSync.js';

export function prepareJurumableGame(roomCode) {
    return set(ref(db, `rooms/${roomCode}/jurumableGame`), createInitialJurumableState());
}

export function startJurumableGame(roomCode, myNickname) {
    const playersRef = ref(db, `rooms/${roomCode}/players`);
    const juruGameRef = ref(db, `rooms/${roomCode}/jurumableGame`);

    let currentPlayers = {};
    let playersLoaded = false;
    let currentGameData = null;

    let lastSeenRollId = 0;
    let lastActionTurnKey = '';
    let lastPickedTurnKey = '';
    let lastTimedOutTurnKey = '';

    function getContext() {
        const awakePlayers = getAwakePlayers(currentPlayers);
        const hostName = getHostName(currentPlayers);
        const amIHost = hostName === myNickname;
        const amISleeping = currentPlayers[myNickname]?.isSleeping === true;
        return { awakePlayers, hostName, amIHost, amISleeping };
    }

    const setupUI = createJurumableSetupUI({
        getAwakeCount: () => getContext().awakePlayers.length,
        onStartGame: handleStartGame
    });

    const playUI = createJurumablePlayUI({
        myNickname,
        onMainAction: handleMainActionClick,
        onPickTarget: handlePickTarget,
        onNewGame: () => {
            const { amIHost, amISleeping } = getContext();
            if (!amIHost || amISleeping) return;
            prepareJurumableGame(roomCode);
        }
    });

    function updateSidebarBadges() {
        if (!currentGameData || currentGameData.phase === 'setup') {
            setPlayerBadges({});
            return;
        }
        const states = currentGameData.playerStates || {};
        const targetLaps = Number(currentGameData.targetLaps || 0);
        const badges = {};

        Object.keys(currentPlayers).forEach(name => {
            const st = states[name];
            if (!st) return;
            const lap = Number(st.lap || 0);
            badges[name] = targetLaps > 0
                ? `${Math.min(lap, targetLaps)}/${targetLaps}바퀴`
                : `${lap}바퀴`;
        });
        setPlayerBadges(badges);
    }

    function handleStartGame(setupConfig) {
        const { awakePlayers, amIHost, amISleeping } = getContext();
        if (!amIHost || amISleeping || !currentGameData || currentGameData.phase !== 'setup') return;
        if (awakePlayers.length === 0) {
            alert('깨어 있는 참가자가 없습니다.');
            return;
        }

        update(juruGameRef, createPlayingJurumableState(setupConfig, awakePlayers, currentPlayers));
    }

    function handlePickTarget(targetNickname) {
        const { amISleeping } = getContext();
        if (playUI.isBusy() || amISleeping || !currentGameData || currentGameData.phase !== 'playing') return;
        if (currentGameData.turnStage !== 'mission') return;

        const mission = currentGameData.activeMission;
        if (!mission || mission.type !== 'pick_one' || mission.stage !== 'picking') return;
        if (mission.player !== myNickname) return;

        const pickKey = `${currentGameData.gameId}:${currentGameData.turnNumber}`;
        if (lastPickedTurnKey === pickKey) return;
        lastPickedTurnKey = pickKey;

        const updates = computePickTargetUpdates(currentGameData, myNickname, targetNickname);
        if (!updates) {
            lastPickedTurnKey = '';
            return;
        }

        update(juruGameRef, updates).catch((err) => {
            console.error('지목 대상 저장 실패:', err);
            lastPickedTurnKey = '';
        });
    }

    function handleMainActionClick() {
        const { amISleeping } = getContext();
        if (playUI.isBusy() || amISleeping || !currentGameData || currentGameData.phase !== 'playing') return;

        const turnStage = currentGameData.turnStage || 'roll';

        if (turnStage === 'roll') {
            if (currentGameData.currentPlayer !== myNickname) return;

            const turnKey = `${currentGameData.gameId}:${currentGameData.turnNumber}:roll`;
            if (lastActionTurnKey === turnKey) return;
            lastActionTurnKey = turnKey;

            const rolled = Math.floor(Math.random() * 6) + 1;
            const updates = computeRollActionUpdates(currentGameData, myNickname, rolled);
            if (!updates) {
                lastActionTurnKey = '';
                return;
            }
            update(juruGameRef, updates).then(() => {
                if (updates.phase === 'finished') {
                    sendSystemMessage(roomCode, `🏁 [주루마블]이 종료되었습니다! (${myNickname}님 완주)`);
                }
            }).catch((err) => {
                console.error('주루마블 주사위 저장 실패:', err);
                lastActionTurnKey = '';
            });
            return;
        }

        if (turnStage === 'mission') {
            const mission = currentGameData.activeMission || {};
            if (mission.stage === 'picking') return;

            const finisher = mission.turnFinisher || currentGameData.currentPlayer;
            if (finisher !== myNickname) return;

            const turnKey = `${currentGameData.gameId}:${currentGameData.turnNumber}:mission`;
            if (lastActionTurnKey === turnKey) return;
            lastActionTurnKey = turnKey;

            const updates = computeMissionCompleteUpdates(currentGameData);
            update(juruGameRef, updates).catch((err) => {
                console.error('주루마블 다음 턴 저장 실패:', err);
                lastActionTurnKey = '';
            });
        }
    }

    function handleRollTimeout() {
        if (!currentGameData || currentGameData.phase !== 'playing' || currentGameData.turnStage !== 'roll') return;
        const timedOutPlayer = currentGameData.currentPlayer;
        if (!timedOutPlayer) return;

        const turnKey = `${currentGameData.gameId}:${currentGameData.turnNumber}`;
        if (lastTimedOutTurnKey === turnKey) return;
        lastTimedOutTurnKey = turnKey;

        update(juruGameRef, computeTimeoutUpdates(currentGameData, timedOutPlayer));
        setPlayerSleepStatus(roomCode, timedOutPlayer, true);
    }

    function updateTimerDisplay() {
        if (playUI.isBusy()) return;
        if (
            !currentGameData ||
            currentGameData.phase !== 'playing' ||
            currentGameData.turnStage !== 'roll' ||
            !currentGameData.currentPlayer
        ) {
            playUI.hideTimer();
            return;
        }

        const diffMs = (currentGameData.turnEndsAt || 0) - Date.now();
        const remainSec = Math.min(20, Math.max(0, Math.ceil(diffMs / 1000)));
        playUI.renderTimer(remainSec);

        const { awakePlayers, hostName } = getContext();
        if (diffMs <= -TIMEOUT_GRACE_MS && awakePlayers.length > 0) {
            if (isAuthority(awakePlayers, hostName, myNickname)) {
                handleRollTimeout();
            } else if (diffMs <= -(TIMEOUT_GRACE_MS + 1500) && awakePlayers[0] === myNickname) {
                handleRollTimeout();
            }
        }
    }

    function syncView() {
        if (!currentGameData || !playersLoaded) return;

        const lastRoll = currentGameData.lastRoll;
        if (lastRoll && lastRoll.id && lastRoll.id !== lastSeenRollId) {
            lastSeenRollId = lastRoll.id;
            if (Date.now() - lastRoll.id < 4000) {
                playUI.playRollOverlay(
                    lastRoll,
                    () => ({ gameData: currentGameData, amISleeping: getContext().amISleeping }),
                    syncView
                );
                return;
            }
        }

        if (playUI.isBusy()) return;

        const { awakePlayers, hostName, amIHost, amISleeping } = getContext();
        const phase = currentGameData.phase;

        if (phase === 'playing' && isAuthority(awakePlayers, hostName, myNickname)) {
            const syncUpdates = computePlayerSyncUpdates(currentGameData, awakePlayers, currentPlayers);
            if (syncUpdates) {
                update(juruGameRef, syncUpdates);
                return;
            }
        }

        updateSidebarBadges();
        playUI.showPhase(phase);

        if (phase === 'setup') {
            playUI.renderSetupHeader();
            setupUI.render({ gameData: currentGameData, amIHost, amISleeping });
        } else if (phase === 'playing') {
            playUI.renderPlayingPhase({ gameData: currentGameData, amISleeping });
            updateTimerDisplay();
        } else if (phase === 'finished') {
            playUI.renderFinishedPhase({
                gameData: currentGameData,
                currentPlayers,
                amIHost,
                amISleeping
            });
        }
    }

    const handleVisibilityChange = () => {
        if (!document.hidden && playUI.isBusy()) {
            playUI.cancelAnimations();
            syncView();
        }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const timerInterval = setInterval(updateTimerDisplay, 250);

    const unsubPlayers = onValue(playersRef, (snapshot) => {
        currentPlayers = snapshot.exists() ? snapshot.val() : {};
        playersLoaded = true;
        syncView();
    });

    const unsubGame = onValue(juruGameRef, (snapshot) => {
        if (!snapshot.exists()) return;
        currentGameData = snapshot.val();
        syncView();
    });

    return () => {
        playUI.cancelAnimations();
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        clearInterval(timerInterval);
        unsubPlayers();
        unsubGame();
        setPlayerBadges({});
    };
}