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
            summary: "참가자 카드를 섞어 무작위로 당첨자 1명을 뽑는 기본 술게임",
            steps: [
                "방장이 카드 섞기를 시작하면 참여 중인 인원의 카드가 뒤집혀 섞입니다.",
                "카드를 뽑아 나온 참가자가 당첨되며, 원하면 직전 당첨자를 다음 뽑기에서 제외할 수 있습니다.",
                "왼쪽 명단에 개인별 누적 당첨 횟수와 최근 당첨 기록(3회)이 실시간으로 표시됩니다.",
                "수면방에 들어가 있는 인원은 뽑기 대상에서 제외됩니다."
            ],
            tip: "게임 중 자리를 비워야 할 때는 방장이 명단 옆 수면 버튼으로 수면방에 보낼 수 있습니다."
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
            summary: "주사위 1개로 보드판을 돌며 칸별 미션을 수행하는 보드 술게임",
            steps: [
                "방장이 판 크기와 목표 바퀴 수(1~3바퀴 또는 무한)를 정하고, 원하는 칸 카드를 보드에 배치해 시작합니다.",
                "차례가 되면 20초 안에 주사위를 굴려 말을 이동하고, 뜬 미션을 수행한 뒤 본인이 [미션 완료 · 다음 턴]을 누릅니다.",
                "랜덤 워프 칸에 걸리면 무작위 칸으로 이동해 도착한 칸의 미션을 이어서 수행합니다.",
                "술 적립 칸을 밟을 때마다 적립 술통에 1잔씩 쌓이며, 적립 원샷 칸에 걸린 사람이 쌓인 술을 모두 마십니다.",
                "무인도에 걸리면 다음 1턴을 자동으로 쉬며, 목표 바퀴를 가장 먼저 완주한 사람이 나오면 순위표와 함께 종료됩니다."
            ],
            tip: "미션 수행 중 방장이 수면방에 보내면 말이 잠시 숨겨지며 다음 사람에게 턴이 넘어갑니다."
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
            summary: "소수결 밸런스 게임과 익명 인물 지목 투표를 번갈아 즐기는 게임",
            steps: [
                "출제자가 [소수결 밸런스] 또는 [인물 지목] 중 하나를 골라 질문을 출제합니다.",
                "소수결 밸런스: A와 B 중 더 적은 표를 받은 쪽(소수파)을 고른 사람들이 마십니다.",
                "인물 지목: 질문에 가장 어울리는 사람을 익명으로 투표해 최다 득표자가 마십니다.",
                "방장은 상단 바에서 투표 제한시간과 다음 출제자 규칙을 바꿀 수 있습니다."
            ],
            tip: "제한시간 안에 투표하지 않으면 자동으로 수면방으로 이동합니다."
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
            summary: "소주잔 5개와 주사위 하나로 정해진 병 수를 모두 비우는 게임",
            steps: [
                "방장이 목표 병 수(소주 1병 = 7잔)를 정해 시작하면 순서가 랜덤으로 배치됩니다.",
                "1~5 (빈 잔): 병에 술이 남아 있으면 해당 잔을 채우고 다음 사람에게 턴이 넘어갑니다.",
                "1~5 (술이 찬 잔): 술을 한 잔 마신 뒤 주사위를 한 번 더 굴립니다. (빈 잔이나 6이 나올 때까지 반복)",
                "6 등장: 진행 방향이 반대로 바뀌며, 바뀐 방향의 다음 사람에게 턴이 넘어갑니다.",
                "병이 모두 비면 빈 잔이 나와도 더 채워지지 않고 통과하며, 남은 잔을 모두 비우거나 방장이 [결과 보고 끝내기]를 누르면 종료됩니다."
            ],
            tip: "일반 턴은 20초, 술을 마시고 다시 굴리는 턴은 35초이며 시간 초과 시 수면방으로 이동합니다."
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
            summary: "누가 몇 번인지 모르는 상태에서 왕이 명령을 내리는 술게임 (3명 이상)",
            steps: [
                "매 라운드 깨어 있는 인원 중 1명이 왕, 나머지는 1번~N번의 비밀 번호를 배정받습니다. (연속 왕 방지)",
                "왕은 대상 번호(복수·전원 가능)를 고르고 직접 입력하거나 [명령 도감]·[랜덤]으로 명령을 선포합니다.",
                "명령 선포 2초 뒤 지목된 번호의 정체가 공개되며, 이전 명령에서 이미 공개된 번호는 다음 명령에서도 공개 상태로 유지됩니다.",
                "방장이 명령 횟수(1~3회)를 늘려둔 경우 왕은 번호를 유지하거나 [번호 섞고 다음 명령]을 선택할 수 있으며, [익명 왕 모드]를 켜면 라운드 종료 전까지 왕이 비공개로 진행됩니다."
            ],
            tip: "명령 작성 제한시간은 5분이며, 초과하거나 왕이 수면방으로 가면 자동으로 새 왕이 추첨됩니다."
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
            summary: "가려진 스톱워치를 감으로 멈춰 목표 시간에 가장 가깝게 맞추는 게임",
            steps: [
                "방장이 목표 시간(5/10/15초 · 직접 입력 최대 60초 · 랜덤 3~20초)과 블라인드·오버버스트 옵션을 선택하고 시작합니다.",
                "3초 예비 화면에서 확정 목표 시간을 확인한 뒤, 스톱워치가 시작되면 감으로 [STOP!] 버튼(또는 Space 키)을 누릅니다.",
                "제출한 기록은 전원이 멈출 때까지 본인에게도 비밀로 숨겨지며, 일정 시간(목표 + 최대 20초) 초과 미제출자는 자동 수면 처리됩니다.",
                "결과는 1등부터 차례대로 공개되며, ±0.00초 완벽 일치 시 잭팟(당사자 제외 전원 원샷), 오버버스트 모드에서는 초과자 전원 당첨됩니다."
            ],
            tip: "채팅 입력 중에는 Space 키가 STOP으로 눌리지 않으니 안심하고 채팅할 수 있습니다."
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
            summary: "겹치지 않게 1부터 차례대로 외쳐 살아남는 실시간 눈치 게임 (3명 이상 권장)",
            steps: [
                "방장이 모드(기본 / 블라인드 더블), 충돌 난이도(쉬움·보통·어려움), 비밀 폭탄 옵션을 선택하고 시작합니다.",
                "3초 예비 화면 후 [외치기!] 버튼(또는 Space 키)을 눈치껏 누릅니다. 같은 타이밍에 겹치면 겹친 인원 전원 당첨, 끝까지 남으면 막차 1명이 당첨됩니다.",
                "블라인드 더블 모드에서는 진행 현황이 숨겨지며 각자 2번 외쳐야 통과합니다. (연속 2회 외침 불가)",
                "비밀 폭탄 숫자가 켜져 있으면 결과 화면에서 폭탄 숫자를 밟은 사람도 함께 당첨되며, 제한시간 초과 시 미완료 전원 당첨됩니다."
            ],
            tip: "제한시간은 참가 인원수에 따라 자동으로 늘어나며, 시간 초과 시 수면방으로 이동하지 않습니다."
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