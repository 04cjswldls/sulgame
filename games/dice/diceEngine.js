// games/dice/diceEngine.js: 주사위 게임 Firebase 실시간 동기화 및 이벤트 제어
import { db } from '../../js/core/firebase.js';
import { ref, set, update, onValue } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { setPlayerSleepStatus, setPlayerBadges } from '../../js/room/playerSync.js';
import {
    NORMAL_TURN_MS,
    TIMEOUT_GRACE_MS,
    getAwakePlayers,
    getHostName,
    isAuthority,
    normalizeSeats,
    findNextAvailablePlayer,
    createInitialDiceState,
    createPlayingDiceState,
    computeSeatSyncUpdates,
    computeRollUpdates
} from './diceRules.js';
import { createDiceUI } from './diceUI.js';
import { sendSystemMessage } from '../../js/room/chatSync.js';

export function prepareDiceGame(roomCode) {
    return set(ref(db, `rooms/${roomCode}/diceGame`), createInitialDiceState(2));
}

export function startDiceGame(roomCode, myNickname) {
    const ui = createDiceUI(myNickname);
    const { quickButtons, bottleInput, startBtn, rollBtn, earlyNewBtn, newGameBtn } = ui.elements;

    const playersRef = ref(db, `rooms/${roomCode}/players`);
    const diceGameRef = ref(db, `rooms/${roomCode}/diceGame`);

    let currentPlayers = {};
    let playersLoaded = false;
    let currentGameData = null;

    let lastSeenRollId = 0;
    let lastRolledTurnKey = '';
    let lastTimedOutTurnKey = '';

    function getContext() {
        const awakePlayers = getAwakePlayers(currentPlayers);
        const hostName = getHostName(currentPlayers);
        const amIHost = hostName === myNickname;
        const amISleeping = currentPlayers[myNickname]?.isSleeping === true;
        return { awakePlayers, hostName, amIHost, amISleeping };
    }

    function updateSidebarBadges() {
        if (!currentGameData || currentGameData.phase === 'setup') {
            setPlayerBadges({});
            return;
        }
        const drinkCounts = currentGameData.drinkCounts || {};
        const badges = {};
        Object.keys(currentPlayers).forEach(name => {
            badges[name] = `${drinkCounts[name] || 0}잔`;
        });
        setPlayerBadges(badges);
    }

    function handleTurnTimeout() {
        if (!currentGameData || currentGameData.phase !== 'playing') return;
        const timedOutPlayer = currentGameData.currentPlayer;
        if (!timedOutPlayer) return;

        const turnKey = `${currentGameData.gameId}:${currentGameData.turnNumber}`;
        if (lastTimedOutTurnKey === turnKey) return;
        lastTimedOutTurnKey = turnKey;

        const oldSeats = normalizeSeats(currentGameData.seats);
        const newSeats = oldSeats.filter(name => name !== timedOutPlayer);
        const nextPlayer = findNextAvailablePlayer(oldSeats, newSeats, timedOutPlayer, currentGameData.direction);

        update(diceGameRef, {
            seats: newSeats,
            currentPlayer: nextPlayer,
            isDrinkReroll: false,
            turnNumber: (currentGameData.turnNumber || 0) + 1,
            turnEndsAt: nextPlayer ? Date.now() + NORMAL_TURN_MS : 0
        });

        setPlayerSleepStatus(roomCode, timedOutPlayer, true);
    }

    function updateTimerDisplay() {
        if (ui.isOverlayPlaying()) return;
        if (!currentGameData || currentGameData.phase !== 'playing' || !currentGameData.currentPlayer) {
            ui.hideTimer();
            return;
        }

        const isDrinkReroll = currentGameData.isDrinkReroll === true;
        const maxSec = isDrinkReroll ? 35 : 20;
        const diffMs = (currentGameData.turnEndsAt || 0) - Date.now();
        const remainSec = Math.min(maxSec, Math.max(0, Math.ceil(diffMs / 1000)));

        ui.renderTimer(remainSec, isDrinkReroll);

        const { awakePlayers, hostName } = getContext();
        if (diffMs <= -TIMEOUT_GRACE_MS && awakePlayers.length > 0) {
            if (isAuthority(awakePlayers, hostName, myNickname)) {
                handleTurnTimeout();
            } else if (diffMs <= -(TIMEOUT_GRACE_MS + 1500) && awakePlayers[0] === myNickname) {
                handleTurnTimeout();
            }
        }
    }

    function syncView() {
        if (!currentGameData || !playersLoaded) return;

        // 새 주사위 굴림이 들어오면 오버레이 연출 후 화면 갱신
        const lastRoll = currentGameData.lastRoll;
        if (lastRoll && lastRoll.id && lastRoll.id !== lastSeenRollId) {
            lastSeenRollId = lastRoll.id;
            if (Date.now() - lastRoll.id < 3500) {
                ui.playRollOverlay(lastRoll, syncView);
                return;
            }
        }

        if (ui.isOverlayPlaying()) return;

        const { awakePlayers, hostName, amIHost, amISleeping } = getContext();
        const phase = currentGameData.phase;

        if (phase === 'playing' && isAuthority(awakePlayers, hostName, myNickname)) {
            const seatUpdates = computeSeatSyncUpdates(currentGameData, awakePlayers);
            if (seatUpdates) {
                update(diceGameRef, seatUpdates);
                return;
            }
        }

        updateSidebarBadges();
        ui.showPhase(phase);

        if (phase === 'setup') {
            ui.renderSetupPhase({ awakePlayers, amIHost, amISleeping });
        } else if (phase === 'playing') {
            ui.renderPlayingPhase({ gameData: currentGameData, amIHost, amISleeping });
            updateTimerDisplay();
        } else if (phase === 'finished') {
            ui.renderFinishedPhase({
                gameData: currentGameData,
                currentPlayers,
                amIHost,
                amISleeping
            });
        }
    }

    // === 이벤트 연결 ===
    quickButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            bottleInput.value = btn.dataset.bottles;
            ui.syncSetupBottleUI(bottleInput.value);
        });
    });

    bottleInput.addEventListener('input', () => {
        ui.syncSetupBottleUI(bottleInput.value);
    });

    startBtn.addEventListener('click', () => {
        const { awakePlayers, amIHost, amISleeping } = getContext();
        if (!amIHost || amISleeping || !currentGameData || currentGameData.phase !== 'setup') return;

        const bottles = Math.floor(Number(bottleInput.value));
        if (!Number.isFinite(bottles) || bottles < 1) {
            alert('소주 병 수는 1 이상의 숫자로 입력해주세요!');
            bottleInput.focus();
            return;
        }

        if (awakePlayers.length === 0) {
            alert('깨어 있는 참가자가 없습니다.');
            return;
        }

        update(diceGameRef, createPlayingDiceState(bottles, awakePlayers));
    });

    rollBtn.addEventListener('click', () => {
        const { amISleeping } = getContext();
        if (ui.isOverlayPlaying() || amISleeping || !currentGameData || currentGameData.phase !== 'playing') return;
        if (currentGameData.currentPlayer !== myNickname) return;

        const turnKey = `${currentGameData.gameId}:${currentGameData.turnNumber}`;
        if (lastRolledTurnKey === turnKey) return;
        lastRolledTurnKey = turnKey;

        const rolled = Math.floor(Math.random() * 6) + 1;
        const updates = computeRollUpdates(currentGameData, myNickname, rolled);
        if (!updates) {
            lastRolledTurnKey = '';
            return;
        }

        update(diceGameRef, updates).then(() => {
            if (updates.phase === 'finished') {
                sendSystemMessage(roomCode, '🏁 [주사위 게임]이 종료되었습니다.');
            }
        }).catch((err) => {
            console.error('주사위 굴리기 실패:', err);
            lastRolledTurnKey = '';
        });
    });

    newGameBtn.addEventListener('click', () => {
        const { amIHost, amISleeping } = getContext();
        if (!amIHost || amISleeping) return;
        bottleInput.value = '2';
        prepareDiceGame(roomCode);
    });

    if (earlyNewBtn) {
        earlyNewBtn.addEventListener('click', () => {
            const { amIHost, amISleeping } = getContext();
            if (!amIHost || amISleeping || !currentGameData || currentGameData.phase !== 'playing') return;
            if (Number(currentGameData.remainingBottleShots || 0) > 0) return;

            if (confirm('남은 잔을 정리하고 결과를 보고 끝낼까요?')) {
                update(diceGameRef, {
                    phase: 'finished',
                    endedEarly: true,
                    currentPlayer: null,
                    isDrinkReroll: false,
                    turnNumber: (currentGameData.turnNumber || 0) + 1,
                    turnEndsAt: 0
                });
                sendSystemMessage(roomCode, '🏁 [주사위 게임]이 종료되었습니다.');
            }
        });
    }

    const timerInterval = setInterval(updateTimerDisplay, 250);

    const unsubPlayers = onValue(playersRef, (snapshot) => {
        currentPlayers = snapshot.exists() ? snapshot.val() : {};
        playersLoaded = true;
        syncView();
    });

    const unsubGame = onValue(diceGameRef, (snapshot) => {
        if (!snapshot.exists()) return;
        currentGameData = snapshot.val();
        syncView();
    });

    return () => {
        ui.clearOverlayTimers();
        clearInterval(timerInterval);
        unsubPlayers();
        unsubGame();
        setPlayerBadges({});
    };
}