// js/core/gameRegistry.js: 모든 게임의 메타데이터, 경로, DB 키, 실행 함수, 규칙 통합 관리
import { prepareRandomGame, startRandomGame } from '../../games/random/randomController.js';
import { prepareJurumableGame, startJurumableGame } from '../../games/jurumable/jurumableEngine.js';
import { prepareVoteGame, startVoteGame } from '../../games/vote/voteEngine.js';
import { prepareDiceGame, startDiceGame } from '../../games/dice/diceEngine.js';
import { prepareKingGame, startKingGame } from '../../games/king/kingEngine.js';
import { prepareStopwatchGame, startStopwatchGame } from '../../games/stopwatch/stopwatchEngine.js';
import { prepareNunchiGame, startNunchiGame } from '../../games/nunchi/nunchiEngine.js';

export const DEFAULT_GAME_NAME = "랜덤 뽑기";

export const GAMES = [
    {
        name: "랜덤 뽑기",
        description: "야바위 카드로 무작위 당첨자를 뽑는 기본 술게임",
        implemented: true,
        htmlPath: "./games/random/random.html",
        dbKey: "randomGame",
        prepare: prepareRandomGame,
        start: startRandomGame,
        rules: {
            summary: "카드를 섞어 무작위로 1명을 뽑는 술게임",
            steps: [
                "참여 중인 인원의 카드가 뒤집혀 섞인 뒤, 카드를 뽑아 당첨자 1명을 정합니다.",
                "누적 당첨 횟수와 최근 당첨 기록(3회)은 왼쪽 명단에 표시됩니다."
            ],
            hostSteps: [
                "카드 섞기를 시작하고 직전 당첨자 제외 옵션을 설정할 수 있습니다.",
                "자리를 비운 참가자는 명단 옆 수면 버튼으로 뽑기에서 제외할 수 있습니다."
            ]
        }
    },
    {
        name: "주루마블",
        description: "직접 꾸민 보드판으로 즐기는 실시간 술자리 보드게임",
        implemented: true,
        htmlPath: "./games/jurumable/jurumable.html",
        dbKey: "jurumableGame",
        prepare: prepareJurumableGame,
        start: startJurumableGame,
        rules: {
            summary: "주사위로 보드판을 돌며 칸별 미션을 수행하는 게임",
            steps: [
                "자기 차례에 20초 안에 주사위를 굴려 말을 이동하고, 도착한 칸의 미션을 수행합니다.",
                "미션을 마치면 본인이 [미션 완료 · 다음 턴]을 눌러 차례를 넘깁니다.",
                "술 적립 칸에서 쌓인 술은 적립 원샷 칸에 걸린 사람이 모두 마십니다.",
                "랜덤 워프는 무작위 칸 이동, 무인도는 다음 1턴 휴식이며 먼저 완주하면 종료됩니다."
            ],
            hostSteps: [
                "시작 전 판 크기, 목표 바퀴 수(1~3바퀴·무한), 보드 칸 구성을 자유롭게 설정할 수 있습니다.",
                "미션 중 자리를 비운 참가자를 수면방에 보내면 다음 사람에게 턴이 넘어갑니다."
            ]
        }
    },
    {
        name: "투표 게임",
        description: "소수결 밸런스 게임과 익명 인물 지목 투표",
        implemented: true,
        htmlPath: "./games/vote/vote.html",
        dbKey: "voteGame",
        prepare: prepareVoteGame,
        start: startVoteGame,
        rules: {
            summary: "소수결 밸런스 게임과 익명 인물 지목 투표",
            steps: [
                "출제자가 소수결 밸런스 또는 인물 지목 중 하나를 골라 질문을 올립니다.",
                "소수결 밸런스: A·B 중 더 적은 표를 받은 쪽을 고른 사람들이 마십니다.",
                "인물 지목: 질문에 가장 어울리는 사람을 익명으로 뽑아 최다 득표자가 마십니다."
            ],
            tip: "제한시간 안에 투표하지 않으면 자동으로 수면방으로 이동합니다.",
            hostSteps: [
                "상단 바에서 투표 제한시간과 다음 출제자 규칙을 변경할 수 있습니다."
            ]
        }
    },
    {
        name: "주사위 게임",
        description: "주사위 눈으로 소주잔 5개를 채우고 비우는 게임",
        implemented: true,
        htmlPath: "./games/dice/dice.html",
        dbKey: "diceGame",
        prepare: prepareDiceGame,
        start: startDiceGame,
        rules: {
            summary: "주사위 하나로 소주잔 5개를 채우고 비우는 게임",
            steps: [
                "1~5 (빈 잔): 남은 술로 해당 잔을 채우고 다음 사람에게 턴이 넘어갑니다.",
                "1~5 (찬 잔): 잔을 비운 뒤 빈 잔이나 6이 나올 때까지 한 번 더 굴립니다.",
                "6 등장: 진행 방향이 반대로 바뀌며 다음 사람에게 턴이 넘어갑니다.",
                "목표 병 수와 남은 잔을 모두 비우면 순위표와 함께 종료됩니다."
            ],
            tip: "제한시간(일반 20초 · 음주 후 35초) 초과 시 수면방으로 이동합니다.",
            hostSteps: [
                "시작 전 목표 병 수(1병 = 7잔)를 정하고, 진행 중 [결과 보고 끝내기]로 조기 종료할 수 있습니다."
            ]
        }
    },
    {
        name: "왕 게임",
        description: "비밀 번호로 진행하는 왕의 명령 게임 (3명 이상 · 익명 왕)",
        implemented: true,
        htmlPath: "./games/king/king.html",
        dbKey: "kingGame",
        prepare: prepareKingGame,
        start: startKingGame,
        rules: {
            summary: "비밀 번호를 받은 상태에서 왕이 명령을 내리는 게임 (3명 이상)",
            steps: [
                "매 라운드 1명이 왕, 나머지는 1번~N번의 비밀 번호를 받습니다.",
                "왕이 대상 번호와 명령을 선포하면 2초 뒤 지목된 번호의 정체가 공개됩니다.",
                "이전 명령에서 이미 공개된 번호는 다음 명령에서도 공개 상태로 유지됩니다."
            ],
            tip: "명령 작성 제한시간(5분)이 지나거나 왕이 수면방에 가면 새 왕이 자동 추첨됩니다.",
            hostSteps: [
                "라운드당 명령 횟수(1~3회)와 라운드 종료 전까지 왕을 숨기는 익명 왕 모드를 설정할 수 있습니다.",
                "왕이 수면방에 들어가면 방장이 대신 다음 명령이나 다음 라운드를 진행할 수 있습니다."
            ]
        }
    },
    {
        name: "스톱워치 게임",
        description: "가려진 타이머를 감으로 맞추는 대결 (블라인드 · 잭팟 · 오버버스트)",
        implemented: true,
        htmlPath: "./games/stopwatch/stopwatch.html",
        dbKey: "stopwatchGame",
        prepare: prepareStopwatchGame,
        start: startStopwatchGame,
        rules: {
            summary: "가려진 타이머를 감으로 멈춰 목표 시간에 맞추는 게임",
            steps: [
                "3초 카운트다운 후 타이머가 시작되면 감으로 [STOP!] 버튼(또는 Space 키)을 누릅니다.",
                "기록은 전원이 멈출 때까지 비밀이며, 종료 후 1등부터 차례대로 공개됩니다.",
                "±0.00초 일치 시 잭팟(당사자 제외 전원 원샷), 오버버스트 시 목표 초과자 전원 당첨됩니다."
            ],
            tip: "제한시간 초과 미제출자는 자동 수면 처리되며, 채팅 중에는 Space 키가 눌리지 않습니다.",
            hostSteps: [
                "목표 시간(5·10·15초 / 직접 입력 / 랜덤), 블라인드 방식, 오버버스트 옵션을 설정할 수 있습니다."
            ]
        }
    },
    {
        name: "눈치 게임",
        description: "겹치지 않게 차례대로 외치는 실시간 심리전 (블라인드 더블 · 비밀 폭탄)",
        implemented: true,
        htmlPath: "./games/nunchi/nunchi.html",
        dbKey: "nunchiGame",
        prepare: prepareNunchiGame,
        start: startNunchiGame,
        rules: {
            summary: "겹치지 않게 차례대로 외쳐 살아남는 게임 (3명 이상 권장)",
            steps: [
                "카운트다운 후 눈치껏 [외치기!] 버튼(또는 Space 키)을 눌러 차례대로 숫자를 외칩니다.",
                "같은 타이밍에 겹치면 겹친 인원 전원 당첨, 끝까지 남으면 마지막 1명이 당첨됩니다.",
                "블라인드 더블은 현황이 숨겨지며 각자 2번 외쳐야 통과합니다. (연속 외침 불가)"
            ],
            tip: "비밀 폭탄을 밟거나 제한시간 내 미완료 시 함께 당첨되며, 수면방 자동 이동은 없습니다.",
            hostSteps: [
                "모드(기본 / 블라인드 더블), 충돌 난이도(쉬움·보통·어려움), 비밀 폭탄 옵션을 설정할 수 있습니다."
            ]
        }
    }
];

export function normalizeGameName(rawGameName) {
    return (rawGameName || '').replace('(미구현)', '').trim();
}

export function getGameConfig(rawGameName) {
    const cleanName = normalizeGameName(rawGameName);
    return GAMES.find(game => game.name === cleanName) || null;
}

export function getAllGameDbKeys() {
    return GAMES.map(game => game.dbKey).filter(Boolean);
}