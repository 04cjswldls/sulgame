// js/lobby/lobbyHelper.js: 로비 공통 입력 검증, 버튼 잠금, 방 입장 처리
import { db } from '../core/firebase.js';
import { ref, onDisconnect } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { startPlayerSync } from '../room/playerSync.js';
import { setupWaitingRoom, updateWaitingRoomHostUI } from '../room/waitingRoom.js';
import { setupGameLoader, updateGameLoaderHostUI } from '../room/gameLoader.js';
import { startChatSync, attachChatTo, sendSystemMessage } from '../room/chatSync.js';

const FORBIDDEN_NICKNAME_REGEX = /[.#$\[\]\/]/;

export function validateNickname(nicknameInput) {
    const nickname = nicknameInput.value.trim();

    if (!nickname) {
        alert("닉네임을 먼저 입력해주세요!");
        nicknameInput.focus();
        return null;
    }

    if (FORBIDDEN_NICKNAME_REGEX.test(nickname)) {
        alert("닉네임에는 ., #, $, [, ], / 기호를 사용할 수 없습니다!");
        nicknameInput.focus();
        return null;
    }

    return nickname;
}

export function setLobbyButtonsLocked(isLocked) {
    const createRoomBtn = document.getElementById('create-room-btn');
    const joinRoomBtn = document.getElementById('join-room-btn');

    if (createRoomBtn) createRoomBtn.disabled = isLocked;
    if (joinRoomBtn) joinRoomBtn.disabled = isLocked;
}

function renderRoomInfo(hostName, roomCode) {
    const roomInfo = document.getElementById('room-info');
    if (!roomInfo) return;

    roomInfo.innerHTML = '';

    const titleDiv = document.createElement('div');
    titleDiv.className = 'room-info-title';
    titleDiv.textContent = `${hostName}님의 방`;

    const codeDiv = document.createElement('div');
    codeDiv.className = 'room-info-code';
    codeDiv.textContent = `방 번호: ${roomCode}`;

    roomInfo.appendChild(titleDiv);
    roomInfo.appendChild(codeDiv);
}

export function enterRoom({ roomCode, myNickname, hostName, initialState = 'waiting' }) {
    const lobbyScreen = document.getElementById('lobby-screen');
    const waitingRoomScreen = document.getElementById('WaitingRoom-screen');

    const myPlayerRef = ref(db, `rooms/${roomCode}/players/${myNickname}`);
    onDisconnect(myPlayerRef).remove();

    lobbyScreen.style.display = 'none';

    // 이미 게임 진행 중인 방에 입장했다면 대기방 깜빡임 없이 gameLoader가 게임 화면을 띄움
    if (initialState === 'waiting') {
        waitingRoomScreen.style.display = 'flex';
    }

    renderRoomInfo(hostName, roomCode);

    startPlayerSync(roomCode, myNickname, {
        onHostChange: (isHost) => {
            updateWaitingRoomHostUI(isHost);
            updateGameLoaderHostUI(isHost);
        }
    });
    setupWaitingRoom(roomCode);
    setupGameLoader(roomCode, myNickname);

    startChatSync(roomCode, myNickname);
    attachChatTo(initialState === 'playing' ? 'game' : 'waiting');
    sendSystemMessage(roomCode, `${myNickname}님이 입장했습니다.`);
}