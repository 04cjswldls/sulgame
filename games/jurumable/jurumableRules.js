// games/jurumable/jurumableRules.js: 주루마블 턴·인원 동기화·음주 팝업·지목·순위 계산 순수 로직
import {
    BOARD_COLS,
    BOARD_ROWS,
    DEFAULT_PRESET_ID,
    getTotalTiles,
    shuffleArray,
    buildBoardFromDeck,
    getNextUnusedColorIndex
} from './jurumableBoard.js';

export const ROLL_TURN_MS = 20 * 1000;
export const TIMEOUT_GRACE_MS = 1000;
export const OVERLAY_TOTAL_MS = 1050;
export const STEP_INTERVAL_MS = 175;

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

export function normalizeArray(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.filter(Boolean);
    return Object.keys(raw)
        .sort((a, b) => Number(a) - Number(b))
        .map(k => raw[k])
        .filter(Boolean);
}

export function normalizeNumberArray(raw) {
    if (!raw) return [];
    const list = Array.isArray(raw)
        ? raw
        : Object.keys(raw).sort((a, b) => Number(a) - Number(b)).map(k => raw[k]);
    return list
        .filter(v => v !== null && v !== undefined)
        .map(v => Number(v))
        .filter(Number.isFinite);
}

export function clonePlayerStates(rawStates) {
    const out = {};
    Object.keys(rawStates || {}).forEach(name => {
        out[name] = { ...(rawStates[name] || {}) };
    });
    return out;
}

export function findNextAvailablePlayer(oldOrder, newOrder, departedPlayer) {
    if (newOrder.length === 0) return null;
    const oldIdx = oldOrder.indexOf(departedPlayer);
    if (oldIdx === -1) return newOrder[0];

    const len = oldOrder.length;
    for (let step = 1; step <= len; step++) {
        const candidate = oldOrder[(oldIdx + step) % len];
        if (newOrder.includes(candidate)) return candidate;
    }
    return newOrder[0];
}

export function resolveNextTurnPlayer(turnOrder, playerStates, startCandidate) {
    if (turnOrder.length === 0) {
        return { nextPlayer: null, skippedPlayers: [] };
    }

    let idx = turnOrder.indexOf(startCandidate);
    if (idx === -1) idx = 0;

    const skippedPlayers = [];
    const maxChecks = turnOrder.length;

    for (let step = 0; step < maxChecks; step++) {
        const candidate = turnOrder[(idx + step) % turnOrder.length];
        const st = playerStates[candidate];
        if (st && Number(st.skipTurns || 0) > 0) {
            st.skipTurns = Math.max(0, Number(st.skipTurns) - 1);
            skippedPlayers.push(candidate);
            continue;
        }
        return { nextPlayer: candidate, skippedPlayers };
    }

    return { nextPlayer: turnOrder[idx], skippedPlayers };
}

export function createInitialJurumableState() {
    return {
        phase: 'setup',
        gameId: Date.now(),
        presetId: DEFAULT_PRESET_ID,
        cols: BOARD_COLS,
        rows: BOARD_ROWS,
        targetLaps: 2,
        tiles: [],
        turnOrder: [],
        playerStates: {},
        potShots: 0,
        currentPlayer: null,
        turnStage: 'roll',
        turnNumber: 0,
        turnEndsAt: 0,
        lastRoll: null,
        activeMission: null,
        skipNotice: '',
        winner: null
    };
}

