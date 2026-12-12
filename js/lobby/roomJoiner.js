// js/lobby/roomJoiner.js: 기존 방 참가 전담
import { db } from '../core/firebase.js';
import { validateNickname, setLobbyButtonsLocked, enterRoom } from './lobbyHelper.js';
import { ref, get, child, update, remove } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { getNextUnusedColorIndex } from '../core/playerColor.js';

export function setupJoinRoom() {
    const nicknameInput = document.getElementById('nickname-input');
    const roomCodeInput = document.getElementById('room-code-input');
    const joinRoomBtn = document.getElementById('join-room-btn');

    joinRoomBtn.addEventListener('click', async () => {
        if (joinRoomBtn.disabled) return;

        const nickname = validateNickname(nicknameInput);
        if (!nickname) return;

        const roomCode = roomCodeInput.value.trim();
        if (!roomCode || roomCode.length !== 4) {
            alert("정확한 방 번호 4자리를 입력해주세요!");
            roomCodeInput.focus();
            return;
        }

        setLobbyButtonsLocked(true);

        try {
            const snapshot = await get(child(ref(db), `rooms/${roomCode}`));

            if (!snapshot.exists()) {
                alert("존재하지 않거나 이미 종료된 방 번호입니다.");
                setLobbyButtonsLocked(false);
                return;
            }

            const roomData = snapshot.val();

            // 동시 퇴장 등으로 참가자가 0명인 좀비 방 정리
            if (!roomData.players) {
                await remove(ref(db, `rooms/${roomCode}`));
                alert("이미 종료된 방입니다.");
                setLobbyButtonsLocked(false);
                return;
            }

            // 같은 방 내 닉네임 중복 검사
            if (Object.keys(roomData.players).includes(nickname)) {
                alert("이미 이 방에 같은 닉네임이 있습니다. 다른 닉네임을 입력해주세요!");
                nicknameInput.focus();
                setLobbyButtonsLocked(false);
                return;
            }

            const colorIndex = getNextUnusedColorIndex(roomData.players);
            await update(ref(db, `rooms/${roomCode}/players`), {
                [nickname]: { isHost: false, isSleeping: false, colorIndex }
            });

            enterRoom({
                roomCode,
                myNickname: nickname,
                hostName: roomData.host,
                initialState: roomData.state || "waiting"
            });
        } catch (error) {
            console.error("방 입장 실패: ", error);
            alert("방 입장에 실패했습니다. 잠시 후 다시 시도해주세요.");
            setLobbyButtonsLocked(false);
        }
    });
}