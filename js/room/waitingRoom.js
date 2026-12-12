// js/room/waitingRoom.js: 대기방 게임 카드 렌더링, 선택 동기화, 시작 버튼 제어
import { db } from '../core/firebase.js';
import { ref, onValue, set, get } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { GAMES, DEFAULT_GAME_NAME, normalizeGameName, getGameConfig } from '../core/gameRegistry.js';
import { initRulesModal, openGameRules, notifySelectedGameChanged } from '../ui/rulesModal.js';
import { isGamePlaying } from './gameLoader.js';
import { sendSystemMessage } from './chatSync.js';

let unsubSelectedGame = null;
let isCurrentHost = false;
let currentSelectedGame = DEFAULT_GAME_NAME;

function renderGameCards(onSelectGame) {
    const selectionContainer = document.getElementById('game-selection');
    if (!selectionContainer) return;

    selectionContainer.innerHTML = '';

    for (const game of GAMES) {
        const card = document.createElement('div');
        card.className = `game-card${game.implemented ? '' : ' is-unimplemented'}`;
        card.dataset.gameName = game.name;

        const titleEl = document.createElement('strong');
        titleEl.textContent = game.displayName || game.name;

        const descEl = document.createElement('span');
        descEl.className = 'game-card-desc';
        descEl.textContent = game.description;

        card.appendChild(titleEl);
        card.appendChild(document.createElement('br'));
        card.appendChild(descEl);

        card.addEventListener('click', () => {
            if (!isCurrentHost) return;
            onSelectGame(game.name);
        });

        selectionContainer.appendChild(card);
    }
}

function updateSelectedCardHighlight(selectedGameName) {
    const cleanSelected = normalizeGameName(selectedGameName);
    const gameCards = document.querySelectorAll('.game-card');

    gameCards.forEach(card => {
        card.classList.toggle('is-selected', card.dataset.gameName === cleanSelected);
    });
}

export function updateWaitingRoomHostUI(isHost) {
    isCurrentHost = isHost;

    const startGameBtn = document.getElementById('start-game-btn');
    const gameCards = document.querySelectorAll('.game-card');

    if (startGameBtn) {
        startGameBtn.style.display = isHost ? 'inline-block' : 'none';
    }

    gameCards.forEach(card => {
        card.classList.toggle('is-clickable', isHost);
    });
}

export function setupWaitingRoom(roomCode) {
    const lobbyRulesBtn = document.getElementById('lobby-rules-btn');
    const startGameBtn = document.getElementById('start-game-btn');

    const selectedGameRef = ref(db, `rooms/${roomCode}/selectedGame`);
    const stateRef = ref(db, `rooms/${roomCode}/state`);

    initRulesModal();

    renderGameCards((gameName) => {
        set(selectedGameRef, gameName);
    });
    updateWaitingRoomHostUI(isCurrentHost);

    if (lobbyRulesBtn) {
        lobbyRulesBtn.onclick = () => openGameRules(currentSelectedGame);
    }

    if (unsubSelectedGame) {
        unsubSelectedGame();
        unsubSelectedGame = null;
    }

    unsubSelectedGame = onValue(selectedGameRef, (snapshot) => {
        const selectedGame = normalizeGameName(snapshot.val()) || DEFAULT_GAME_NAME;
        currentSelectedGame = selectedGame;

        if (!isGamePlaying()) {
            notifySelectedGameChanged(selectedGame);
        }

        updateSelectedCardHighlight(selectedGame);
    });

    if (startGameBtn) {
        startGameBtn.onclick = async () => {
            if (startGameBtn.disabled) return;
            startGameBtn.disabled = true;

            try {
                const gameSnapshot = await get(selectedGameRef);
                const gameConfig = getGameConfig(gameSnapshot.val());

                if (!gameConfig || !gameConfig.implemented) {
                    alert("아직 구현 중인 게임입니다! 다른 게임을 선택해주세요.");
                    return;
                }

                if (gameConfig.prepare) {
                    await gameConfig.prepare(roomCode);
                }

                await set(stateRef, "playing");
                await sendSystemMessage(roomCode, `[${gameConfig.name}]에 입장했습니다.`);
            } catch (error) {
                console.error("게임 시작 실패: ", error);
                alert("게임을 시작하지 못했습니다.");
            } finally {
                startGameBtn.disabled = false;
            }
        };
    }
}