export function createPlayingJurumableState({ draftDeck, draftLaps, cols, rows, presetId }, awakePlayers, currentPlayers = {}) {
    const boardCols = Number(cols || BOARD_COLS);
    const boardRows = Number(rows || BOARD_ROWS);
    const tiles = buildBoardFromDeck(draftDeck, boardCols, boardRows);
    const turnOrder = shuffleArray(awakePlayers);
    const playerStates = {};
    const usedColors = new Set();

    turnOrder.forEach((name) => {
        const roomColor = currentPlayers?.[name]?.colorIndex;
        let colorIndex = (Number.isInteger(roomColor) && !usedColors.has(roomColor)) ? roomColor : 0;
        while (usedColors.has(colorIndex)) colorIndex++;
        usedColors.add(colorIndex);

        playerStates[name] = {
            pos: 0,
            lap: 0,
            colorIndex,
            skipTurns: 0
        };
    });

    return {
        phase: 'playing',
        gameId: Date.now(),
        presetId: presetId || DEFAULT_PRESET_ID,
        cols: boardCols,
        rows: boardRows,
        targetLaps: draftLaps,
        tiles,
        turnOrder,
        playerStates,
        potShots: 0,
        currentPlayer: turnOrder[0],
        turnStage: 'roll',
        turnNumber: 1,
        turnEndsAt: Date.now() + ROLL_TURN_MS,
        lastRoll: null,
        activeMission: null,
        skipNotice: '',
        winner: null
    };
}

// 인원 변동 처리: 차례 본인 또는 지목된 확인 담당자(turnFinisher)가 제외되면 자동 다음 턴 진행
export function computePlayerSyncUpdates(gameData, awakePlayers, currentPlayers = {}) {
    const oldOrder = normalizeArray(gameData.turnOrder);
    const awakeSet = new Set(awakePlayers);
    const playerStates = clonePlayerStates(gameData.playerStates);
    const cols = Number(gameData.cols || BOARD_COLS);
    const rows = Number(gameData.rows || BOARD_ROWS);
    const totalTiles = getTotalTiles(cols, rows);
    const targetLaps = Number(gameData.targetLaps || 0);

    const newOrder = oldOrder.filter(name => awakeSet.has(name));
    const newcomers = shuffleArray(awakePlayers.filter(name => !oldOrder.includes(name)));
    let statesChanged = false;

    newcomers.forEach(name => {
        if (!playerStates[name]) {
            let startPos = 0;
            let startLap = 0;

            if (targetLaps > 0 && newOrder.length > 0) {
                let minScore = Infinity;
                newOrder.forEach(existingName => {
                    const st = playerStates[existingName];
                    if (!st) return;
                    const score = (Number(st.lap || 0) * totalTiles) + Number(st.pos || 0);
                    if (score < minScore) {
                        minScore = score;
                        startLap = Number(st.lap || 0);
                        startPos = Number(st.pos || 0);
                    }
                });
            }

            const roomColor = currentPlayers?.[name]?.colorIndex;
            const colorIndex = Number.isInteger(roomColor)
                ? roomColor
                : getNextUnusedColorIndex(playerStates);

            playerStates[name] = {
                pos: startPos,
                lap: startLap,
                colorIndex,
                skipTurns: 0
            };
            statesChanged = true;
        }

        const insertIdx = Math.floor(Math.random() * (newOrder.length + 1));
        newOrder.splice(insertIdx, 0, name);
    });

    const orderChanged =
        newOrder.length !== oldOrder.length ||
        newOrder.some((name, idx) => name !== oldOrder[idx]);

    const currentPlayer = gameData.currentPlayer || null;
    const currentStillAwake = currentPlayer !== null && newOrder.includes(currentPlayer);

    const activeMission = gameData.turnStage === 'mission' ? gameData.activeMission : null;
    const missionFinisher = activeMission ? (activeMission.turnFinisher || currentPlayer) : null;
    const finisherGone = Boolean(missionFinisher && !newOrder.includes(missionFinisher));

    const turnNeedsFix =
        (newOrder.length > 0 && (!currentStillAwake || finisherGone)) ||
        (newOrder.length === 0 && currentPlayer !== null);

    if (!orderChanged && !statesChanged && !turnNeedsFix) return null;

    const updates = {
        turnOrder: newOrder,
        playerStates
    };

    if (turnNeedsFix) {
        if (newOrder.length === 0) {
            updates.currentPlayer = null;
            updates.turnStage = 'roll';
            updates.turnEndsAt = 0;
            updates.activeMission = null;
            updates.skipNotice = '';
        } else {
            const candidate = currentPlayer
                ? findNextAvailablePlayer(oldOrder, newOrder, currentPlayer)
                : newOrder[0];
            const { nextPlayer, skippedPlayers } = resolveNextTurnPlayer(newOrder, playerStates, candidate);

            updates.playerStates = playerStates;
            updates.currentPlayer = nextPlayer;
            updates.turnStage = 'roll';
            updates.turnNumber = (gameData.turnNumber || 0) + 1;
            updates.turnEndsAt = Date.now() + ROLL_TURN_MS;
            updates.activeMission = null;
            updates.skipNotice = skippedPlayers.length > 0
                ? `🏝️ ${skippedPlayers.join(', ')}님은 무인도에서 1턴 휴식!`
                : '';
        }
    }

    return updates;
}

