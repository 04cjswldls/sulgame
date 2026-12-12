// games/random/randomEngine.js: 랜덤 뽑기 Firebase 실시간 동기화, 탭 복귀 보정, 이벤트 제어
import { db } from '../../js/core/firebase.js';
import { ref, onValue, update } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { setPlayerBadges } from '../../js/room/playerSync.js';
import {
    shuffleArray,
    getPlayerContext,
    getCandidates,
    getEffectivePicker,
    canUserShuffle,
    computePickUpdates
} from './randomRules.js';
import { createRandomUI } from './randomUI.js';

export function runRandomGameEngine(roomCode, myNickname, { isPrankMode }) {
    const playersRef = ref(db, `rooms/${roomCode}/players`);
    const randomGameRef = ref(db, `rooms/${roomCode}/randomGame`);

    let currentPlayers = {};
    let currentGameData = null;
    let lastAnimatedRoundId = 0;
    let lastRevealedRoundId = 0;
    let pickedRoundId = 0;
    let hasRenderedDeck = false;

    const ui = createRandomUI({
        myNickname,
        isPrankMode,
        onCardClick: handleCardClick
    });
    const { excludeCheckbox, shuffleBtn } = ui.elements;

    function refreshControls() {
        if (!currentGameData) return;
        const { hostName, amIHost, amISleeping } = getPlayerContext(currentPlayers, myNickname);
        const effectivePicker = getEffectivePicker(currentPlayers, currentGameData.lastWinner);

        ui.updateControlsAndOverlay({
            gameData: currentGameData,
            hostName,
            amIHost,
            amISleeping,
            effectivePicker
        });
    }

    function updateSidebarStats() {
        const winCounts = currentGameData?.winCounts || {};
        const badges = {};
        for (const name of Object.keys(currentPlayers)) {
            badges[name] = `${winCounts[name] || 0}회`;
        }
        setPlayerBadges(badges);
        ui.renderHistoryList(currentGameData?.history || []);
    }

    function cleanupDepartedWinCounts() {
        const { amIHost } = getPlayerContext(currentPlayers, myNickname);
        if (!amIHost || !currentGameData?.winCounts) return;

        const cleanupUpdates = {};
        for (const name of Object.keys(currentGameData.winCounts)) {
            if (!currentPlayers[name]) {
                cleanupUpdates[`winCounts/${name}`] = null;
            }
        }
        if (Object.keys(cleanupUpdates).length > 0) {
            update(randomGameRef, cleanupUpdates);
        }
    }

    // 백그라운드 탭 복귀 시 멈춰 있던 연출을 즉시 정리하고 최종 상태로 재정렬
    function snapToCurrentState() {
        if (!currentGameData || Object.keys(currentPlayers).length === 0) return;

        ui.cancelAnimations();
        const { phase, roundId, deck = [], pickedIndex, lastWinner, excludeLastWinner } = currentGameData;

        if (phase === 'idle') {
            const candidates = getCandidates(currentPlayers, lastWinner, excludeLastWinner);
            ui.renderStaticDeck(candidates, { faceDown: false });
        } else if (phase === 'picking') {
            ui.renderStaticDeck(deck, { faceDown: true });
            lastAnimatedRoundId = roundId || 0;
        } else if (phase === 'revealed') {
            ui.renderStaticDeck(deck, { faceDown: false, winnerIndex: pickedIndex });
            lastAnimatedRoundId = roundId || 0;
            lastRevealedRoundId = roundId || 0;
        }

        hasRenderedDeck = true;
        refreshControls();
    }

    function handleCardClick(index) {
        if (ui.isAnimating()) return;
        if (!currentGameData || currentGameData.phase !== 'picking') return;
        if (pickedRoundId === currentGameData.roundId) return;

        const { amISleeping } = getPlayerContext(currentPlayers, myNickname);
        if (amISleeping) return;

        const picker = getEffectivePicker(currentPlayers, currentGameData.lastWinner);
        if (picker !== myNickname) return;

        const updates = computePickUpdates(currentGameData, index);
        if (!updates) return;

        pickedRoundId = currentGameData.roundId;
        update(randomGameRef, updates).catch((err) => {
            console.error('카드 선택 실패:', err);
            pickedRoundId = 0;
        });
    }

    function syncView() {
        if (!currentGameData || Object.keys(currentPlayers).length === 0) return;

        cleanupDepartedWinCounts();
        updateSidebarStats();

        const { phase, roundId, deck = [], pickedIndex, lastWinner, excludeLastWinner } = currentGameData;

        if (phase === 'idle') {
            ui.cancelAnimations();
            const candidates = getCandidates(currentPlayers, lastWinner, excludeLastWinner);
            ui.renderStaticDeck(candidates, { faceDown: false });
            hasRenderedDeck = true;
            refreshControls();
        } else if (phase === 'picking') {
            if (roundId && roundId !== lastAnimatedRoundId) {
                lastAnimatedRoundId = roundId;
                if (hasRenderedDeck && !document.hidden) {
                    ui.playShuffleAnimation(deck, refreshControls);
                } else {
                    ui.cancelAnimations();
                    ui.renderStaticDeck(deck, { faceDown: true });
                    hasRenderedDeck = true;
                    refreshControls();
                }
            } else {
                refreshControls();
            }
        } else if (phase === 'revealed') {
            if (!hasRenderedDeck || document.hidden || roundId !== lastAnimatedRoundId) {
                // 중간 입장, 백그라운드 탭, 또는 섞기 단계를 놓친 경우 즉시 깔끔하게 결과 공개
                ui.cancelAnimations();
                ui.renderStaticDeck(deck, { faceDown: false, winnerIndex: pickedIndex });
                hasRenderedDeck = true;
                lastAnimatedRoundId = roundId || 0;
                lastRevealedRoundId = roundId || 0;
                refreshControls();
            } else if (roundId && roundId !== lastRevealedRoundId) {
                lastRevealedRoundId = roundId;
                ui.playRevealAnimation(deck, pickedIndex, refreshControls);
            } else {
                refreshControls();
            }
        }
    }

    // === 이벤트 연결 ===
    excludeCheckbox.addEventListener('change', () => {
        const { amIHost } = getPlayerContext(currentPlayers, myNickname);
        if (!amIHost) return;
        update(randomGameRef, { excludeLastWinner: excludeCheckbox.checked });
    });

    shuffleBtn.addEventListener('click', () => {
        if (!currentGameData) return;
        const { amIHost, amISleeping } = getPlayerContext(currentPlayers, myNickname);
        const effectivePicker = getEffectivePicker(currentPlayers, currentGameData.lastWinner);

        const allowed = canUserShuffle({
            phase: currentGameData.phase,
            amIHost,
            amISleeping,
            effectivePicker,
            myNickname,
            isAnimating: ui.isAnimating()
        });
        if (!allowed) return;

        const candidates = getCandidates(
            currentPlayers,
            currentGameData.lastWinner,
            currentGameData.excludeLastWinner
        );

        if (candidates.length === 0) {
            alert('참여 중인 인원이 없습니다!');
            return;
        }

        const shuffledDeck = shuffleArray(candidates);
        update(randomGameRef, {
            phase: 'picking',
            roundId: Date.now(),
            deck: shuffledDeck,
            pickedIndex: null,
            winner: null
        });
    });

    const handleVisibilityChange = () => {
        if (!document.hidden) {
            snapToCurrentState();
        }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const unsubPlayers = onValue(playersRef, (snapshot) => {
        currentPlayers = snapshot.exists() ? snapshot.val() : {};
        syncView();
    });

    const unsubGame = onValue(randomGameRef, (snapshot) => {
        if (!snapshot.exists()) return;
        currentGameData = snapshot.val();
        syncView();
    });

    return () => {
        ui.cancelAnimations();
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        unsubPlayers();
        unsubGame();
        setPlayerBadges({});
        ui.hideHistoryBox();
    };
}