// js/room/playerListUI.js: 대기방 및 게임방 참가자 명단·수면 배너 UI 렌더링 전담
import { transferHost, getHostSleepVoteInfo, toggleHostSleepVote } from './hostControl.js';

function createDelegateButton(roomCode, myNickname, targetNickname) {
    const btn = document.createElement('button');
    btn.className = 'btn-player-action btn-delegate-host';
    btn.textContent = '👑';
    btn.title = `${targetNickname}님에게 방장 위임`;

    btn.addEventListener('click', () => {
        if (confirm(`${targetNickname}님에게 방장을 위임하시겠습니까?`)) {
            transferHost(roomCode, myNickname, targetNickname);
        }
    });

    return btn;
}

function createSleepButton(targetNickname, onSleepPlayer) {
    const btn = document.createElement('button');
    btn.className = 'btn-player-action btn-sleep-player';
    btn.textContent = '💤';
    btn.title = `${targetNickname}님을 수면방으로 보내기`;

    btn.addEventListener('click', () => onSleepPlayer(targetNickname));

    return btn;
}

function createSleepVoteButton(roomCode, myNickname, targetNickname) {
    const voteInfo = getHostSleepVoteInfo(myNickname, targetNickname);
    if (!voteInfo) return null;

    const btn = document.createElement('button');
    const countText = `${voteInfo.currentVotes}/${voteInfo.requiredVotes}`;
    btn.className = `btn-player-action btn-sleep-vote${voteInfo.hasMyVote ? ' is-voted' : ''}`;
    btn.textContent = voteInfo.hasMyVote ? `💤 ${countText} ✓` : `💤 ${countText}`;
    btn.title = voteInfo.hasMyVote
        ? '방장 재우기 투표 취소하기'
        : '방장이 1분 30초 이상 무응답입니다. 과반수 동의 시 수면방으로 보냅니다.';

    btn.addEventListener('click', () => {
        toggleHostSleepVote(roomCode, myNickname, voteInfo.hasMyVote);
    });

    return btn;
}

function createBasePlayerItem(nickname, { isHost, isMe, isSleeping = false }) {
    const li = document.createElement('li');
    li.className = 'player-item';
    if (isMe) li.classList.add('is-me');
    if (isSleeping) li.classList.add('is-sleeping');

    let displayName = nickname;
    if (isHost) displayName += ' 👑';
    if (isMe) displayName += ' (나)';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'player-name';
    if (isHost || isMe) nameSpan.classList.add('is-bold');
    nameSpan.textContent = displayName;

    li.appendChild(nameSpan);
    return li;
}

export function renderLobbyPlayerList({ roomCode, players, playerNames, myNickname, amIHost }) {
    const userList = document.getElementById('user-list');
    if (!userList) return;

    userList.innerHTML = '';

    for (const nickname of playerNames) {
        const isHost = players[nickname]?.isHost === true;
        const isMe = nickname === myNickname;
        const li = createBasePlayerItem(nickname, { isHost, isMe });

        if (amIHost && !isMe) {
            li.appendChild(createDelegateButton(roomCode, myNickname, nickname));
        } else {
            const voteBtn = createSleepVoteButton(roomCode, myNickname, nickname);
            if (voteBtn) li.appendChild(voteBtn);
        }

        userList.appendChild(li);
    }
}

export function renderGamePlayerLists({
    roomCode,
    players,
    playerNames,
    myNickname,
    amIHost,
    amISleeping,
    badges,
    onSleepPlayer
}) {
    const activePlayerList = document.getElementById('active-player-list');
    const sleepPlayerList = document.getElementById('sleep-player-list');
    const sleepNoticeBanner = document.getElementById('sleep-notice-banner');
    const gameContainer = document.getElementById('game-container');

    if (!activePlayerList || !sleepPlayerList) return;

    activePlayerList.innerHTML = '';
    sleepPlayerList.innerHTML = '';

    let sleepCount = 0;

    for (const nickname of playerNames) {
        const isHost = players[nickname]?.isHost === true;
        const isSleeping = players[nickname]?.isSleeping === true;
        const isMe = nickname === myNickname;

        const li = createBasePlayerItem(nickname, { isHost, isMe, isSleeping });
        const rightGroup = document.createElement('div');
        rightGroup.className = 'player-controls';

        if (!isSleeping) {
            if (amIHost) {
                if (!isMe) {
                    rightGroup.appendChild(createDelegateButton(roomCode, myNickname, nickname));
                }
                rightGroup.appendChild(createSleepButton(nickname, onSleepPlayer));
            } else {
                const voteBtn = createSleepVoteButton(roomCode, myNickname, nickname);
                if (voteBtn) rightGroup.appendChild(voteBtn);
            }
        }

        if (badges[nickname] !== undefined) {
            const badgeSpan = document.createElement('span');
            badgeSpan.className = 'player-badge';
            badgeSpan.textContent = badges[nickname];
            rightGroup.appendChild(badgeSpan);
        }

        if (rightGroup.childNodes.length > 0) {
            li.appendChild(rightGroup);
        }

        if (isSleeping) {
            sleepCount++;
            sleepPlayerList.appendChild(li);
        } else {
            activePlayerList.appendChild(li);
        }
    }

    if (sleepCount === 0) {
        const emptyLi = document.createElement('li');
        emptyLi.className = 'player-empty';
        emptyLi.textContent = '수면 중인 인원이 없습니다.';
        sleepPlayerList.appendChild(emptyLi);
    }

    if (sleepNoticeBanner && gameContainer) {
        sleepNoticeBanner.style.display = amISleeping ? 'flex' : 'none';
        gameContainer.classList.toggle('is-sleeping', amISleeping);
    }
}