// 주사위 굴림 결과 및 음주 팝업 메타데이터 계산
export function computeRollActionUpdates(gameData, myNickname, rolled) {
    const cols = Number(gameData.cols || BOARD_COLS);
    const rows = Number(gameData.rows || BOARD_ROWS);
    const tiles = normalizeArray(gameData.tiles);
    const turnOrder = normalizeArray(gameData.turnOrder);
    const totalTiles = tiles.length || getTotalTiles(cols, rows);
    const targetLaps = Number(gameData.targetLaps || 0);
    const playerStates = clonePlayerStates(gameData.playerStates);
    const myState = playerStates[myNickname];
    if (!myState) return null;

    const startPos = Number(myState.pos || 0);
    let lap = Number(myState.lap || 0);

    const steps = [];
    for (let s = 1; s <= rolled; s++) {
        steps.push((startPos + s) % totalTiles);
    }

    let pos = startPos + rolled;
    if (pos >= totalTiles) {
        lap += 1;
        pos = pos % totalTiles;
    }

    const trailParts = [`🎲 ${rolled}칸 이동 → ${pos}번(${tiles[pos].title})`];
    const finished = targetLaps > 0 && lap >= targetLaps;
    let warpTo = null;

    if (!finished && tiles[pos]?.type === 'warp') {
        const nonWarpCandidates = [];
        const fallbackCandidates = [];
        for (let i = 0; i < totalTiles; i++) {
            if (i === pos) continue;
            fallbackCandidates.push(i);
            if (tiles[i]?.type !== 'warp') nonWarpCandidates.push(i);
        }
        const pool = nonWarpCandidates.length > 0 ? nonWarpCandidates : fallbackCandidates;
        pos = pool[Math.floor(Math.random() * pool.length)];
        warpTo = pos;
        trailParts.push(`🌀 워프 ➜ ${pos}번(${tiles[pos].title})`);
    }

    myState.pos = pos;
    myState.lap = lap;

    const nextTurnNumber = (gameData.turnNumber || 0) + 1;

    if (finished) {
        return {
            phase: 'finished',
            winner: myNickname,
            playerStates,
            currentPlayer: null,
            turnStage: 'roll',
            turnNumber: nextTurnNumber,
            turnEndsAt: 0,
            activeMission: null,
            skipNotice: '',
            lastRoll: {
                id: Date.now(),
                player: myNickname,
                value: rolled,
                startPos,
                steps,
                warpTo: null
            }
        };
    }

    const finalTile = tiles[pos];
    let potShots = Number(gameData.potShots || 0);
    let drankPot = 0;
    let missionDesc = finalTile.desc || finalTile.title;
    let grantExtraTurn = false;

    let missionStage = 'ready';
    let drinkers = [];
    let shots = 0;
    let turnFinisher = myNickname;

    if (finalTile.type === 'pot_add') {
        const addAmount = Number(finalTile.amount || 1);
        potShots += addAmount;
        missionDesc = `${finalTile.desc} (현재 누적 적립: ${potShots}잔)`;
    } else if (finalTile.type === 'pot_drink') {
        drankPot = potShots;
        potShots = 0;
        drinkers = [myNickname];
        shots = drankPot;
        turnFinisher = myNickname;
        missionDesc = drankPot > 0
            ? `지금까지 쌓인 적립 술 총 ${drankPot}잔 원샷!`
            : '아직 적립된 술이 0잔입니다! 행운의 면제!';
    } else if (finalTile.type === 'island') {
        myState.skipTurns = 1;
    } else if (finalTile.type === 'extra_turn') {
        grantExtraTurn = true;
        drinkers = [myNickname];
        shots = 1;
        turnFinisher = myNickname;
    } else if (finalTile.type === 'start' || finalTile.type === 'drink_one') {
        drinkers = [myNickname];
        shots = 1;
        turnFinisher = myNickname;
    } else if (finalTile.type === 'all_drink') {
        drinkers = [...turnOrder];
        shots = 1;
        turnFinisher = myNickname;
    } else if (finalTile.type === 'front_back') {
        const myIdx = turnOrder.indexOf(myNickname);
        const neighbors = [];

        if (myIdx !== -1 && turnOrder.length === 2) {
            const other = turnOrder[(myIdx + 1) % 2];
            if (other && other !== myNickname) neighbors.push(other);
        } else if (myIdx !== -1 && turnOrder.length >= 3) {
            const prev = turnOrder[(myIdx - 1 + turnOrder.length) % turnOrder.length];
            const next = turnOrder[(myIdx + 1) % turnOrder.length];
            if (prev) neighbors.push(prev);
            if (next && next !== prev) neighbors.push(next);
        }

        drinkers = neighbors;
        shots = neighbors.length > 0 ? 1 : 0;

        if (neighbors.length === 1) {
            // 2명 플레이: 중복 제거 1명만 마시므로 그 사람이 확인 후 다음 턴 진행
            turnFinisher = neighbors[0];
            missionDesc = `${neighbors[0]}님 1잔 원샷!`;
        } else if (neighbors.length >= 2) {
            // 3명 이상: 2명이 마시므로 칸에 걸린 본인이 다음 턴 버튼으로 일괄 종료
            turnFinisher = myNickname;
            missionDesc = `앞사람(${neighbors[0]}) · 뒷사람(${neighbors[1]}) 1잔 원샷!`;
        } else {
            turnFinisher = myNickname;
            missionDesc = '함께 마실 앞/뒤 참가자가 없습니다.';
        }
    } else if (finalTile.type === 'pick_one') {
        missionStage = 'picking';
        drinkers = [];
        shots = 1;
        turnFinisher = myNickname;
        missionDesc = `${myNickname}님이 마실 사람을 고르고 있습니다...`;
    }

    return {
        playerStates,
        potShots,
        turnStage: 'mission',
        turnNumber: nextTurnNumber,
        turnEndsAt: 0,
        skipNotice: '',
        activeMission: {
            player: myNickname,
            rolled,
            landedIndex: pos,
            title: finalTile.title,
            desc: missionDesc,
            type: finalTile.type,
            trailText: trailParts.join(' '),
            drankPot,
            grantExtraTurn,
            stage: missionStage,
            drinkers,
            shots,
            pickedTarget: null,
            turnFinisher
        },
        lastRoll: {
            id: Date.now(),
            player: myNickname,
            value: rolled,
            startPos,
            steps,
            warpTo
        }
    };
}

