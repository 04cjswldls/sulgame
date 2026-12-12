// games/random/randomController.js: 랜덤 뽑기 모드(일반 vs 몰카) 확률 결정 및 진입점
import { db } from '../../js/core/firebase.js';
import { ref, set, get } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { createInitialRandomState } from './randomRules.js';
import { runRandomGameEngine } from './randomEngine.js';

// 방장 몰카 모드 발동 확률 (0.5 = 50%, 테스트 시 1.0으로 변경)
export const PRANK_PROBABILITY = 0.5;

export function prepareRandomGame(roomCode) {
    const mode = Math.random() < PRANK_PROBABILITY ? 'prank' : 'normal';
    return set(ref(db, `rooms/${roomCode}/randomGame`), createInitialRandomState(mode));
}

export async function startRandomGame(roomCode, myNickname) {
    const modeSnapshot = await get(ref(db, `rooms/${roomCode}/randomGame/mode`));
    const isPrankMode = modeSnapshot.val() === 'prank';

    return runRandomGameEngine(roomCode, myNickname, { isPrankMode });
}