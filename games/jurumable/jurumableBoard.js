// games/jurumable/jurumableBoard.js: 판 크기 프리셋, 보드 좌표 계산, 기본 덱, 보드 생성, 말 색상
import { getPlayerColor, getNextUnusedColorIndex } from '../../js/core/playerColor.js';
export { getPlayerColor, getNextUnusedColorIndex };

export const BOARD_PRESETS = [
    {
        id: 'small',
        label: '소형 (16칸)',
        cols: 6,
        rows: 4,
        defaultCounts: {
            pot_add: 2,
            island: 1,
            warp: 1,
            drink_one: 2,
            front_back: 1,
            pick_one: 2,
            all_drink: 1,
            extra_turn: 2,
            snack: 1,
            rest: 1
        }
    },
    {
        id: 'medium',
        label: '기본 (20칸)',
        cols: 7,
        rows: 5,
        defaultCounts: {
            pot_add: 3,
            island: 1,
            warp: 1,
            drink_one: 3,
            front_back: 2,
            pick_one: 2,
            all_drink: 2,
            extra_turn: 2,
            snack: 1,
            rest: 1
        }
    },
    {
        id: 'large',
        label: '대형 (24칸)',
        cols: 8,
        rows: 6,
        defaultCounts: {
            pot_add: 4,
            island: 1,
            warp: 1,
            drink_one: 4,
            front_back: 2,
            pick_one: 3,
            all_drink: 2,
            extra_turn: 2,
            snack: 2,
            rest: 1
        }
    }
];

export const DEFAULT_PRESET_ID = 'medium';
export const BOARD_COLS = 7;
export const BOARD_ROWS = 5;

const BASE_CARD_TEMPLATES = [
    { id: 'pot_add', title: '🍾 술 적립', desc: '적립 술통에 1잔이 추가됩니다.', type: 'pot_add', amount: 1, cornerPriority: false },
    { id: 'island', title: '🏝️ 무인도', desc: '무인도에 갇혔습니다! 다음 1턴을 쉽니다.', type: 'island', cornerPriority: true },
    { id: 'warp', title: '🌀 랜덤 워프', desc: '무작위 칸으로 이동해 그 칸의 미션을 수행합니다!', type: 'warp', cornerPriority: true },
    { id: 'drink_one', title: '🍺 한 잔', desc: '시원하게 한 잔 원샷!', type: 'drink_one', cornerPriority: false },
    { id: 'front_back', title: '↔️ 앞/뒤 사람', desc: '내 순서 바로 앞사람과 뒷사람이 함께 한 잔!', type: 'front_back', cornerPriority: false },
    { id: 'pick_one', title: '👉 지목 한 잔', desc: '원하는 사람 1명을 지목해서 한 잔!', type: 'pick_one', cornerPriority: false },
    { id: 'all_drink', title: '🍻 다같이 짠', desc: '참가자 전원 다 같이 한 잔 짠!', type: 'all_drink', cornerPriority: false },
    { id: 'extra_turn', title: '🎲 한 번 더!', desc: '한 잔 마시고 주사위를 한 번 더 굴립니다.', type: 'extra_turn', cornerPriority: false },
    { id: 'snack', title: '🍗 안주 먹기', desc: '술 대신 맛있는 안주 한 입 먹기!', type: 'normal', cornerPriority: false },
    { id: 'rest', title: '🛋️ 휴식', desc: '이번 턴은 편하게 쉬어갑니다.', type: 'normal', cornerPriority: false }
];

const START_TILE_TEMPLATE = {
    title: '🚩 출발',
    desc: '출발 지점 도착! 한 잔 마십니다.',
    type: 'start'
};

const POT_DRINK_TILE_TEMPLATE = {
    title: '💣 적립 원샷',
    desc: '지금까지 적립된 술을 모두 마십니다!',
    type: 'pot_drink'
};

const AUTO_FILL_FALLBACK_POOL = [
    { title: '🍺 한 잔', desc: '시원하게 한 잔 원샷!', type: 'drink_one' },
    { title: '↔️ 앞/뒤 사람', desc: '내 순서 바로 앞사람과 뒷사람이 함께 한 잔!', type: 'front_back' },
    { title: '👉 지목 한 잔', desc: '원하는 사람 1명을 지목해서 한 잔!', type: 'pick_one' },
    { title: '🍻 다같이 짠', desc: '참가자 전원 다 같이 한 잔 짠!', type: 'all_drink' },
    { title: '🍗 안주 먹기', desc: '술 대신 맛있는 안주 한 입 먹기!', type: 'normal' },
    { title: '🛋️ 휴식', desc: '이번 턴은 편하게 쉬어갑니다.', type: 'normal' }
];