// 지목 한 잔: 프로필 클릭 시 즉시 확정 (지목된 사람에게 음주 팝업 + 다음 턴 권한 부여)
export function computePickTargetUpdates(gameData, pickerNickname, targetNickname) {
    const mission = gameData.activeMission;
    if (!mission || mission.type !== 'pick_one' || mission.stage !== 'picking') return null;

    const turnOrder = normalizeArray(gameData.turnOrder);
    if (!turnOrder.includes(targetNickname)) return null;

    const isSelf = targetNickname === pickerNickname;
    return {
        activeMission: {
            ...mission,
            stage: 'ready',
            pickedTarget: targetNickname,
            drinkers: [targetNickname],
            shots: 1,
            turnFinisher: targetNickname,
            desc: isSelf
                ? `${pickerNickname}님이 본인을 지목! 1잔 원샷!`
                : `${pickerNickname}님이 ${targetNickname}님을 지목! 1잔 원샷!`
        }
    };
}

// 미션 완료 또는 한 번 더 굴리기 (누가 눌렀든 원래 주사위를 굴린 currentPlayer 기준으로 다음 순번 계산)
export function computeMissionCompleteUpdates(gameData) {
    const activeMission = gameData.activeMission || {};
    const nextTurnNumber = (gameData.turnNumber || 0) + 1;

    if (activeMission.grantExtraTurn) {
        return {
            turnStage: 'roll',
            turnNumber: nextTurnNumber,
            turnEndsAt: Date.now() + ROLL_TURN_MS,
            activeMission: null,
            skipNotice: ''
        };
    }

    const turnOrder = normalizeArray(gameData.turnOrder);
    const playerStates = clonePlayerStates(gameData.playerStates);
    const turnPlayer = gameData.currentPlayer || activeMission.player;
    const curIdx = turnOrder.indexOf(turnPlayer);
    const candidate = turnOrder.length > 0
        ? turnOrder[(curIdx + 1 + turnOrder.length) % turnOrder.length]
        : null;
    const { nextPlayer, skippedPlayers } = resolveNextTurnPlayer(turnOrder, playerStates, candidate);

    return {
        playerStates,
        currentPlayer: nextPlayer,
        turnStage: 'roll',
        turnNumber: nextTurnNumber,
        turnEndsAt: nextPlayer ? Date.now() + ROLL_TURN_MS : 0,
        activeMission: null,
        skipNotice: skippedPlayers.length > 0
            ? `🏝️ ${skippedPlayers.join(', ')}님은 무인도에서 1턴 휴식!`
            : ''
    };
}

