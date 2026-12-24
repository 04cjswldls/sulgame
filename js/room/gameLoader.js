// js/room/gameLoader.js: 방 상태(waiting/playing) 감시 및 개별 게임 로드·정리 전담
import { db } from '../core/firebase.js';
import { ref, onValue, set, get, remove } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { getGameConfig, getAllGameDbKeys } from '../core/gameRegistry.js';
import { initRulesModal, openGameRules, closeGameRules } from '../ui/rulesModal.js';
import { attachChatTo, sendSystemMessage } from './chatSync.js';

let unsubRoomState = null;
let cleanupCurrentGame = null;
let currentPlayingGame = null;
let loadToken = 0;

export function isGamePlaying() {
    return Boolean(currentPlayingGame);
}

export function updateGameLoaderHostUI(isHost) {
    const backToWaitingBtn = document.getElementById('back-to-waiting-btn');
    if (backToWaitingBtn) {
        backToWaitingBtn.style.display = isHost ? 'inline-block' : 'none';
    }
}

export function setupGameLoader(roomCode, myNickname) {
    const waitingRoomScreen = document.getElementById('WaitingRoom-screen');
    const gameScreen = document.getElementById('game-screen');
    const currentGameTitle = document.getElementById('current-game-title');
    const gameRulesBtn = document.getElementById('game-rules-btn');
    const backToWaitingBtn = document.getElementById('back-to-waiting-btn');
    const gameContainer = document.getElementById('game-container');
    
    const gameRoomCode = document.getElementById('game-room-code');
    if (gameRoomCode) {
        gameRoomCode.textContent = `방 번호: ${roomCode}`;
    }

    const stateRef = ref(db, `rooms/${roomCode}/state`);
    const selectedGameRef = ref(db, `rooms/${roomCode}/selectedGame`);

    initRulesModal();

    if (gameRulesBtn) {
        gameRulesBtn.onclick = () => {
            openGameRules(currentPlayingGame || currentGameTitle?.textContent);
        };
    }

    if (backToWaitingBtn) {
        backToWaitingBtn.onclick = async () => {
            if (backToWaitingBtn.disabled) return;
            backToWaitingBtn.disabled = true;

            try {
                const dbKeys = getAllGameDbKeys();
                await Promise.all(
                    dbKeys.map(key => remove(ref(db, `rooms/${roomCode}/${key}`)))
                );
                await set(stateRef, "waiting");
                await sendSystemMessage(roomCode, '대기방으로 이동했습니다.');
            } finally {
                backToWaitingBtn.disabled = false;
            }
        };
    }

    if (unsubRoomState) {
        unsubRoomState();
        unsubRoomState = null;
    }

    unsubRoomState = onValue(stateRef, async (snapshot) => {
        const state = snapshot.val();
        const currentToken = ++loadToken;

        closeGameRules();

        if (cleanupCurrentGame) {
            cleanupCurrentGame();
            cleanupCurrentGame = null;
        }

        if (state === "playing") {
            attachChatTo('game');
            const gameSnapshot = await get(selectedGameRef);
            if (currentToken !== loadToken) return;

            const rawGameName = gameSnapshot.val();
            const gameConfig = getGameConfig(rawGameName);
            currentPlayingGame = gameConfig ? gameConfig.name : rawGameName;

            waitingRoomScreen.style.display = 'none';
            gameScreen.style.display = 'flex';
            currentGameTitle.textContent = currentPlayingGame || "게임 진행 중";

            if (gameConfig?.htmlPath) {
                try {
                    const response = await fetch(gameConfig.htmlPath, { cache: 'no-store' });
                    if (!response.ok) throw new Error(`${gameConfig.htmlPath} 불러오기 실패`);

                    const html = await response.text();
                    if (currentToken !== loadToken) return;

                    gameContainer.innerHTML = html;

                    if (gameConfig.start) {
                        cleanupCurrentGame = await gameConfig.start(roomCode, myNickname);
                    }
                } catch (error) {
                    console.error("게임 화면 로드 오류:", error);
                    gameContainer.innerHTML = "<p>게임 화면을 불러오지 못했습니다.</p>";
                }
            }
        } else if (state === "waiting") {
            attachChatTo('waiting');
            currentPlayingGame = null;
            gameScreen.style.display = 'none';
            gameContainer.innerHTML = '';
            waitingRoomScreen.style.display = 'flex';
        }
    });
}