// js/room/hostControl.js: 방장 자동 승계(퇴장/수면), 직접 위임, 무응답 과반수 재우기 투표 로직 전담
import { db } from '../core/firebase.js';
import { ref, onValue, set, update } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";

const HOST_IDLE_LIMIT_MS = 90 * 1000;
const ACTIVITY_REPORT_INTERVAL_MS = 10 * 1000;

let latestPlayers = null;
let hostControlData = null;
let hostControlLoaded = false;
let lastKnownIdle = false;
let lastReportedActiveAt = 0;
let cleanupPrevHostControl = null;

function getCurrentHostName(players) {
    if (!players) return null;
    return Object.keys(players).sort().find(name => players[name]?.isHost === true) || null;
}

function resetHostControl(roomCode, hostName) {
    lastReportedActiveAt = Date.now();
    return set(ref(db, `rooms/${roomCode}/hostControl`), {
        hostName,
        lastActive: lastReportedActiveAt,
        sleepVotes: null
    });
}

function isHostCurrentlyIdle(currentHostName) {
    if (!currentHostName || !hostControlData) return false;
    if (hostControlData.hostName !== currentHostName) return false;
    if (!hostControlData.lastActive) return false;
    return (Date.now() - hostControlData.lastActive) >= HOST_IDLE_LIMIT_MS;
}

function getVoteState(players, currentHostName, myNickname) {
    const playerNames = Object.keys(players).sort();
    const otherAwake = playerNames.filter(
        name => name !== currentHostName && players[name]?.isSleeping !== true
    );
    const requiredVotes = otherAwake.length > 0 ? Math.floor(otherAwake.length / 2) + 1 : 0;

    const rawVotes = (hostControlData?.hostName === currentHostName && hostControlData?.sleepVotes)
        ? hostControlData.sleepVotes
        : {};

    const validVoters = Object.keys(rawVotes)
        .filter(voter => rawVotes[voter] === true && otherAwake.includes(voter))
        .sort();

    return {
        requiredVotes,
        validVoters,
        hasMyVote: validVoters.includes(myNickname)
    };
}

function checkMajorityAndSleep(roomCode, myNickname) {
    if (!latestPlayers) return false;
    const currentHostName = getCurrentHostName(latestPlayers);
    if (!currentHostName) return false;

    const isHostSleeping = latestPlayers[currentHostName]?.isSleeping === true;
    const isHostIdle = isHostCurrentlyIdle(currentHostName);
    const voteState = getVoteState(latestPlayers, currentHostName, myNickname);

    if (
        isHostIdle &&
        !isHostSleeping &&
        voteState.requiredVotes > 0 &&
        voteState.validVoters.length >= voteState.requiredVotes
    ) {
        if (voteState.validVoters[0] === myNickname) {
            update(ref(db, `rooms/${roomCode}/players/${currentHostName}`), {
                isSleeping: true
            });
            update(ref(db, `rooms/${roomCode}/hostControl`), {
                sleepVotes: null
            });
        }
        return true;
    }
    return false;
}

export function transferHost(roomCode, fromNickname, toNickname) {
    const playersPromise = update(ref(db, `rooms/${roomCode}/players`), {
        [`${fromNickname}/isHost`]: false,
        [`${toNickname}/isHost`]: true,
        [`${toNickname}/isSleeping`]: false
    });
    const controlPromise = resetHostControl(roomCode, toNickname);
    return Promise.all([playersPromise, controlPromise]);
}

export function toggleHostSleepVote(roomCode, myNickname, hasMyVote) {
    return update(ref(db, `rooms/${roomCode}/hostControl/sleepVotes`), {
        [myNickname]: hasMyVote ? null : true
    });
}

// 버튼 표시가 필요할 때만 투표 상태 객체 반환 (아니면 null)
export function getHostSleepVoteInfo(myNickname, targetNickname) {
    if (!latestPlayers) return null;

    const currentHostName = getCurrentHostName(latestPlayers);
    const amIHost = currentHostName === myNickname;
    const amISleeping = latestPlayers[myNickname]?.isSleeping === true;

    if (amIHost || amISleeping || targetNickname !== currentHostName) return null;
    if (!isHostCurrentlyIdle(currentHostName)) return null;

    const voteState = getVoteState(latestPlayers, currentHostName, myNickname);
    if (voteState.requiredVotes <= 0) return null;

    return {
        currentVotes: voteState.validVoters.length,
        requiredVotes: voteState.requiredVotes,
        hasMyVote: voteState.hasMyVote
    };
}