export function computeTimeoutUpdates(gameData, timedOutPlayer) {
    const oldOrder = normalizeArray(gameData.turnOrder);
    const newOrder = oldOrder.filter(name => name !== timedOutPlayer);
    const playerStates = clonePlayerStates(gameData.playerStates);
    const candidate = findNextAvailablePlayer(oldOrder, newOrder, timedOutPlayer);
    const { nextPlayer, skippedPlayers } = resolveNextTurnPlayer(newOrder, playerStates, candidate);

    return {
        turnOrder: newOrder,
        playerStates,
        currentPlayer: nextPlayer,
        turnStage: 'roll',
        turnNumber: (gameData.turnNumber || 0) + 1,
        turnEndsAt: nextPlayer ? Date.now() + ROLL_TURN_MS : 0,
        activeMission: null,
        skipNotice: skippedPlayers.length > 0
            ? `🏝️ ${skippedPlayers.join(', ')}님은 무인도에서 1턴 휴식!`
            : ''
    };
}

export function computeJurumableRanking(gameData, currentPlayers) {
    const cols = Number(gameData.cols || BOARD_COLS);
    const rows = Number(gameData.rows || BOARD_ROWS);
    const totalTiles = getTotalTiles(cols, rows);
    const states = gameData.playerStates || {};

    const allNames = new Set([
        ...Object.keys(states),
        ...Object.keys(currentPlayers || {})
    ]);

    const sorted = Array.from(allNames)
        .map(name => {
            const st = states[name] || { lap: 0, pos: 0, colorIndex: 0 };
            const lap = Number(st.lap || 0);
            const pos = Number(st.pos || 0);
            return {
                name,
                lap,
                pos,
                colorIndex: st.colorIndex ?? 0,
                score: lap * totalTiles + pos
            };
        })
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

    const maxScore = sorted.length > 0 ? sorted[0].score : 0;
    let currentRank = 1;

    return sorted.map((entry, idx) => {
        if (idx > 0 && entry.score < sorted[idx - 1].score) {
            currentRank = idx + 1;
        }
        return {
            ...entry,
            rank: currentRank,
            isTop: entry.score === maxScore
        };
    });
}