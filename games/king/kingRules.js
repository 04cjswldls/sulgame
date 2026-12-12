// games/king/kingRules.js: 왕 게임 역할 추첨, 라운드당 1~3회 명령, 부분 공개, 번호 재셔플 로직
import { getAllCommands } from './kingCommands.js';

export const MIN_KING_PLAYERS = 3;
export const COMMAND_LIMIT_MS = 5 * 60 * 1000; // 5분 고정
export const REVEAL_DELAY_MS = 2000;           // 명령 선포 후 2초 뒤 자동 정체 공개
export const TIMEOUT_GRACE_MS = 1000;

export const DEFAULT_KING_SETTINGS = {
    anonymousKing: false,
    commandsPerRound: 1
};

export function sanitizeCommandsPerRound(val) {
    const num = Math.floor(Number(val));
    if (num >= 1 && num <= 3) return num;
    return 1;
}

export function getAwakePlayers(players) {
    return Object.keys(players || {})
        .filter(name => players[name]?.isSleeping !== true)
        .sort();
}

export function getHostName(players) {
    return Object.keys(players || {})
        .sort()
        .find(name => players[name]?.isHost === true) || null;
}

export function isAuthority(awakePlayers, hostName, myNickname) {
    if (hostName && awakePlayers.includes(hostName)) {
        return hostName === myNickname;
    }
    return awakePlayers[0] === myNickname;
}

