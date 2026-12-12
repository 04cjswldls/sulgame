// games/jurumable/jurumablePlayUI.js: 2~3단계 보드판·음주/지목 팝업·순위표·애니메이션 렌더링 전담
import {
    BOARD_COLS,
    BOARD_ROWS,
    getTileGridPosition,
    getPlayerColor,
    getTokenInitials
} from './jurumableBoard.js';
import {
    OVERLAY_TOTAL_MS,
    STEP_INTERVAL_MS,
    normalizeArray,
    normalizeNumberArray,
    computeJurumableRanking
} from './jurumableRules.js';

const DIE_PIP_MAP = {
    1: [4],
    2: [2, 6],
    3: [2, 4, 6],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8]
};

function renderDieFace(dieEl, value) {
    const activeCells = DIE_PIP_MAP[value] || DIE_PIP_MAP[1];
    dieEl.innerHTML = '';

    for (let i = 0; i < 9; i++) {
        const cell = document.createElement('div');
        cell.className = 'juru-pip-cell';
        if (activeCells.includes(i)) {
            const pip = document.createElement('span');
            pip.className = value === 1 ? 'juru-pip is-red' : 'juru-pip';
            cell.appendChild(pip);
        }
        dieEl.appendChild(cell);
    }
}

function setCenterTurnContent(container, color, labelText) {
    container.innerHTML = '';
    if (color) {
        const dot = document.createElement('span');
        dot.className = 'juru-color-dot';
        dot.style.backgroundColor = color;
        container.appendChild(dot);
    }
    const textSpan = document.createElement('span');
    textSpan.textContent = labelText;
    container.appendChild(textSpan);
}