export function getBoardPreset(presetId = DEFAULT_PRESET_ID) {
    return BOARD_PRESETS.find(p => p.id === presetId) || BOARD_PRESETS.find(p => p.id === DEFAULT_PRESET_ID);
}

export function createDefaultDeck(presetId = DEFAULT_PRESET_ID) {
    const preset = getBoardPreset(presetId);
    const counts = preset.defaultCounts;

    return BASE_CARD_TEMPLATES.map(card => {
        const defaultCount = counts[card.id] ?? 0;
        return {
            ...card,
            defaultCount,
            count: defaultCount,
            isCustom: false
        };
    });
}

export function getTotalTiles(cols, rows) {
    return (cols + rows) * 2 - 4;
}

export function getCornerIndices(cols, rows) {
    return {
        topLeft: 0,
        topRight: cols - 1,
        bottomRight: cols + rows - 2,
        bottomLeft: 2 * cols + rows - 3
    };
}

export function getTileGridPosition(index, cols, rows) {
    const c = getCornerIndices(cols, rows);
    if (index <= c.topRight) {
        return { row: 1, col: index + 1 };
    }
    if (index <= c.bottomRight) {
        return { row: (index - c.topRight) + 1, col: cols };
    }
    if (index <= c.bottomLeft) {
        return { row: rows, col: cols - (index - c.bottomRight) };
    }
    return { row: rows - (index - c.bottomLeft), col: 1 };
}

export function shuffleArray(list) {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

export function hasPotAddInDeck(deck) {
    return deck.some(card => card.type === 'pot_add' && Number(card.count || 0) > 0);
}

export function getTotalSelectedTileCount(deck) {
    let total = 1; // 0번 출발 고정 1칸
    if (hasPotAddInDeck(deck)) {
        total += 1; // 적립 원샷 자동 고정 1칸
    }
    deck.forEach(card => {
        total += Math.max(0, Number(card.count || 0));
    });
    return total;
}

export function buildBoardFromDeck(deck, cols, rows) {
    const totalTiles = getTotalTiles(cols, rows);
    const corners = getCornerIndices(cols, rows);
    const otherCornerSlots = shuffleArray([corners.topRight, corners.bottomRight, corners.bottomLeft]);
    const cornerSlotSet = new Set([corners.topLeft, ...otherCornerSlots]);

    const board = new Array(totalTiles).fill(null);
    board[corners.topLeft] = { ...START_TILE_TEMPLATE, isCorner: true };

    const cornerCandidates = [];
    const regularCandidates = [];

    if (hasPotAddInDeck(deck)) {
        cornerCandidates.push({ ...POT_DRINK_TILE_TEMPLATE });
    }

    deck.forEach(card => {
        const count = Math.max(0, Number(card.count || 0));
        for (let i = 0; i < count; i++) {
            const tileObj = {
                title: card.title,
                desc: card.desc,
                type: card.type
            };
            if (card.amount !== undefined) tileObj.amount = card.amount;

            if (card.cornerPriority) {
                cornerCandidates.push(tileObj);
            } else {
                regularCandidates.push(tileObj);
            }
        }
    });

    const shuffledCornerItems = shuffleArray(cornerCandidates);
    otherCornerSlots.forEach(slotIdx => {
        if (shuffledCornerItems.length > 0) {
            board[slotIdx] = { ...shuffledCornerItems.shift(), isCorner: true };
        }
    });
    while (shuffledCornerItems.length > 0) {
        regularCandidates.push(shuffledCornerItems.shift());
    }

    const emptySlots = [];
    for (let i = 0; i < totalTiles; i++) {
        if (!board[i]) emptySlots.push(i);
    }

    const needed = emptySlots.length - regularCandidates.length;
    if (needed > 0) {
        const activeFillPool = deck
            .filter(c => c.count > 0 && !c.cornerPriority && c.type !== 'pot_add')
            .map(c => ({ title: c.title, desc: c.desc, type: c.type }));
        const fillSource = activeFillPool.length > 0 ? activeFillPool : AUTO_FILL_FALLBACK_POOL;

        for (let k = 0; k < needed; k++) {
            const pick = fillSource[Math.floor(Math.random() * fillSource.length)];
            regularCandidates.push({ ...pick });
        }
    }

    const shuffledRegular = shuffleArray(regularCandidates);
    emptySlots.forEach((slotIdx, k) => {
        const item = shuffledRegular[k] || AUTO_FILL_FALLBACK_POOL[0];
        board[slotIdx] = {
            ...item,
            isCorner: cornerSlotSet.has(slotIdx)
        };
    });

    return board;
}

export function getTokenInitials(nickname) {
    const trimmed = String(nickname || '').trim();
    if (!trimmed) return '?';
    return Array.from(trimmed).slice(0, 2).join('');
}