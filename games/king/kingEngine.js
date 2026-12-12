// games/king/kingEngine.js: 왕 게임 Firebase 실시간 동기화, 다중 명령(1~3회), 번호 재셔플, 타이머 제어
import { db } from '../../js/core/firebase.js';
import { ref, set, get, update, onValue } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { setPlayerSleepStatus } from '../../js/room/playerSync.js';
import {
    MIN_KING_PLAYERS,
    REVEAL_DELAY_MS,
    TIMEOUT_GRACE_MS,
    sanitizeCommandsPerRound,
    normalizeArray,
    getAwakePlayers,
    getHostName,
    isAuthority,
    createInitialKingState,
    createNextKingRoundUpdates,
    createNextCommandUpdates
} from './kingRules.js';
import { createKingUI } from './kingUI.js';

export async function prepareKingGame(roomCode) {
    const playersSnap = await get(ref(db, `rooms/${roomCode}/players`));
    const players = playersSnap.exists() ? playersSnap.val() : {};
    return set(ref(db, `rooms/${roomCode}/kingGame`), createInitialKingState(players));
}

export function startKingGame(roomCode, myNickname) {
    const playersRef = ref(db, `rooms/${roomCode}/players`);
    const kingGameRef = ref(db, `rooms/${roomCode}/kingGame`);

    let currentPlayers = {};
    let playersLoaded = false;
    let currentGameData = null;

    let lastDeclaredKey = '';
    let lastTimedOutKey = '';
    let lastAdvanceKey = '';

    function getContext() {
        const awakePlayers = getAwakePlayers(currentPlayers);
        const hostName = getHostName(currentPlayers);
        const amIHost = hostName === myNickname;
        const amISleeping = currentPlayers[myNickname]?.isSleeping === true;
        return { awakePlayers, hostName, amIHost, amISleeping };
    }

    const ui = createKingUI({
        myNickname,
        onSettingsChange: ({ anonymousKing, commandsPerRound }) => {
            const { amIHost, amISleeping } = getContext();
            if (!amIHost || amISleeping || !currentGameData) return;

            const newSettings = {
                anonymousKing: Boolean(anonymousKing),
                commandsPerRound: sanitizeCommandsPerRound(commandsPerRound)
            };
            const updates = { settings: newSettings };

            if (currentGameData.phase === 'need_players') {
                updates.activeSettings = newSettings;
            }
            update(kingGameRef, updates);
        },
        onDeclareCommand: ({ selectAll, targetNumbers, text }) => {
            const { amISleeping } = getContext();
            if (amISleeping || !currentGameData || currentGameData.phase !== 'writing') return;
            if (currentGameData.king !== myNickname) return;

            const commandIndex = Number(currentGameData.commandIndex || 1);
            const declareKey = `${currentGameData.roundNumber}:${commandIndex}`;
            if (lastDeclaredKey === declareKey) return;

            lastDeclaredKey = declareKey;
            const now = Date.now();
            const prevRevealedSet = new Set(normalizeArray(currentGameData.revealedNumbers).map(Number));
            const hasHiddenTarget = targetNumbers.some(num => !prevRevealedSet.has(Number(num)));

            update(kingGameRef, {
                phase: 'declared',
                commandEndsAt: 0,
                command: {
                    selectAll: Boolean(selectAll),
                    targetNumbers,
                    text,
                    declaredAt: now,
                    revealAt: hasHiddenTarget ? now + REVEAL_DELAY_MS : now
                }
            }).catch((err) => {
                console.error('왕 명령 선포 실패:', err);
                lastDeclaredKey = '';
            });
        },
        onNextCommand: ({ reshuffle }) => {
            const { awakePlayers, amISleeping } = getContext();
            if (amISleeping || !currentGameData || currentGameData.phase !== 'declared') return;
            if (currentGameData.king !== myNickname) return;

            const cmd = currentGameData.command;
            if (!cmd || Date.now() < Number(cmd.revealAt || 0)) return;

            const maxCommands = sanitizeCommandsPerRound(currentGameData.activeSettings?.commandsPerRound);
            const commandIndex = Number(currentGameData.commandIndex || 1);
            if (commandIndex >= maxCommands) return;

            const advanceKey = `${currentGameData.roundNumber}:${commandIndex}:${cmd.declaredAt}`;
            if (lastAdvanceKey === advanceKey) return;
            lastAdvanceKey = advanceKey;

            const updates = createNextCommandUpdates(currentGameData, awakePlayers, {
                reshuffle: Boolean(reshuffle)
            });

            update(kingGameRef, updates).catch((err) => {
                console.error('다음 명령 전환 실패:', err);
                lastAdvanceKey = '';
            });
        },
        onNextRound: () => {
            const { awakePlayers, amIHost, amISleeping } = getContext();
            if (amISleeping || !currentGameData || currentGameData.phase !== 'declared') return;

            const cmd = currentGameData.command;
            if (!cmd || Date.now() < Number(cmd.revealAt || 0)) return;

            const kingIsAwake = Boolean(currentGameData.king && awakePlayers.includes(currentGameData.king));
            const amIKing = currentGameData.king === myNickname;
            if (!amIKing && (kingIsAwake || !amIHost)) return;

            const commandIndex = Number(currentGameData.commandIndex || 1);
            const advanceKey = `${currentGameData.roundNumber}:${commandIndex}:${cmd.declaredAt}`;
            if (lastAdvanceKey === advanceKey) return;
            lastAdvanceKey = advanceKey;

            const updates = createNextKingRoundUpdates(currentGameData, awakePlayers, {
                incrementRound: true,
                avoidLastKing: true
            });

            update(kingGameRef, updates).catch((err) => {
                console.error('다음 라운드 시작 실패:', err);
                lastAdvanceKey = '';
            });
        }
    });

    function handleCommandTimeout() {
        if (!currentGameData || currentGameData.phase !== 'writing') return;
        const timedOutKing = currentGameData.king;
        if (!timedOutKing) return;

        const commandIndex = Number(currentGameData.commandIndex || 1);
        const key = `${currentGameData.roundNumber}:${commandIndex}:${timedOutKing}`;
        if (lastTimedOutKey === key) return;
        lastTimedOutKey = key;

        const { awakePlayers } = getContext();
        const remainingAwake = awakePlayers.filter(name => name !== timedOutKing);

        const updates = createNextKingRoundUpdates(currentGameData, remainingAwake, {
            incrementRound: false,
            avoidLastKing: true
        });

        update(kingGameRef, updates);
        setPlayerSleepStatus(roomCode, timedOutKing, true);
    }

    function tickTimers() {
        if (!currentGameData || !playersLoaded) return;

        if (currentGameData.phase === 'writing') {
            const diffMs = Number(currentGameData.commandEndsAt || 0) - Date.now();
            const remainSec = Math.max(0, Math.ceil(diffMs / 1000));
            ui.renderTimer(remainSec);

            const { awakePlayers, hostName } = getContext();
            if (diffMs <= -TIMEOUT_GRACE_MS && awakePlayers.length > 0) {
                if (isAuthority(awakePlayers, hostName, myNickname)) {
                    handleCommandTimeout();
                } else if (diffMs <= -(TIMEOUT_GRACE_MS + 1500) && awakePlayers[0] === myNickname) {
                    handleCommandTimeout();
                }
            }
            return;
        }

        ui.hideTimer();

        if (currentGameData.phase === 'declared' && currentGameData.command) {
            const { awakePlayers, amIHost, amISleeping } = getContext();
            ui.renderDeclaredPhase({
                gameData: currentGameData,
                currentPlayers,
                awakePlayers,
                amIHost,
                amISleeping
            });
        }
    }

    function syncView() {
        if (!currentGameData || !playersLoaded) return;

        const { awakePlayers, hostName, amIHost, amISleeping } = getContext();
        const authority = isAuthority(awakePlayers, hostName, myNickname);

        if (currentGameData.phase === 'need_players' && awakePlayers.length >= MIN_KING_PLAYERS) {
            if (authority) {
                update(kingGameRef, createNextKingRoundUpdates(currentGameData, awakePlayers, {
                    incrementRound: true,
                    avoidLastKing: true
                }));
            }
            return;
        }

        if (currentGameData.phase === 'writing') {
            const kingMissing = !currentGameData.king || !awakePlayers.includes(currentGameData.king);
            const tooFew = awakePlayers.length < MIN_KING_PLAYERS;

            if (kingMissing || tooFew) {
                if (authority) {
                    update(kingGameRef, createNextKingRoundUpdates(currentGameData, awakePlayers, {
                        incrementRound: false,
                        avoidLastKing: true
                    }));
                }
                return;
            }
        }

        ui.renderHostBar({ gameData: currentGameData, amIHost, amISleeping });
        ui.showPhase(currentGameData.phase);

        if (currentGameData.phase === 'need_players') {
            ui.renderNeedPlayersPhase(awakePlayers.length);
        } else if (currentGameData.phase === 'writing') {
            ui.renderWritingPhase({ gameData: currentGameData, amISleeping });
            tickTimers();
        } else if (currentGameData.phase === 'declared') {
            ui.renderDeclaredPhase({
                gameData: currentGameData,
                currentPlayers,
                awakePlayers,
                amIHost,
                amISleeping
            });
        }
    }

    const timerInterval = setInterval(tickTimers, 250);

    const unsubPlayers = onValue(playersRef, (snapshot) => {
        currentPlayers = snapshot.exists() ? snapshot.val() : {};
        playersLoaded = true;
        syncView();
    });

    const unsubGame = onValue(kingGameRef, (snapshot) => {
        if (!snapshot.exists()) return;
        currentGameData = snapshot.val();
        syncView();
    });

    return () => {
        clearInterval(timerInterval);
        unsubPlayers();
        unsubGame();
        ui.destroy();
    };
}