export function handleHostState(roomCode, myNickname, players) {
    latestPlayers = players;
    if (!players) {
        return { currentHostName: null, amIHost: false, isTransitioning: false };
    }

    const playerNames = Object.keys(players).sort();
    const awakePlayers = playerNames.filter(name => players[name]?.isSleeping !== true);
    const currentHostName = getCurrentHostName(players);
    const isCurrentHostSleeping = currentHostName ? players[currentHostName]?.isSleeping === true : false;

    // 방장이 퇴장해 공석인 경우 자동 승계
    if (!currentHostName && playerNames.length > 0) {
        const nextHost = awakePlayers.length > 0 ? awakePlayers[0] : playerNames[0];
        if (nextHost === myNickname) {
            update(ref(db, `rooms/${roomCode}/players/${myNickname}`), { isHost: true });
            resetHostControl(roomCode, myNickname);
            return { currentHostName, amIHost: false, isTransitioning: true };
        }
    }

    // 방장이 수면방으로 이동한 경우 깨어 있는 인원에게 승계
    if (currentHostName && isCurrentHostSleeping && awakePlayers.length > 0) {
        const nextHost = awakePlayers[0];
        if (nextHost === myNickname) {
            update(ref(db, `rooms/${roomCode}/players`), {
                [`${currentHostName}/isHost`]: false,
                [`${nextHost}/isHost`]: true
            });
            resetHostControl(roomCode, myNickname);
            return { currentHostName, amIHost: false, isTransitioning: true };
        }
    }

    const amIHost = currentHostName === myNickname;
    const amISleeping = players[myNickname]?.isSleeping === true;

    if (hostControlLoaded && amIHost && !amISleeping && hostControlData?.hostName !== myNickname) {
        resetHostControl(roomCode, myNickname);
    }

    lastKnownIdle = isHostCurrentlyIdle(currentHostName);
    if (checkMajorityAndSleep(roomCode, myNickname)) {
        return { currentHostName, amIHost, isTransitioning: true };
    }

    return { currentHostName, amIHost, isTransitioning: false };
}

export function initHostControl(roomCode, myNickname, onHostControlChange) {
    if (cleanupPrevHostControl) {
        cleanupPrevHostControl();
        cleanupPrevHostControl = null;
    }

    hostControlData = null;
    hostControlLoaded = false;
    lastKnownIdle = false;
    lastReportedActiveAt = 0;

    const hostControlRef = ref(db, `rooms/${roomCode}/hostControl`);

    const handleHostActivity = () => {
        if (!latestPlayers) return;
        const currentHostName = getCurrentHostName(latestPlayers);
        const amIHost = currentHostName === myNickname;
        const amISleeping = latestPlayers[myNickname]?.isSleeping === true;
        if (!amIHost || amISleeping) return;

        const now = Date.now();
        const isIdle = isHostCurrentlyIdle(currentHostName);
        const hasVotes = Boolean(
            hostControlData?.hostName === myNickname &&
            hostControlData?.sleepVotes &&
            Object.keys(hostControlData.sleepVotes).length > 0
        );

        if (isIdle || hasVotes || (now - lastReportedActiveAt >= ACTIVITY_REPORT_INTERVAL_MS)) {
            resetHostControl(roomCode, myNickname);
        }
    };

    document.addEventListener('pointerdown', handleHostActivity);
    document.addEventListener('keydown', handleHostActivity);

    const idleCheckInterval = setInterval(() => {
        if (!latestPlayers) return;
        const currentHostName = getCurrentHostName(latestPlayers);
        const nowIdle = isHostCurrentlyIdle(currentHostName);
        if (nowIdle !== lastKnownIdle) {
            lastKnownIdle = nowIdle;
            checkMajorityAndSleep(roomCode, myNickname);
            onHostControlChange();
        }
    }, 1000);

    const unsubHostControl = onValue(hostControlRef, (snapshot) => {
        hostControlData = snapshot.exists() ? snapshot.val() : null;
        hostControlLoaded = true;
        if (!latestPlayers) return;

        const currentHostName = getCurrentHostName(latestPlayers);
        const amIHost = currentHostName === myNickname;
        const amISleeping = latestPlayers[myNickname]?.isSleeping === true;

        if (amIHost && !amISleeping && hostControlData?.hostName !== myNickname) {
            resetHostControl(roomCode, myNickname);
        }

        lastKnownIdle = isHostCurrentlyIdle(currentHostName);
        checkMajorityAndSleep(roomCode, myNickname);
        onHostControlChange();
    });

    cleanupPrevHostControl = () => {
        document.removeEventListener('pointerdown', handleHostActivity);
        document.removeEventListener('keydown', handleHostActivity);
        clearInterval(idleCheckInterval);
        unsubHostControl();
    };
}