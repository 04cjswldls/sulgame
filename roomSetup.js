// roomSetup.js: 대기방에서의 방장 권한 부여 및 UI 조작 기능
import { db } from './firebase.js';
import { initRulesModal, openGameRules, closeGameRules, notifySelectedGameChanged } from './gameRules.js';
import { ref, onValue, set, get, remove } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { prepareRandomGame, startRandomGame } from './games/random/randomController.js';
import { prepareJurumableGame, startJurumableGame } from './games/jurumable/jurumableEngine.js';
import { prepareVoteGame, startVoteGame } from './games/vote/voteEngine.js';
import { prepareDiceGame, startDiceGame } from './games/dice/diceEngine.js';

// 게임 이름과 분리된 HTML 파일 경로 매핑
const GAME_FILE_MAP = {
    "랜덤 뽑기": "./games/random/random.html",
    "주루마블": "./games/jurumable/jurumable.html",
    "투표 게임": "./games/vote/vote.html",
    "왕 게임": "./games/king/king.html",
    "주사위 게임": "./games/dice/dice.html"
};

let unsubSelectedGame = null;
let unsubRoomState = null;
let cleanupCurrentGame = null;
let isCurrentHost = false;
let currentSelectedGame = "랜덤 뽑기";
let currentPlayingGame = null;

export function updateLobbyHostUI(isHost) {
    isCurrentHost = isHost;

    const startGameBtn = document.getElementById('start-game-btn');
    const backToWaitingBtn = document.getElementById('back-to-waiting-btn');
    const gameCards = document.querySelectorAll('.game-card');

    if (isHost) {
        startGameBtn.style.display = 'inline-block';
        if (backToWaitingBtn) backToWaitingBtn.style.display = 'inline-block';
    } else {
        startGameBtn.style.display = 'none';
        if (backToWaitingBtn) backToWaitingBtn.style.display = 'none';
    }

    // 스크롤 영역(#game-selection)은 열어두고, 방장에게만 클릭 가능한 손가락 커서 표시
    gameCards.forEach(card => {
        card.style.cursor = isHost ? 'pointer' : 'default';
    });
}

export function setupGameSelection(roomCode) {
    const gameCards = document.querySelectorAll('.game-card');
    const lobbyRulesBtn = document.getElementById('lobby-rules-btn');
    const selectedGameRef = ref(db, `rooms/${roomCode}/selectedGame`);

    initRulesModal();

    if (lobbyRulesBtn) {
        lobbyRulesBtn.onclick = () => {
            openGameRules(currentSelectedGame);
        };
    }

    if (unsubSelectedGame) {
        unsubSelectedGame();
        unsubSelectedGame = null;
    }

    gameCards.forEach(card => {
        card.onclick = () => {
            if (!isCurrentHost) return; // 방장이 아닌 경우 클릭 무시
            const gameName = card.querySelector('strong').innerText;
            set(selectedGameRef, gameName);
        };
    });

    unsubSelectedGame = onValue(selectedGameRef, (snapshot) => {
        const selectedGame = snapshot.val();
        if (selectedGame) {
            currentSelectedGame = selectedGame;
            if (!currentPlayingGame) {
                notifySelectedGameChanged(selectedGame);
            }
        }

        gameCards.forEach(card => {
            const gameName = card.querySelector('strong').innerText;

            if (gameName === selectedGame) {
                card.style.border = '4px solid #333';
                card.style.boxShadow = '0 4px 10px rgba(0, 0, 0, 0.3)';
                card.style.opacity = '1';
                card.style.transform = 'scale(1.02)';
            } else {
                card.style.border = 'none';
                card.style.boxShadow = 'none';
                card.style.opacity = '0.5';
                card.style.transform = 'scale(1)';
            }
        });
    });
}

