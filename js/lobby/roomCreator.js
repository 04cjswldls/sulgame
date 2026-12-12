// js/lobby/roomCreator.js: 새로운 방 생성 전담
import { db } from '../core/firebase.js';
import { DEFAULT_GAME_NAME } from '../core/gameRegistry.js';
import { validateNickname, setLobbyButtonsLocked, enterRoom } from './lobbyHelper.js';
import { ref, get, set } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";

async function generateUniqueRoomCode(maxAttempts = 5) {
    for (let i = 0; i < maxAttempts; i++) {
        const candidate = Math.floor(1000 + Math.random() * 9000).toString();
        const snapshot = await get(ref(db, `rooms/${candidate}`));
        if (!snapshot.exists()) return candidate;
    }
    throw new Error("사용 가능한 방 번호를 찾지 못했습니다.");
}

export function setupCreateRoom() {
    const nicknameInput = document.getElementById('nickname-input');
    const createRoomBtn = document.getElementById('create-room-btn');

    createRoomBtn.addEventListener('click', async () => {
        if (createRoomBtn.disabled) return;

        const nickname = validateNickname(nicknameInput);
        if (!nickname) return;

        setLobbyButtonsLocked(true);

        try {
            const roomCode = await generateUniqueRoomCode();

            await set(ref(db, `rooms/${roomCode}`), {
                host: nickname,
                state: "waiting",
                selectedGame: DEFAULT_GAME_NAME,
                players: {
                    [nickname]: { isHost: true, isSleeping: false, colorIndex: 0 }
                }
            });

            enterRoom({
                roomCode,
                myNickname: nickname,
                hostName: nickname,
                initialState: "waiting"
            });
        } catch (error) {
            console.error("방 생성 실패: ", error);
            alert("방 생성에 실패했습니다. DB 설정을 확인해주세요.");
            setLobbyButtonsLocked(false);
        }
    });
}