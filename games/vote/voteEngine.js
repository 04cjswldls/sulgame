// games/vote/voteEngine.js: 투표 게임 Firebase 실시간 동기화, 타임아웃, 이벤트 제어
import { db } from '../../js/core/firebase.js';
import { ref, set, get, update, onValue } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { setPlayerSleepStatus } from '../../js/room/playerSync.js';
import {
    DEFAULT_VOTE_SETTINGS,
    getAwakePlayers,
    getHostName,
    isRoundAuthority,
    createInitialVoteState,
    pickReplacementQuestioner,
    computeVotingResult,
    resolveNextRoundQuestioner
} from './voteRules.js';
import { createVoteUI } from './voteUI.js';

export async function prepareVoteGame(roomCode) {
    const playersSnap = await get(ref(db, `rooms/${roomCode}/players`));
    const players = playersSnap.exists() ? playersSnap.val() : {};
    return set(ref(db, `rooms/${roomCode}/voteGame`), createInitialVoteState(players));
}

export function startVoteGame(roomCode, myNickname) {
    const ui = createVoteUI(myNickname);
    const {
        timeLimitSelect,
        selectorRuleSelect,
        tabBalanceBtn,
        tabTargetBtn,
        randomQuestionBtn,
        passQuestionerBtn,
        startVotingBtn,
        nextRoundBtn
    } = ui.elements;

    const playersRef = ref(db, `rooms/${roomCode}/players`);
    const voteGameRef = ref(db, `rooms/${roomCode}/voteGame`);

    let currentPlayers = {};
    let currentGameData = null;
    let finalizedRoundNumber = 0;
    let votedRoundNumber = 0;

    function getContext() {
        const awakePlayers = getAwakePlayers(currentPlayers);
        const hostName = getHostName(currentPlayers);
        const amIHost = hostName === myNickname;
        const amISleeping = currentPlayers[myNickname]?.isSleeping === true;
        return { awakePlayers, hostName, amIHost, amISleeping };
    }

    function finalizeVoting(isTimeout) {
        if (!currentGameData || currentGameData.phase !== 'voting') return;
        if (finalizedRoundNumber === currentGameData.roundNumber) return;
        finalizedRoundNumber = currentGameData.roundNumber;

        const { awakePlayers } = getContext();
        const { resultPayload, autoSleptPlayers } = computeVotingResult(
            currentGameData,
            awakePlayers,
            isTimeout
        );

        update(voteGameRef, {
            phase: 'result',
            result: resultPayload
        });

        autoSleptPlayers.forEach(name => {
            setPlayerSleepStatus(roomCode, name, true);
        });
    }

    function castVote(choiceValue) {
        const { amISleeping } = getContext();
        if (amISleeping || !currentGameData || currentGameData.phase !== 'voting') return;
        if (currentGameData.votes?.[myNickname] !== undefined) return;
        if (votedRoundNumber === currentGameData.roundNumber) return;

        votedRoundNumber = currentGameData.roundNumber;
        update(ref(db, `rooms/${roomCode}/voteGame/votes`), {
            [myNickname]: choiceValue
        }).catch((err) => {
            console.error('투표 저장 실패:', err);
            votedRoundNumber = 0;
        });
    }

    function updateTimerDisplay() {
        if (!currentGameData || currentGameData.phase !== 'voting') {
            ui.hideTimer();
            return;
        }

        const timeLimit = Number(currentGameData.activeSettings?.timeLimit || DEFAULT_VOTE_SETTINGS.timeLimit);
        const diffMs = (currentGameData.votingEndsAt || 0) - Date.now();
        const remainSec = Math.min(timeLimit, Math.max(0, Math.ceil(diffMs / 1000)));

        ui.renderTimer(remainSec);

        const { awakePlayers, hostName } = getContext();
        if (diffMs <= 0 && awakePlayers.length > 0) {
            if (isRoundAuthority(awakePlayers, hostName, myNickname)) {
                finalizeVoting(true);
            } else if (diffMs <= -1500 && awakePlayers[0] === myNickname) {
                finalizeVoting(true);
            }
        }
    }

    function syncView() {
        if (!currentGameData || Object.keys(currentPlayers).length === 0) return;

        const { awakePlayers, hostName, amIHost, amISleeping } = getContext();

        // 출제자가 수면방 이동·퇴장했을 때 자동 승계
        if (
            currentGameData.phase === 'writing' &&
            awakePlayers.length > 0 &&
            (!currentGameData.questioner || !awakePlayers.includes(currentGameData.questioner))
        ) {
            if (isRoundAuthority(awakePlayers, hostName, myNickname)) {
                const rule = currentGameData.activeSettings?.selectorRule || 'winner';
                const replacement = pickReplacementQuestioner(
                    awakePlayers,
                    currentGameData.questioner,
                    rule,
                    false
                );
                update(voteGameRef, { questioner: replacement });
            }
            return;
        }

        ui.renderHostBar({ gameData: currentGameData, amIHost, amISleeping });

        const phase = currentGameData.phase;
        ui.showPhase(phase);

        if (phase === 'writing') {
            ui.renderWritingPhase({ gameData: currentGameData, awakePlayers, amISleeping });
        } else if (phase === 'voting') {
            const votes = currentGameData.votes || {};
            const votedAwakeCount = awakePlayers.filter(name => votes[name] !== undefined).length;

            if (awakePlayers.length > 0 && votedAwakeCount >= awakePlayers.length) {
                if (isRoundAuthority(awakePlayers, hostName, myNickname)) {
                    finalizeVoting(false);
                    return;
                }
            }

            updateTimerDisplay();
            ui.renderVotingPhase({
                gameData: currentGameData,
                currentPlayers,
                awakePlayers,
                votedAwakeCount,
                amISleeping,
                onCastVote: castVote
            });
        } else if (phase === 'result') {
            ui.renderResultPhase({
                gameData: currentGameData,
                awakePlayers,
                amIHost,
                amISleeping
            });
        }
    }

    // === 이벤트 연결 ===
    function handleHostSettingChange() {
        const { amIHost, amISleeping } = getContext();
        if (!amIHost || amISleeping || !currentGameData) return;

        const newSettings = {
            timeLimit: Number(timeLimitSelect.value),
            selectorRule: selectorRuleSelect.value
        };

        const updates = { settings: newSettings };
        if (currentGameData.phase === 'writing' && currentGameData.roundNumber === 1) {
            updates.activeSettings = newSettings;
        }
        update(voteGameRef, updates);
    }

    timeLimitSelect.addEventListener('change', handleHostSettingChange);
    selectorRuleSelect.addEventListener('change', handleHostSettingChange);

    tabBalanceBtn.addEventListener('click', () => ui.applyModeTab('balance'));
    tabTargetBtn.addEventListener('click', () => ui.applyModeTab('target'));
    randomQuestionBtn.addEventListener('click', () => ui.fillRandomQuestion());

    passQuestionerBtn.addEventListener('click', () => {
        const { awakePlayers, amISleeping } = getContext();
        if (amISleeping || !currentGameData || currentGameData.phase !== 'writing') return;
        if (currentGameData.questioner !== myNickname || awakePlayers.length <= 1) return;

        const rule = currentGameData.activeSettings?.selectorRule || 'winner';
        const nextPerson = pickReplacementQuestioner(awakePlayers, myNickname, rule, true);

        if (nextPerson) {
            update(voteGameRef, { questioner: nextPerson });
        }
    });

    startVotingBtn.addEventListener('click', () => {
        const { awakePlayers, amISleeping } = getContext();
        if (amISleeping || !currentGameData || currentGameData.phase !== 'writing') return;
        if (currentGameData.questioner !== myNickname) return;

        const payload = ui.readQuestionPayload();
        if (!payload) return;

        const activeSettings = currentGameData.activeSettings || currentGameData.settings || DEFAULT_VOTE_SETTINGS;
        const durationSec = Number(activeSettings.timeLimit || DEFAULT_VOTE_SETTINGS.timeLimit);

        update(voteGameRef, {
            phase: 'voting',
            mode: payload.mode,
            question: payload.question,
            candidates: awakePlayers,
            activeSettings,
            votingEndsAt: Date.now() + durationSec * 1000,
            votes: {},
            result: null
        });
    });

    nextRoundBtn.addEventListener('click', () => {
        const { awakePlayers, amIHost, amISleeping } = getContext();
        if (!amIHost || amISleeping || !currentGameData || currentGameData.phase !== 'result') return;
        if (awakePlayers.length === 0) return;

        const nextQuestioner = resolveNextRoundQuestioner(
            currentGameData,
            awakePlayers,
            ui.getSelectedNextQuestioner()
        );
        const nextSettings = currentGameData.settings || DEFAULT_VOTE_SETTINGS;

        update(voteGameRef, {
            roundNumber: (currentGameData.roundNumber || 1) + 1,
            phase: 'writing',
            questioner: nextQuestioner,
            activeSettings: nextSettings,
            question: null,
            candidates: [],
            votingEndsAt: 0,
            votes: {},
            result: null
        });
    });

    const timerInterval = setInterval(updateTimerDisplay, 250);

    const unsubPlayers = onValue(playersRef, (snapshot) => {
        currentPlayers = snapshot.exists() ? snapshot.val() : {};
        syncView();
    });

    const unsubGame = onValue(voteGameRef, (snapshot) => {
        if (!snapshot.exists()) return;
        currentGameData = snapshot.val();
        syncView();
    });

    return () => {
        clearInterval(timerInterval);
        unsubPlayers();
        unsubGame();
    };
}