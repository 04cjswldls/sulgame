// js/room/playerSync.js: 참가자 DB 실시간 동기화, 수면 상태 변경, 뱃지 관리, 좀비 방 폭파 전담
import { db } from '../core/firebase.js';
import { ref, onValue, update, onDisconnect } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { initHostControl, handleHostState } from './hostControl.js';
import { renderLobbyPlayerList, renderGamePlayerLists } from './playerListUI.js';
import { syncChatPlayers, sendSystemMessage } from './chatSync.js';

let currentBadges = {};
let rerenderLists = null;
let unsubscribePlayers = null;

// 특정 참가자를 수면방으로 보내거나(true) 깨우기(false)
export function setPlayerSleepStatus(roomCode, targetNickname, isSleeping) {
    return update(ref(db, `rooms/${roomCode}/players/${targetNickname}`), {
        isSleeping
    });
}

// 게임방 명단 오른쪽 끝 뱃지(예: "2회") 표시
export function setPlayerBadges(badges) {
    currentBadges = badges || {};
    if (rerenderLists) {
        rerenderLists();
    }
}

export function startPlayerSync(roomCode, myNickname, { onHostChange } = {}) {
    if (unsubscribePlayers) {
        unsubscribePlayers();
        unsubscribePlayers = null;
    }

    const userList = document.getElementById('user-list');
    const wakeUpBtn = document.getElementById('wake-up-btn');

    const roomRef = ref(db, `rooms/${roomCode}`);
    const playersRef = ref(db, `rooms/${roomCode}/players`);
    const myPlayerRef = ref(db, `rooms/${roomCode}/players/${myNickname}`);

    let isLastPlayer = false;
    let prevPlayerNames = null;
    let lastRenderArgs = null;

    if (wakeUpBtn) {
        wakeUpBtn.onclick = () => {
            setPlayerSleepStatus(roomCode, myNickname, false);
        };
    }

    rerenderLists = () => {
        if (!lastRenderArgs) return;
        const { players, playerNames, amIHost, amISleeping } = lastRenderArgs;

        renderLobbyPlayerList({
            roomCode,
            players,
            playerNames,
            myNickname,
            amIHost
        });

        renderGamePlayerLists({
            roomCode,
            players,
            playerNames,
            myNickname,
            amIHost,
            amISleeping,
            badges: currentBadges,
            onSleepPlayer: (target) => setPlayerSleepStatus(roomCode, target, true)
        });
    };

    initHostControl(roomCode, myNickname, rerenderLists);

    unsubscribePlayers = onValue(playersRef, (snapshot) => {
        if (!snapshot.exists()) {
            if (userList) userList.innerHTML = '<li>참가자가 없습니다.</li>';
            return;
        }

        const players = snapshot.val();
        const playerNames = Object.keys(players).sort();

        const { amIHost, isTransitioning } = handleHostState(roomCode, myNickname, players);
        if (isTransitioning) return;

        syncChatPlayers(players);

        if (prevPlayerNames !== null && amIHost) {
            const leftPlayers = prevPlayerNames.filter(name => !playerNames.includes(name));
            leftPlayers.forEach(leftName => {
                sendSystemMessage(roomCode, `${leftName}님이 퇴장했습니다.`);
            });
        }
        prevPlayerNames = playerNames;

        const amISleeping = players[myNickname]?.isSleeping === true;
        lastRenderArgs = { players, playerNames, amIHost, amISleeping };

        rerenderLists();
        if (onHostChange) onHostChange(amIHost);

        // 마지막 남은 1인일 때 브라우저 종료 시 방 전체 삭제(좀비 방 방지)
        const amIAlone = playerNames.length === 1 && playerNames[0] === myNickname;
        if (amIAlone && !isLastPlayer) {
            isLastPlayer = true;
            onDisconnect(myPlayerRef).cancel();
            onDisconnect(roomRef).remove();
        } else if (!amIAlone && isLastPlayer) {
            isLastPlayer = false;
            onDisconnect(roomRef).cancel();
            onDisconnect(myPlayerRef).remove();
        }
    });
}