export function setupStartButton(roomCode) {
    const startGameBtn = document.getElementById('start-game-btn');
    const stateRef = ref(db, `rooms/${roomCode}/state`);
    const selectedGameRef = ref(db, `rooms/${roomCode}/selectedGame`);

    startGameBtn.onclick = async () => {
        if (startGameBtn.disabled) return;
        startGameBtn.disabled = true;

        try {
            const gameSnapshot = await get(selectedGameRef);
            const selectedGame = gameSnapshot.val();

            // 미구현 게임 카드 클릭 후 시작 눌렀을 때 빈 화면 방지
            if (!GAME_FILE_MAP[selectedGame]) {
                alert("아직 구현 중인 게임입니다! 다른 게임을 선택해주세요.");
                return;
            }

            if (selectedGame === "랜덤 뽑기") {
                await prepareRandomGame(roomCode);
            } else if (selectedGame === "주루마블") {
                await prepareJurumableGame(roomCode);
            } else if (selectedGame === "투표 게임") {
                await prepareVoteGame(roomCode);
            } else if (selectedGame === "주사위 게임") {
                await prepareDiceGame(roomCode);
            }

            await set(stateRef, "playing");
        } catch (error) {
            console.error("게임 시작 실패: ", error);
            alert("게임을 시작하지 못했습니다.");
        } finally {
            startGameBtn.disabled = false;
        }
    };
}

export function setupRoomStateSync(roomCode, myNickname) {
    const waitingRoomScreen = document.getElementById('WaitingRoom-screen');
    const gameScreen = document.getElementById('game-screen');
    const currentGameTitle = document.getElementById('current-game-title');
    const gameRulesBtn = document.getElementById('game-rules-btn')
    const backToWaitingBtn = document.getElementById('back-to-waiting-btn');
    const gameContainer = document.getElementById('game-container');

    const stateRef = ref(db, `rooms/${roomCode}/state`);
    const selectedGameRef = ref(db, `rooms/${roomCode}/selectedGame`);

    initRulesModal();

    if (gameRulesBtn) {
        gameRulesBtn.onclick = () => {
            openGameRules(currentPlayingGame || currentSelectedGame);
        };
    }

    if (unsubRoomState) {
        unsubRoomState();
        unsubRoomState = null;
    }

    backToWaitingBtn.onclick = async () => {
        if (backToWaitingBtn.disabled) return;
        backToWaitingBtn.disabled = true;

        try {
            await remove(ref(db, `rooms/${roomCode}/randomGame`));
            await remove(ref(db, `rooms/${roomCode}/jurumableGame`));
            await remove(ref(db, `rooms/${roomCode}/voteGame`));
            await remove(ref(db, `rooms/${roomCode}/diceGame`));
            await set(stateRef, "waiting");
        } finally {
            backToWaitingBtn.disabled = false;
        }
    };

    unsubRoomState = onValue(stateRef, async (snapshot) => {
        const state = snapshot.val();
        closeGameRules();

        if (cleanupCurrentGame) {
            cleanupCurrentGame();
            cleanupCurrentGame = null;
        }

        if (state === "playing") {
            const gameSnapshot = await get(selectedGameRef);
            const selectedGame = gameSnapshot.val();
            currentPlayingGame = selectedGame;
            const htmlPath = GAME_FILE_MAP[selectedGame];

            waitingRoomScreen.style.display = 'none';
            gameScreen.style.display = 'flex';
            currentGameTitle.innerText = selectedGame || "게임 진행 중";

            if (htmlPath) {
                try {
                    const response = await fetch(htmlPath, { cache: 'no-store' });
                    if (!response.ok) throw new Error(`${htmlPath} 불러오기 실패`);
                    gameContainer.innerHTML = await response.text();

                    if (selectedGame === "랜덤 뽑기") {
                        cleanupCurrentGame = await startRandomGame(roomCode, myNickname);
                    } else if (selectedGame === "주루마블") {
                        cleanupCurrentGame = startJurumableGame(roomCode, myNickname);
                    } else if (selectedGame === "투표 게임") {
                        cleanupCurrentGame = startVoteGame(roomCode, myNickname);
                    } else if (selectedGame === "주사위 게임") {
                        cleanupCurrentGame = startDiceGame(roomCode, myNickname);
                    }

                } catch (error) {
                    console.error("게임 화면 로드 오류:", error);
                    gameContainer.innerHTML = "<p>게임 화면을 불러오지 못했습니다.</p>";
                }
            }
        } else if (state === "waiting") {
            currentPlayingGame = null;
            gameScreen.style.display = 'none';
            gameContainer.innerHTML = '';
            waitingRoomScreen.style.display = 'flex';
        }
    });
}