export function shuffleArray(list) {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

export function normalizeArray(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.filter(v => v !== null && v !== undefined);
    return Object.keys(raw)
        .sort((a, b) => Number(a) - Number(b))
        .map(k => raw[k])
        .filter(v => v !== null && v !== undefined);
}

export function mergeRevealedNumbers(prevRevealed, newlyTargeted) {
    const set = new Set([
        ...normalizeArray(prevRevealed).map(Number),
        ...normalizeArray(newlyTargeted).map(Number)
    ].filter(Number.isFinite));
    return Array.from(set).sort((a, b) => a - b);
}

// 왕은 고정하고 나머지 참가자들만 1~N번 새로 섞기
export function assignCitizenNumbers(awakePlayers, king) {
    const citizens = shuffleArray(awakePlayers.filter(name => name !== king));
    const numberToPlayer = {};
    const playerToNumber = {};

    citizens.forEach((name, idx) => {
        const num = idx + 1;
        numberToPlayer[num] = name;
        playerToNumber[name] = num;
    });

    return {
        king,
        participants: [...awakePlayers],
        maxNumber: citizens.length,
        numberToPlayer,
        playerToNumber
    };
}

// 3명 이상일 때 왕 1명(직전 왕 제외) + 나머지 1~(N-1)번 랜덤 배정
export function assignKingRoundRoles(awakePlayers, lastKing = null) {
    const eligibleKings = (lastKing && awakePlayers.length > 1)
        ? awakePlayers.filter(name => name !== lastKing)
        : awakePlayers;

    const king = eligibleKings[Math.floor(Math.random() * eligibleKings.length)];
    return assignCitizenNumbers(awakePlayers, king);
}

export function createInitialKingState(players) {
    const awakePlayers = getAwakePlayers(players);
    const settings = { ...DEFAULT_KING_SETTINGS };

    if (awakePlayers.length < MIN_KING_PLAYERS) {
        return {
            roundNumber: 0,
            commandIndex: 1,
            phase: 'need_players',
            settings,
            activeSettings: { ...settings },
            lastKing: null,
            king: null,
            participants: [],
            maxNumber: 0,
            numberToPlayer: {},
            playerToNumber: {},
            revealedNumbers: [],
            wasReshuffled: false,
            commandEndsAt: 0,
            command: null
        };
    }

    const assigned = assignKingRoundRoles(awakePlayers, null);
    return {
        roundNumber: 1,
        commandIndex: 1,
        phase: 'writing',
        settings,
        activeSettings: { ...settings },
        lastKing: null,
        ...assigned,
        revealedNumbers: [],
        wasReshuffled: false,
        commandEndsAt: Date.now() + COMMAND_LIMIT_MS,
        command: null
    };
}

export function createNextKingRoundUpdates(gameData, awakePlayers, { incrementRound = true, avoidLastKing = true } = {}) {
    const rawSettings = gameData.settings || DEFAULT_KING_SETTINGS;
    const nextSettings = {
        anonymousKing: Boolean(rawSettings.anonymousKing),
        commandsPerRound: sanitizeCommandsPerRound(rawSettings.commandsPerRound)
    };

    if (awakePlayers.length < MIN_KING_PLAYERS) {
        return {
            phase: 'need_players',
            commandIndex: 1,
            activeSettings: { ...nextSettings },
            king: null,
            participants: [],
            maxNumber: 0,
            numberToPlayer: {},
            playerToNumber: {},
            revealedNumbers: [],
            wasReshuffled: false,
            commandEndsAt: 0,
            command: null
        };
    }

    const prevKing = avoidLastKing ? (gameData.king || gameData.lastKing || null) : null;
    const assigned = assignKingRoundRoles(awakePlayers, prevKing);
    const nextRoundNum = incrementRound
        ? (Number(gameData.roundNumber || 0) + 1)
        : Math.max(1, Number(gameData.roundNumber || 1));

    return {
        roundNumber: nextRoundNum,
        commandIndex: 1,
        phase: 'writing',
        activeSettings: { ...nextSettings },
        lastKing: prevKing,
        ...assigned,
        revealedNumbers: [],
        wasReshuffled: false,
        commandEndsAt: Date.now() + COMMAND_LIMIT_MS,
        command: null
    };
}

// 같은 라운드 안에서 다음 명령(2/3, 3/3)으로 전환 (기본: 번호 유지 / 선택: 나머지 번호 재셔플)
export function createNextCommandUpdates(gameData, awakePlayers, { reshuffle = false } = {}) {
    const king = gameData.king;

    if (!king || !awakePlayers.includes(king) || awakePlayers.length < MIN_KING_PLAYERS) {
        return createNextKingRoundUpdates(gameData, awakePlayers, {
            incrementRound: true,
            avoidLastKing: true
        });
    }

    const nextCommandIndex = Number(gameData.commandIndex || 1) + 1;

    if (reshuffle) {
        const reassigned = assignCitizenNumbers(awakePlayers, king);
        return {
            phase: 'writing',
            commandIndex: nextCommandIndex,
            ...reassigned,
            revealedNumbers: [],
            wasReshuffled: true,
            commandEndsAt: Date.now() + COMMAND_LIMIT_MS,
            command: null
        };
    }

    const updatedRevealed = mergeRevealedNumbers(
        gameData.revealedNumbers,
        gameData.command?.targetNumbers
    );

    return {
        phase: 'writing',
        commandIndex: nextCommandIndex,
        revealedNumbers: updatedRevealed,
        wasReshuffled: false,
        commandEndsAt: Date.now() + COMMAND_LIMIT_MS,
        command: null
    };
}

export function applyCommandTemplate(command, currentSelection, maxNumber) {
    const allNums = Array.from({ length: maxNumber }, (_, i) => i + 1);
    let selectAll = Boolean(currentSelection.selectAll);
    let selectedNumbers = [...(currentSelection.numbers || [])]
        .filter(n => n >= 1 && n <= maxNumber)
        .sort((a, b) => a - b);

    if (command.targets === 'all') {
        selectAll = true;
        selectedNumbers = [];
    } else if (command.targets === 2) {
        selectAll = false;
        if (selectedNumbers.length < 2) {
            const remaining = shuffleArray(allNums.filter(n => !selectedNumbers.includes(n)));
            while (selectedNumbers.length < 2 && remaining.length > 0) {
                selectedNumbers.push(remaining.shift());
            }
            selectedNumbers.sort((a, b) => a - b);
        }
    } else {
        if (!selectAll && selectedNumbers.length === 0 && allNums.length > 0) {
            selectedNumbers = [allNums[Math.floor(Math.random() * allNums.length)]];
        }
    }

    const targetLabel = selectAll
        ? '전원'
        : selectedNumbers.map(n => `${n}번`).join(', ');
    const labelA = selectedNumbers[0] ? `${selectedNumbers[0]}번` : '전원';
    const labelB = selectedNumbers[1] ? `${selectedNumbers[1]}번` : labelA;

    const filledText = command.text
        .replaceAll('{TARGET}', targetLabel)
        .replaceAll('{A}', labelA)
        .replaceAll('{B}', labelB);

    return {
        selectAll,
        numbers: selectedNumbers,
        text: filledText
    };
}

export function pickRandomCommand(currentSelection, maxNumber, lastCommandTitle = '') {
    const all = getAllCommands();
    let pool = all;

    if (currentSelection.selectAll) {
        const allOnly = all.filter(c => c.targets === 'all' || c.targets === 1);
        if (allOnly.length > 0) pool = allOnly;
    } else if ((currentSelection.numbers || []).length >= 2) {
        const duoPool = all.filter(c => c.targets === 2 || c.targets === 1);
        if (duoPool.length > 0) pool = duoPool;
    } else if ((currentSelection.numbers || []).length === 1) {
        const singlePool = all.filter(c => c.targets === 1);
        if (singlePool.length > 0) pool = singlePool;
    }

    if (maxNumber < 2) {
        pool = pool.filter(c => c.targets !== 2);
    }

    const filtered = pool.length > 1
        ? pool.filter(c => c.title !== lastCommandTitle)
        : pool;

    return filtered[Math.floor(Math.random() * filtered.length)] || all[0];
}

export function formatTimerMMSS(totalSec) {
    const clamped = Math.max(0, Math.floor(totalSec));
    const min = Math.floor(clamped / 60);
    const sec = clamped % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}