export function createJurumablePlayUI({ myNickname, onMainAction, onPickTarget, onNewGame }) {
    const modeBadge = document.getElementById('juru-mode-badge');
    const potBadge = document.getElementById('juru-pot-badge');
    const timerBadge = document.getElementById('juru-timer-badge');

    const setupBox = document.getElementById('juru-phase-setup');
    const playingBox = document.getElementById('juru-phase-playing');
    const finishedBox = document.getElementById('juru-phase-finished');

    const playBoardEl = document.getElementById('juru-play-board');
    const orderBarEl = document.getElementById('juru-order-bar');

    const resultSummary = document.getElementById('juru-result-summary');
    const rankingList = document.getElementById('juru-ranking-list');
    const newGameBtn = document.getElementById('juru-new-game-btn');

    const rollOverlay = document.getElementById('juru-roll-overlay');
    const overlayDie = document.getElementById('juru-overlay-die');
    const overlayCaption = document.getElementById('juru-overlay-caption');

    // 음주 & 지목 팝업 요소
    const missionPopup = document.getElementById('juru-mission-popup');
    const popupCard = document.getElementById('juru-popup-card');
    const popupCloseX = document.getElementById('juru-popup-close-x');
    const popupBadge = document.getElementById('juru-popup-badge');
    const popupShots = document.getElementById('juru-popup-shots');
    const popupTitle = document.getElementById('juru-popup-title');
    const popupDesc = document.getElementById('juru-popup-desc');
    const popupPickGrid = document.getElementById('juru-popup-pick-grid');
    const popupActions = document.getElementById('juru-popup-actions');
    const popupPrimaryBtn = document.getElementById('juru-popup-primary-btn');
    const popupHint = document.getElementById('juru-popup-hint');

    // 진행 보드판 DOM 캐시
    let builtPlayBoardKey = '';
    let playTileEls = [];
    let playSkipNoticeEl = null;
    let playCenterTurnEl = null;
    let playMissionCardEl = null;
    let playMissionTrailEl = null;
    let playMissionShotsEl = null;
    let playMissionTitleEl = null;
    let playMissionDescEl = null;
    let playActionBtn = null;

    let lastFinishedKey = '';
    let dismissedPopupKey = '';
    let currentPopupKey = '';
    let lastRenderedPopupKey = '';

    let overlayPlaying = false;
    let animatingMove = false;
    let animOverride = null;

    let overlaySpinInterval = null;
    let overlayLandTimeout = null;
    let overlayCloseTimeout = null;
    let moveAnimTimeout = null;

    if (newGameBtn) {
        newGameBtn.addEventListener('click', () => onNewGame());
    }

    if (popupCloseX) {
        popupCloseX.addEventListener('click', () => {
            dismissedPopupKey = currentPopupKey;
            hideMissionPopup();
        });
    }

    function hideMissionPopup() {
        if (missionPopup) missionPopup.style.display = 'none';
        lastRenderedPopupKey = '';
    }

    function clearAllAnimTimers() {
        if (overlaySpinInterval) { clearInterval(overlaySpinInterval); overlaySpinInterval = null; }
        if (overlayLandTimeout) { clearTimeout(overlayLandTimeout); overlayLandTimeout = null; }
        if (overlayCloseTimeout) { clearTimeout(overlayCloseTimeout); overlayCloseTimeout = null; }
        if (moveAnimTimeout) { clearTimeout(moveAnimTimeout); moveAnimTimeout = null; }
    }

    function cancelAnimations() {
        clearAllAnimTimers();
        overlayPlaying = false;
        animatingMove = false;
        animOverride = null;
        if (rollOverlay) rollOverlay.style.display = 'none';
        if (overlayDie) overlayDie.classList.remove('is-tumbling', 'is-landed');
        hideMissionPopup();
    }

    function showPhase(phase) {
        setupBox.style.display = phase === 'setup' ? 'flex' : 'none';
        playingBox.style.display = phase === 'playing' ? 'flex' : 'none';
        finishedBox.style.display = phase === 'finished' ? 'flex' : 'none';
        if (phase !== 'playing') {
            hideMissionPopup();
        }
    }

    function renderSetupHeader() {
        modeBadge.textContent = '🎲 주루마블 세팅';
        potBadge.style.display = 'none';
        timerBadge.style.display = 'none';
    }

    function ensurePlayBoardBuilt(gameId, cols, rows, tiles) {
        const boardKey = `${gameId}:${cols}x${rows}:${tiles.length}`;
        if (builtPlayBoardKey === boardKey) return;
        builtPlayBoardKey = boardKey;

        playBoardEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        playBoardEl.classList.toggle('is-large-board', cols >= 8);
        playBoardEl.innerHTML = '';
        playTileEls = [];

        tiles.forEach((tile, idx) => {
            const pos = getTileGridPosition(idx, cols, rows);
            const tileEl = document.createElement('div');
            tileEl.className = 'juru-tile';
            if (tile.isCorner) tileEl.classList.add('is-corner');
            tileEl.style.gridRow = String(pos.row);
            tileEl.style.gridColumn = String(pos.col);

            const numSpan = document.createElement('span');
            numSpan.className = 'juru-tile-num';
            numSpan.textContent = String(idx);

            const titleDiv = document.createElement('div');
            titleDiv.className = 'juru-tile-title';
            titleDiv.textContent = tile.title;

            const tokensWrap = document.createElement('div');
            tokensWrap.className = 'juru-tokens-wrap';

            tileEl.appendChild(numSpan);
            tileEl.appendChild(titleDiv);
            tileEl.appendChild(tokensWrap);

            playBoardEl.appendChild(tileEl);
            playTileEls.push({ tileEl, tokensWrap });
        });

        const centerEl = document.createElement('div');
        centerEl.className = 'juru-board-center';
        centerEl.style.gridColumn = `2 / ${cols}`;
        centerEl.style.gridRow = `2 / ${rows}`;

        playSkipNoticeEl = document.createElement('div');
        playSkipNoticeEl.id = 'juru-skip-notice';

        playCenterTurnEl = document.createElement('div');
        playCenterTurnEl.id = 'juru-center-turn';

        playMissionCardEl = document.createElement('div');
        playMissionCardEl.id = 'juru-mission-card';

        playMissionTrailEl = document.createElement('div');
        playMissionTrailEl.id = 'juru-mission-trail';

        playMissionShotsEl = document.createElement('div');
        playMissionShotsEl.id = 'juru-mission-shots-badge';

        playMissionTitleEl = document.createElement('div');
        playMissionTitleEl.id = 'juru-mission-title';

        playMissionDescEl = document.createElement('div');
        playMissionDescEl.id = 'juru-mission-desc';

        playMissionCardEl.appendChild(playMissionTrailEl);
        playMissionCardEl.appendChild(playMissionShotsEl);
        playMissionCardEl.appendChild(playMissionTitleEl);
        playMissionCardEl.appendChild(playMissionDescEl);

        playActionBtn = document.createElement('button');
        playActionBtn.type = 'button';
        playActionBtn.id = 'juru-main-action-btn';
        playActionBtn.addEventListener('click', () => onMainAction());

        centerEl.appendChild(playSkipNoticeEl);
        centerEl.appendChild(playCenterTurnEl);
        centerEl.appendChild(playMissionCardEl);
        centerEl.appendChild(playActionBtn);

        playBoardEl.appendChild(centerEl);
    }

    // 음주 대상자 & 지목 프로필 선택 팝업 제어
    function renderMissionPopup({ gameData, amISleeping }) {
        if (!missionPopup || !popupCard) return;

        if (
            overlayPlaying ||
            animatingMove ||
            amISleeping ||
            gameData.phase !== 'playing' ||
            gameData.turnStage !== 'mission' ||
            !gameData.activeMission
        ) {
            hideMissionPopup();
            return;
        }

        const mission = gameData.activeMission;
        const turnOrder = normalizeArray(gameData.turnOrder);
        const playerStates = gameData.playerStates || {};
        const drinkers = normalizeArray(mission.drinkers);
        const finisher = mission.turnFinisher || gameData.currentPlayer;
        const stage = mission.stage || 'ready';

        currentPopupKey = `${gameData.gameId}:${gameData.turnNumber}:${stage}:${mission.pickedTarget || ''}`;

        // 1) 지목 한 잔: 걸린 사람에게 본인 포함 프로필 선택 팝업 표시
        if (stage === 'picking') {
            if (mission.player !== myNickname) {
                hideMissionPopup();
                return;
            }

            const pickRenderKey = `${currentPopupKey}:${turnOrder.join(',')}`;
            if (lastRenderedPopupKey === pickRenderKey && missionPopup.style.display === 'flex') {
                return;
            }
            lastRenderedPopupKey = pickRenderKey;

            popupCard.className = 'is-pick';
            popupCloseX.style.display = 'none';
            popupBadge.textContent = '👉 지목 한 잔';
            popupShots.style.display = 'none';
            popupTitle.textContent = '마실 사람을 선택하세요!';
            popupDesc.textContent = '프로필을 클릭하면 즉시 확정됩니다. (본인 지목 가능)';
            popupActions.style.display = 'none';
            popupHint.style.display = 'none';

            popupPickGrid.innerHTML = '';
            popupPickGrid.style.display = 'flex';
            turnOrder.forEach(name => {
                const st = playerStates[name] || {};
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'juru-pick-profile-btn';

                const dot = document.createElement('span');
                dot.className = 'juru-color-dot';
                dot.style.backgroundColor = getPlayerColor(st.colorIndex);

                const label = document.createElement('span');
                label.textContent = name === myNickname ? `${name} (나)` : name;

                btn.appendChild(dot);
                btn.appendChild(label);
                btn.addEventListener('click', () => onPickTarget(name));
                popupPickGrid.appendChild(btn);
            });

            missionPopup.style.display = 'flex';
            return;
        }

        // 2) 음주 팝업 (술 마시는 인원 + 2명 이상 마실 때 칸에 걸린 진행자)
        const isDrinker = drinkers.includes(myNickname);
        const isMultiController = drinkers.length >= 2 && mission.player === myNickname && !isDrinker;
        const shouldShow = isDrinker || isMultiController;

        if (!shouldShow || dismissedPopupKey === currentPopupKey) {
            hideMissionPopup();
            return;
        }

        const readyRenderKey = `${currentPopupKey}:${finisher}:${drinkers.join(',')}`;
        if (lastRenderedPopupKey === readyRenderKey && missionPopup.style.display === 'flex') {
            return;
        }
        lastRenderedPopupKey = readyRenderKey;

        const shots = Number(mission.shots || 0);
        const isPotDrink = mission.type === 'pot_drink';
        const isLuckyZero = isPotDrink && shots === 0;
        const isFinisher = finisher === myNickname;

        popupCard.className = '';
        if (isPotDrink && shots > 0) {
            popupCard.classList.add('is-pot-hit');
        } else if (isLuckyZero) {
            popupCard.classList.add('is-lucky');
        } else if (isMultiController) {
            popupCard.classList.add('is-controller');
        }

        popupPickGrid.style.display = 'none';
        popupPickGrid.innerHTML = '';
        popupCloseX.style.display = 'inline-block';
        popupBadge.textContent = mission.title || '🍻 음주 미션';

        // 잔 수 강조 표시
        if (isLuckyZero) {
            popupShots.style.display = 'inline-block';
            popupShots.textContent = '🍀 0잔 · 면제!';
        } else if (isPotDrink && shots > 0) {
            popupShots.style.display = 'inline-block';
            popupShots.textContent = `💣 총 ${shots}잔 원샷!`;
        } else if (isDrinker && shots > 0) {
            popupShots.style.display = 'inline-block';
            popupShots.textContent = `🍺 ${shots}잔 원샷!`;
        } else {
            popupShots.style.display = 'none';
        }

        // 제목 및 설명 문구
        if (isLuckyZero) {
            popupTitle.textContent = '행운의 면제!';
            popupDesc.textContent = '적립된 술이 아직 0잔이라 마시지 않고 넘어갑니다!';
        } else if (isPotDrink) {
            popupTitle.textContent = '적립 술통 대폭발!';
            popupDesc.textContent = `지금까지 쌓여 있던 적립 술 ${shots}잔을 모두 마십니다!`;
        } else if (mission.type === 'pick_one') {
            popupTitle.textContent = mission.player === myNickname
                ? '셀프 지목 당첨!'
                : `${mission.player}님의 지목!`;
            popupDesc.textContent = '시원하게 1잔 마시고 확인 버튼을 눌러주세요!';
        } else if (mission.type === 'front_back') {
            if (isMultiController) {
                popupTitle.textContent = '앞/뒤 사람 음주 당첨!';
                popupDesc.textContent = `${drinkers.join(', ')}님이 1잔 마십니다. 다 마셨으면 [다음 턴]을 눌러주세요.`;
            } else {
                popupTitle.textContent = `${mission.player}님의 앞/뒤 당첨!`;
                popupDesc.textContent = isFinisher
                    ? '시원하게 1잔 마시고 다음 턴을 눌러주세요!'
                    : '시원하게 1잔 원샷!';
            }
        } else if (mission.type === 'all_drink') {
            popupTitle.textContent = '다같이 짠!';
            popupDesc.textContent = isFinisher
                ? '모두 함께 1잔 원샷! 다 마셨으면 [다음 턴]을 눌러주세요.'
                : '참가자 전원 함께 1잔 원샷!';
        } else if (mission.grantExtraTurn) {
            popupTitle.textContent = '마시고 한 번 더!';
            popupDesc.textContent = '1잔 마신 뒤 주사위를 한 번 더 굴립니다.';
        } else {
            popupTitle.textContent = '원샷 당첨!';
            popupDesc.textContent = mission.desc || '시원하게 1잔 원샷!';
        }

        // 하단 버튼: 혼자 마시는 사람 또는 2명 이상일 때 걸린 사람에게 [다음 턴] 버튼 제공
        popupActions.style.display = 'flex';
        popupPrimaryBtn.className = '';

        if (isFinisher) {
            if (mission.grantExtraTurn) {
                popupPrimaryBtn.classList.add('is-extra-btn');
                popupPrimaryBtn.textContent = '🎲 마셨어요 · 한 번 더 굴리기!';
            } else if (isLuckyZero) {
                popupPrimaryBtn.textContent = '✅ 확인 · 다음 턴';
            } else if (isMultiController) {
                popupPrimaryBtn.textContent = '✅ 다음 턴 (전원 닫기)';
            } else {
                popupPrimaryBtn.textContent = '✅ 마셨어요 · 다음 턴';
            }
            popupPrimaryBtn.onclick = () => onMainAction();

            if (drinkers.length >= 2) {
                popupHint.style.display = 'block';
                popupHint.textContent = '버튼을 누르면 모든 참가자의 팝업이 함께 닫히고 다음 턴으로 넘어갑니다.';
            } else {
                popupHint.style.display = 'none';
            }
        } else {
            popupPrimaryBtn.classList.add('is-dismiss-btn');
            popupPrimaryBtn.textContent = '닫기';
            popupPrimaryBtn.onclick = () => {
                dismissedPopupKey = currentPopupKey;
                hideMissionPopup();
            };

            popupHint.style.display = 'block';
            popupHint.textContent = `${finisher}님이 [다음 턴]을 누르면 자동으로 닫힙니다.`;
        }

        missionPopup.style.display = 'flex';
    }

    function renderPlayingPhase({ gameData, amISleeping }) {
        const cols = Number(gameData.cols || BOARD_COLS);
        const rows = Number(gameData.rows || BOARD_ROWS);
        const tiles = normalizeArray(gameData.tiles);
        const turnOrder = normalizeArray(gameData.turnOrder);
        const playerStates = gameData.playerStates || {};
        const targetLaps = Number(gameData.targetLaps || 0);
        const potShots = Number(gameData.potShots || 0);
        const currentPlayer = animatingMove && animOverride
            ? animOverride.player
            : (gameData.currentPlayer || null);
        const turnStage = gameData.turnStage || 'roll';
        const activeMission = gameData.activeMission || null;

        ensurePlayBoardBuilt(gameData.gameId, cols, rows, tiles);

        modeBadge.textContent = targetLaps > 0
            ? `🏁 목표: ${targetLaps}바퀴 완주`
            : '♾️ 무한 루프 모드';

        const hasPotSystem = tiles.some(t => t.type === 'pot_add' || t.type === 'pot_drink');
        if (hasPotSystem) {
            potBadge.style.display = 'inline-block';
            potBadge.textContent = `🍾 적립 술: ${potShots}잔`;
            potBadge.classList.toggle('has-pot', potShots > 0);
        } else {
            potBadge.style.display = 'none';
        }

        const activeTileIdx = (!animatingMove && turnStage === 'mission' && activeMission)
            ? Number(activeMission.landedIndex)
            : -1;
        const animTileIdx = (animatingMove && animOverride)
            ? Number(animOverride.pos)
            : -1;

        playTileEls.forEach(({ tileEl, tokensWrap }, idx) => {
            tokensWrap.innerHTML = '';
            tokensWrap.classList.remove('is-crowded');
            tileEl.classList.toggle('is-active-tile', idx === activeTileIdx);
            tileEl.classList.toggle('is-step-trail', animatingMove && !animOverride?.isWarp && idx === animTileIdx);
            tileEl.classList.toggle('is-warp-flash', animatingMove && Boolean(animOverride?.isWarp) && idx === animTileIdx);
        });

        const tileBuckets = {};
        turnOrder.forEach(name => {
            const st = playerStates[name];
            if (!st) return;
            const rawPos = (animatingMove && animOverride && name === animOverride.player)
                ? animOverride.pos
                : st.pos;
            const pos = Math.max(0, Math.min(tiles.length - 1, Number(rawPos || 0)));
            if (!tileBuckets[pos]) tileBuckets[pos] = [];
            tileBuckets[pos].push({ name, st });
        });

        Object.keys(tileBuckets).forEach(posKey => {
            const posIdx = Number(posKey);
            const bucket = tileBuckets[posIdx];
            const slot = playTileEls[posIdx];
            if (!slot) return;

            if (bucket.length >= 4) {
                slot.tokensWrap.classList.add('is-crowded');
            }

            bucket.forEach(({ name, st }) => {
                const token = document.createElement('span');
                token.className = 'juru-token';

                if (animatingMove && animOverride && name === animOverride.player) {
                    token.classList.add(animOverride.isStepping ? 'is-stepping' : 'is-turn');
                } else if (name === currentPlayer) {
                    token.classList.add('is-turn');
                }

                token.style.backgroundColor = getPlayerColor(st.colorIndex);
                token.title = `${name} (${st.lap || 0}바퀴)`;
                token.textContent = getTokenInitials(name);
                slot.tokensWrap.appendChild(token);
            });
        });

        if (!animatingMove && gameData.skipNotice) {
            playSkipNoticeEl.style.display = 'inline-block';
            playSkipNoticeEl.textContent = gameData.skipNotice;
        } else {
            playSkipNoticeEl.style.display = 'none';
        }

        playMissionCardEl.classList.remove('is-pot-hit', 'is-extra');
        playActionBtn.classList.remove('is-complete-btn', 'is-extra-btn');
        playMissionShotsEl.style.display = 'none';
        playMissionShotsEl.classList.remove('is-lucky');

        const isMyTurn = !animatingMove && !amISleeping && currentPlayer === myNickname;

        if (animatingMove && animOverride) {
            const movingState = playerStates[animOverride.player] || {};
            const curTile = tiles[animOverride.pos];

            setCenterTurnContent(
                playCenterTurnEl,
                getPlayerColor(movingState.colorIndex),
                `${animOverride.player}님 이동 중`
            );
            playMissionCardEl.style.display = 'flex';
            playMissionTrailEl.textContent = animOverride.statusText || '이동 중...';
            playMissionTitleEl.textContent = curTile ? `${animOverride.pos}번 · ${curTile.title}` : '';
            playMissionDescEl.textContent = '';

            playActionBtn.disabled = true;
            playActionBtn.textContent = '말 이동 중...';
        } else if (!currentPlayer || turnOrder.length === 0) {
            setCenterTurnContent(playCenterTurnEl, null, '💤 깨어 있는 참가자가 없습니다.');
            playMissionCardEl.style.display = 'none';
            playActionBtn.disabled = true;
            playActionBtn.textContent = '대기 중';
        } else {
            const turnState = playerStates[currentPlayer] || {};
            setCenterTurnContent(
                playCenterTurnEl,
                getPlayerColor(turnState.colorIndex),
                `${currentPlayer}님의 차례`
            );

            if (turnStage === 'roll') {
                playMissionCardEl.style.display = 'flex';
                playMissionTrailEl.textContent = '';
                playMissionTitleEl.textContent = isMyTurn ? '🎲 주사위를 굴려주세요!' : `👀 ${currentPlayer}님이 굴릴 차례`;
                playMissionDescEl.textContent = isMyTurn
                    ? '20초 안에 주사위를 굴리지 않으면 수면방으로 이동합니다.'
                    : '잠시만 기다려주세요...';

                playActionBtn.disabled = !isMyTurn;
                playActionBtn.textContent = isMyTurn ? '🎲 주사위 굴리기' : `${currentPlayer}님 차례`;
            } else if (turnStage === 'mission' && activeMission) {
                const finisher = activeMission.turnFinisher || currentPlayer;
                const canFinishNow = !amISleeping && activeMission.stage !== 'picking' && finisher === myNickname;
                const drankPot = Number(activeMission.drankPot || 0);

                playMissionCardEl.style.display = 'flex';
                playMissionCardEl.classList.toggle('is-pot-hit', activeMission.type === 'pot_drink' && drankPot > 0);
                playMissionCardEl.classList.toggle('is-extra', activeMission.grantExtraTurn === true);

                playMissionTrailEl.textContent = activeMission.trailText || `🎲 ${activeMission.rolled}칸 이동 → ${activeMission.landedIndex}번 칸`;
                playMissionTitleEl.textContent = activeMission.title || '';
                playMissionDescEl.textContent = activeMission.desc || '';

                if (activeMission.type === 'pot_drink') {
                    playMissionShotsEl.style.display = 'inline-block';
                    if (drankPot > 0) {
                        playMissionShotsEl.textContent = `💣 총 ${drankPot}잔 원샷!`;
                    } else {
                        playMissionShotsEl.classList.add('is-lucky');
                        playMissionShotsEl.textContent = '🍀 0잔 · 면제!';
                    }
                }

                if (activeMission.stage === 'picking') {
                    playActionBtn.disabled = true;
                    playActionBtn.textContent = `${currentPlayer}님이 지목 중...`;
                } else if (canFinishNow) {
                    playActionBtn.disabled = false;
                    if (activeMission.grantExtraTurn) {
                        playActionBtn.classList.add('is-extra-btn');
                        playActionBtn.textContent = '🎲 한 번 더 굴리기!';
                    } else {
                        playActionBtn.classList.add('is-complete-btn');
                        playActionBtn.textContent = '✅ 미션 완료 · 다음 턴';
                    }
                } else {
                    playActionBtn.disabled = true;
                    if (activeMission.grantExtraTurn) {
                        playActionBtn.textContent = `${finisher}님 한 번 더 대기 중...`;
                    } else if (finisher !== currentPlayer) {
                        playActionBtn.textContent = `🍻 ${finisher}님 음주 확인 대기 중...`;
                    } else {
                        playActionBtn.textContent = `${finisher}님 미션 수행 중...`;
                    }
                }
            }
        }

        orderBarEl.innerHTML = '';
        turnOrder.forEach((name, idx) => {
            const st = playerStates[name] || {};
            const isIslandSkip = Number(st.skipTurns || 0) > 0;
            const item = document.createElement('div');
            item.className = 'juru-order-item';

            const pill = document.createElement('div');
            pill.className = 'juru-order-pill';
            if (name === myNickname) pill.classList.add('is-me');
            if (name === currentPlayer) pill.classList.add('is-turn');
            if (isIslandSkip && name !== currentPlayer) {
                pill.classList.add('is-island');
                pill.title = '무인도에서 다음 1턴 휴식 예정';
            }

            const dot = document.createElement('span');
            dot.className = 'juru-color-dot';
            dot.style.backgroundColor = getPlayerColor(st.colorIndex);

            const label = document.createElement('span');
            label.textContent = `${name}${isIslandSkip ? ' 🏝️' : ''}`;

            pill.appendChild(dot);
            pill.appendChild(label);
            item.appendChild(pill);

            if (idx < turnOrder.length - 1) {
                const arrow = document.createElement('span');
                arrow.className = 'juru-order-arrow';
                arrow.textContent = '→';
                item.appendChild(arrow);
            }

            orderBarEl.appendChild(item);
        });

        renderMissionPopup({ gameData, amISleeping });
    }

    function playMoveAnimation(rollInfo, getRenderData, onComplete) {
        const steps = normalizeNumberArray(rollInfo.steps);
        if (steps.length === 0 || document.hidden) {
            animatingMove = false;
            animOverride = null;
            onComplete();
            return;
        }

        const hasWarp = rollInfo.warpTo !== null && rollInfo.warpTo !== undefined && Number.isFinite(Number(rollInfo.warpTo));
        const warpTo = hasWarp ? Number(rollInfo.warpTo) : null;
        const startPos = Number.isFinite(Number(rollInfo.startPos)) ? Number(rollInfo.startPos) : steps[0];

        animatingMove = true;
        hideMissionPopup();
        showPhase('playing');

        let stepIdx = 0;

        animOverride = {
            player: rollInfo.player,
            pos: startPos,
            isWarp: false,
            isStepping: false,
            statusText: `🎲 ${rollInfo.value}칸 이동 중...`
        };
        renderPlayingPhase(getRenderData());

        function advanceStep() {
            if (document.hidden) {
                animatingMove = false;
                animOverride = null;
                onComplete();
                return;
            }

            if (stepIdx < steps.length) {
                const nextPos = steps[stepIdx];
                stepIdx++;
                animOverride = {
                    player: rollInfo.player,
                    pos: nextPos,
                    isWarp: false,
                    isStepping: true,
                    statusText: `🎲 ${rollInfo.value}칸 이동 중... (${stepIdx}/${steps.length})`
                };
                renderPlayingPhase(getRenderData());
                moveAnimTimeout = setTimeout(advanceStep, STEP_INTERVAL_MS);
                return;
            }

            if (hasWarp) {
                const warpTilePos = steps[steps.length - 1];
                animOverride = {
                    player: rollInfo.player,
                    pos: warpTilePos,
                    isWarp: true,
                    isStepping: false,
                    statusText: '🌀 랜덤 워프 발동!'
                };
                renderPlayingPhase(getRenderData());

                moveAnimTimeout = setTimeout(() => {
                    animOverride = {
                        player: rollInfo.player,
                        pos: warpTo,
                        isWarp: true,
                        isStepping: true,
                        statusText: `🌀 ${warpTo}번 칸으로 이동!`
                    };
                    renderPlayingPhase(getRenderData());

                    moveAnimTimeout = setTimeout(() => {
                        animatingMove = false;
                        animOverride = null;
                        onComplete();
                    }, 380);
                }, 360);
                return;
            }

            moveAnimTimeout = setTimeout(() => {
                animatingMove = false;
                animOverride = null;
                onComplete();
            }, 240);
        }

        moveAnimTimeout = setTimeout(advanceStep, 120);
    }

    function playRollOverlay(rollInfo, getRenderData, onComplete) {
        clearAllAnimTimers();
        hideMissionPopup();

        if (document.hidden) {
            overlayPlaying = false;
            animatingMove = false;
            animOverride = null;
            onComplete();
            return;
        }

        overlayPlaying = true;
        animatingMove = false;
        animOverride = null;

        rollOverlay.style.display = 'flex';
        overlayDie.classList.remove('is-landed');
        overlayDie.classList.add('is-tumbling');
        overlayCaption.textContent = `${rollInfo.player}님이 주사위를 굴리는 중...`;

        let previewFace = Math.floor(Math.random() * 6) + 1;
        renderDieFace(overlayDie, previewFace);

        overlaySpinInterval = setInterval(() => {
            previewFace = (previewFace % 6) + 1;
            renderDieFace(overlayDie, previewFace);
        }, 70);

        overlayLandTimeout = setTimeout(() => {
            if (overlaySpinInterval) {
                clearInterval(overlaySpinInterval);
                overlaySpinInterval = null;
            }
            renderDieFace(overlayDie, rollInfo.value);
            overlayDie.classList.remove('is-tumbling');
            overlayDie.classList.add('is-landed');
            overlayCaption.textContent = `${rollInfo.player}님 🎲 ${rollInfo.value}!`;
        }, 400);

        overlayCloseTimeout = setTimeout(() => {
            rollOverlay.style.display = 'none';
            overlayDie.classList.remove('is-tumbling', 'is-landed');
            overlayPlaying = false;
            playMoveAnimation(rollInfo, getRenderData, onComplete);
        }, OVERLAY_TOTAL_MS);
    }

    function renderFinishedPhase({ gameData, currentPlayers, amIHost, amISleeping }) {
        const targetLaps = Number(gameData.targetLaps || 1);

        modeBadge.textContent = `🏆 주루마블 종료 (${targetLaps}바퀴 완주)`;
        potBadge.style.display = 'none';
        timerBadge.style.display = 'none';
        hideMissionPopup();

        const finishedKey = `${gameData.gameId}:${gameData.turnNumber}`;
        if (lastFinishedKey !== finishedKey) {
            lastFinishedKey = finishedKey;

            const winner = gameData.winner || '';
            resultSummary.textContent = winner
                ? `🎉 ${winner}님이 ${targetLaps}바퀴를 가장 먼저 완주했습니다!`
                : `🎉 ${targetLaps}바퀴 완주 게임이 종료되었습니다!`;

            rankingList.innerHTML = '';

            const ranking = computeJurumableRanking(gameData, currentPlayers);
            ranking.forEach(entry => {
                const row = document.createElement('div');
                row.className = entry.isTop ? 'juru-rank-row is-top' : 'juru-rank-row';

                const left = document.createElement('div');
                left.className = 'juru-rank-left';

                const rankSpan = document.createElement('span');
                rankSpan.className = 'juru-rank-num';
                rankSpan.textContent = `${entry.rank}위`;

                const dot = document.createElement('span');
                dot.className = 'juru-color-dot';
                dot.style.backgroundColor = getPlayerColor(entry.colorIndex);

                const nameSpan = document.createElement('span');
                nameSpan.textContent = entry.name === myNickname ? `${entry.name} (나)` : entry.name;

                left.appendChild(rankSpan);
                left.appendChild(dot);
                left.appendChild(nameSpan);

                const progressSpan = document.createElement('span');
                progressSpan.className = 'juru-rank-progress';
                progressSpan.textContent = entry.lap >= targetLaps
                    ? `완주 (${targetLaps}바퀴)`
                    : `${entry.lap}바퀴 · ${entry.pos}번 칸`;

                row.appendChild(left);
                row.appendChild(progressSpan);
                rankingList.appendChild(row);
            });
        }

        newGameBtn.style.display = (amIHost && !amISleeping) ? 'inline-block' : 'none';
    }

    function hideTimer() {
        timerBadge.style.display = 'none';
    }

    function renderTimer(remainSec) {
        timerBadge.style.display = 'inline-block';
        timerBadge.textContent = `⏳ ${remainSec}초`;
        timerBadge.classList.toggle('is-urgent', remainSec <= 5);
    }

    return {
        isBusy: () => overlayPlaying || animatingMove,
        cancelAnimations,
        showPhase,
        renderSetupHeader,
        renderPlayingPhase,
        renderFinishedPhase,
        playRollOverlay,
        hideTimer,
        renderTimer
    };
}