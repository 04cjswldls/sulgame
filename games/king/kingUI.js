// games/king/kingUI.js: 왕 게임 3단계 화면, 다중 명령·부분 공개·번호 재셔플·도감 팝업 제어
import { getPlayerColor, getFallbackColorIndex } from '../../js/core/playerColor.js';
import { KING_COMMAND_CATEGORIES } from './kingCommands.js';
import {
    MIN_KING_PLAYERS,
    sanitizeCommandsPerRound,
    normalizeArray,
    mergeRevealedNumbers,
    applyCommandTemplate,
    pickRandomCommand,
    formatTimerMMSS
} from './kingRules.js';

export function createKingUI({
    myNickname,
    onSettingsChange,
    onDeclareCommand,
    onNextCommand,
    onNextRound
}) {
    const hostBar = document.getElementById('king-host-bar');
    const commandsCountSelect = document.getElementById('king-commands-count-select');
    const anonymousCheckbox = document.getElementById('king-anonymous-checkbox');
    const pendingNote = document.getElementById('king-pending-note');

    const statusText = document.getElementById('king-status-text');
    const progressBadge = document.getElementById('king-command-progress-badge');
    const anonBadge = document.getElementById('king-anon-badge');
    const timerBadge = document.getElementById('king-timer-badge');

    const needPlayersBox = document.getElementById('king-phase-need-players');
    const needPlayersDesc = document.getElementById('king-need-players-desc');

    const writingBox = document.getElementById('king-phase-writing');
    const reshuffleBanner = document.getElementById('king-reshuffle-banner');
    const writerPanel = document.getElementById('king-writer-panel');
    const clearTargetsBtn = document.getElementById('king-clear-targets-btn');
    const targetButtonsEl = document.getElementById('king-target-buttons');
    const openCodexBtn = document.getElementById('king-open-codex-btn');
    const randomCmdBtn = document.getElementById('king-random-cmd-btn');
    const commandInput = document.getElementById('king-command-input');
    const declareBtn = document.getElementById('king-declare-btn');

    const citizenWaiting = document.getElementById('king-citizen-waiting');
    const myRoleCard = document.getElementById('king-my-role-card');
    const myRoleLabel = document.getElementById('king-my-role-label');
    const myRoleNumber = document.getElementById('king-my-role-number');
    const myRoleSub = document.getElementById('king-my-role-sub');
    const waitingKingText = document.getElementById('king-waiting-king-text');

    const declaredBox = document.getElementById('king-phase-declared');
    const declaredBanner = document.getElementById('king-declared-banner');
    const billboardTargets = document.getElementById('king-billboard-targets');
    const billboardText = document.getElementById('king-billboard-text');
    const revealStatus = document.getElementById('king-reveal-status');
    const revealCardsEl = document.getElementById('king-reveal-cards');
    const allRolesWrap = document.getElementById('king-all-roles-wrap');
    const allRolesTitle = document.getElementById('king-all-roles-title');
    const allRolesList = document.getElementById('king-all-roles-list');
    const nextRoundNote = document.getElementById('king-next-round-note');
    const nextCmdBtn = document.getElementById('king-next-cmd-btn');
    const reshuffleNextCmdBtn = document.getElementById('king-reshuffle-next-cmd-btn');
    const nextRoundBtn = document.getElementById('king-next-round-btn');

    // 명령 도감 팝업 요소
    const codexModal = document.getElementById('king-codex-modal');
    const codexCloseX = document.getElementById('king-codex-close-x');
    const codexTabsEl = document.getElementById('king-codex-tabs');
    const codexListEl = document.getElementById('king-codex-list');

    // 왕 입력 로컬 상태
    let lastWriterKey = '';
    let currentMaxNumber = 0;
    let currentKnownMap = {}; // 이미 공개된 번호 -> 닉네임
    let selectedNumbers = [];
    let selectAll = false;
    let lastRandomCmdTitle = '';
    let activeCodexCategoryId = KING_COMMAND_CATEGORIES[0].id;
    let lastDeclaredRenderKey = '';

    function resolveColor(name, currentPlayers) {
        const idx = currentPlayers?.[name]?.colorIndex;
        return getPlayerColor(Number.isInteger(idx) ? idx : getFallbackColorIndex(name));
    }

    function closeCodex() {
        if (codexModal) codexModal.style.display = 'none';
    }

    function renderCodexModal() {
        if (!codexTabsEl || !codexListEl) return;

        codexTabsEl.innerHTML = '';
        KING_COMMAND_CATEGORIES.forEach(cat => {
            const tab = document.createElement('button');
            tab.type = 'button';
            tab.className = `king-codex-tab${cat.id === activeCodexCategoryId ? ' is-active' : ''}`;
            tab.textContent = cat.label;
            tab.addEventListener('click', () => {
                activeCodexCategoryId = cat.id;
                renderCodexModal();
            });
            codexTabsEl.appendChild(tab);
        });

        const category = KING_COMMAND_CATEGORIES.find(c => c.id === activeCodexCategoryId) || KING_COMMAND_CATEGORIES[0];
        codexListEl.innerHTML = '';

        category.commands.forEach(cmd => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'king-codex-item';

            const top = document.createElement('div');
            top.className = 'king-codex-item-top';

            const titleSpan = document.createElement('span');
            titleSpan.className = 'king-codex-item-title';
            titleSpan.textContent = cmd.title;

            const tagSpan = document.createElement('span');
            tagSpan.className = 'king-codex-item-tag';
            tagSpan.textContent = cmd.targets === 'all' ? '전원' : `${cmd.targets}명`;

            top.appendChild(titleSpan);
            top.appendChild(tagSpan);

            const descDiv = document.createElement('div');
            descDiv.className = 'king-codex-item-desc';
            descDiv.textContent = cmd.text;

            item.appendChild(top);
            item.appendChild(descDiv);

            item.addEventListener('click', () => {
                const applied = applyCommandTemplate(
                    cmd,
                    { selectAll, numbers: selectedNumbers },
                    currentMaxNumber
                );
                selectAll = applied.selectAll;
                selectedNumbers = applied.numbers;
                commandInput.value = applied.text;
                renderTargetButtons();
                closeCodex();
                commandInput.focus();
            });

            codexListEl.appendChild(item);
        });
    }

    function openCodex() {
        if (!codexModal) return;
        renderCodexModal();
        codexModal.style.display = 'flex';
    }

    function renderTargetButtons() {
        if (!targetButtonsEl) return;
        targetButtonsEl.innerHTML = '';

        for (let num = 1; num <= currentMaxNumber; num++) {
            const knownName = currentKnownMap[num];
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'king-target-btn';
            if (!selectAll && selectedNumbers.includes(num)) btn.classList.add('is-selected');
            if (knownName) btn.classList.add('is-known');

            btn.appendChild(document.createTextNode(`${num}번`));
            if (knownName) {
                const knownSpan = document.createElement('span');
                knownSpan.className = 'king-target-known-name';
                knownSpan.textContent = `(${knownName})`;
                btn.appendChild(knownSpan);
            }

            btn.addEventListener('click', () => {
                selectAll = false;
                if (selectedNumbers.includes(num)) {
                    selectedNumbers = selectedNumbers.filter(n => n !== num);
                } else {
                    selectedNumbers = [...selectedNumbers, num].sort((a, b) => a - b);
                }
                renderTargetButtons();
            });
            targetButtonsEl.appendChild(btn);
        }

        const allBtn = document.createElement('button');
        allBtn.type = 'button';
        allBtn.className = `king-target-btn is-all${selectAll ? ' is-selected' : ''}`;
        allBtn.textContent = '전원';
        allBtn.addEventListener('click', () => {
            selectAll = !selectAll;
            if (selectAll) selectedNumbers = [];
            renderTargetButtons();
        });
        targetButtonsEl.appendChild(allBtn);
    }

    // 이벤트 연결
    function emitSettings() {
        onSettingsChange({
            anonymousKing: Boolean(anonymousCheckbox?.checked),
            commandsPerRound: sanitizeCommandsPerRound(commandsCountSelect?.value)
        });
    }

    if (anonymousCheckbox) {
        anonymousCheckbox.addEventListener('change', emitSettings);
    }

    if (commandsCountSelect) {
        commandsCountSelect.addEventListener('change', emitSettings);
    }

    if (clearTargetsBtn) {
        clearTargetsBtn.addEventListener('click', () => {
            selectAll = false;
            selectedNumbers = [];
            renderTargetButtons();
        });
    }

    if (openCodexBtn) openCodexBtn.addEventListener('click', openCodex);
    if (codexCloseX) codexCloseX.addEventListener('click', closeCodex);
    if (codexModal) {
        codexModal.addEventListener('click', (e) => {
            if (e.target === codexModal) closeCodex();
        });
    }

    const handleEsc = (e) => {
        if (e.key === 'Escape' && codexModal && codexModal.style.display === 'flex') {
            closeCodex();
        }
    };
    document.addEventListener('keydown', handleEsc);

    if (randomCmdBtn) {
        randomCmdBtn.addEventListener('click', () => {
            const cmd = pickRandomCommand(
                { selectAll, numbers: selectedNumbers },
                currentMaxNumber,
                lastRandomCmdTitle
            );
            lastRandomCmdTitle = cmd.title;

            const applied = applyCommandTemplate(
                cmd,
                { selectAll, numbers: selectedNumbers },
                currentMaxNumber
            );
            selectAll = applied.selectAll;
            selectedNumbers = applied.numbers;
            commandInput.value = applied.text;
            renderTargetButtons();
        });
    }

    if (declareBtn) {
        declareBtn.addEventListener('click', () => {
            const text = commandInput.value.trim();
            if (!selectAll && selectedNumbers.length === 0) {
                alert('명령을 내릴 대상 번호(또는 전원)를 1개 이상 선택해주세요!');
                return;
            }
            if (!text) {
                alert('명령 내용을 입력하거나 [📖 명령 도감] · [🎲 랜덤]을 눌러주세요!');
                commandInput.focus();
                return;
            }

            const targetNumbers = selectAll
                ? Array.from({ length: currentMaxNumber }, (_, i) => i + 1)
                : [...selectedNumbers];

            onDeclareCommand({
                selectAll,
                targetNumbers,
                text
            });
        });
    }

    if (nextCmdBtn) {
        nextCmdBtn.addEventListener('click', () => onNextCommand({ reshuffle: false }));
    }

    if (reshuffleNextCmdBtn) {
        reshuffleNextCmdBtn.addEventListener('click', () => onNextCommand({ reshuffle: true }));
    }

    if (nextRoundBtn) {
        nextRoundBtn.addEventListener('click', () => onNextRound());
    }

    function showPhase(phase) {
        needPlayersBox.style.display = phase === 'need_players' ? 'flex' : 'none';
        writingBox.style.display = phase === 'writing' ? 'flex' : 'none';
        declaredBox.style.display = phase === 'declared' ? 'flex' : 'none';
        if (phase !== 'writing') closeCodex();
    }

    function renderHostBar({ gameData, amIHost, amISleeping }) {
        if (!amIHost || amISleeping || !gameData) {
            hostBar.style.display = 'none';
            return;
        }

        hostBar.style.display = 'flex';
        const settingsAnon = Boolean(gameData.settings?.anonymousKing);
        const activeAnon = Boolean(gameData.activeSettings?.anonymousKing);
        const settingsCount = sanitizeCommandsPerRound(gameData.settings?.commandsPerRound);
        const activeCount = sanitizeCommandsPerRound(gameData.activeSettings?.commandsPerRound);

        anonymousCheckbox.checked = settingsAnon;
        if (commandsCountSelect && document.activeElement !== commandsCountSelect) {
            commandsCountSelect.value = String(settingsCount);
        }

        const isMidRound = gameData.phase === 'writing' || gameData.phase === 'declared';
        const hasDiff = (settingsAnon !== activeAnon) || (settingsCount !== activeCount);
        pendingNote.style.display = (isMidRound && hasDiff) ? 'inline' : 'none';
    }

    function renderNeedPlayersPhase(awakeCount) {
        statusText.textContent = '👑 왕 게임 대기 중';
        progressBadge.style.display = 'none';
        anonBadge.style.display = 'none';
        timerBadge.style.display = 'none';
        needPlayersDesc.textContent = `현재 깨어 있는 인원 ${awakeCount}명 / 최소 ${MIN_KING_PLAYERS}명 필요 — 인원이 모이면 자동으로 시작됩니다.`;
    }

    function renderWritingPhase({ gameData, amISleeping }) {
        const isAnon = Boolean(gameData.activeSettings?.anonymousKing);
        const maxCommands = sanitizeCommandsPerRound(gameData.activeSettings?.commandsPerRound);
        const commandIndex = Number(gameData.commandIndex || 1);
        const amIKing = gameData.king === myNickname && !amISleeping;
        const myNum = gameData.playerToNumber?.[myNickname];
        const maxNumber = Number(gameData.maxNumber || 0);
        const revealedSet = new Set(normalizeArray(gameData.revealedNumbers).map(Number));
        const numberToPlayer = gameData.numberToPlayer || {};

        statusText.textContent = `👑 라운드 ${gameData.roundNumber} · 왕의 명령 작성 중`;
        progressBadge.style.display = maxCommands > 1 ? 'inline-block' : 'none';
        progressBadge.textContent = `명령 ${commandIndex} / ${maxCommands}`;
        anonBadge.style.display = isAnon ? 'inline-block' : 'none';

        // 왕이 나머지 번호를 다시 섞은 경우 참가자 전원에게 배너 안내
        if (reshuffleBanner) {
            if (gameData.wasReshuffled) {
                reshuffleBanner.style.display = 'block';
                reshuffleBanner.textContent = amIKing
                    ? '🔀 나머지 참가자들의 번호가 새로 섞였습니다!'
                    : (isAnon
                        ? '🔀 익명의 왕이 번호를 다시 섞었습니다! 새 비밀 번호를 확인하세요!'
                        : `🔀 ${gameData.king}님(왕)이 번호를 다시 섞었습니다! 새 비밀 번호를 확인하세요!`);
            } else {
                reshuffleBanner.style.display = 'none';
            }
        }

        if (amIKing) {
            writerPanel.style.display = 'flex';
            citizenWaiting.style.display = 'none';

            // 이미 정체가 공개된 번호는 왕에게 이름 힌트 제공 (연계 플레이용)
            const knownMap = {};
            revealedSet.forEach(num => {
                if (numberToPlayer[num]) knownMap[num] = numberToPlayer[num];
            });
            currentKnownMap = knownMap;

            const writerKey = `${gameData.roundNumber}:${commandIndex}:${gameData.king}:${maxNumber}:${gameData.wasReshuffled ? 1 : 0}`;
            if (lastWriterKey !== writerKey) {
                lastWriterKey = writerKey;
                currentMaxNumber = maxNumber;
                selectedNumbers = [];
                selectAll = false;
                commandInput.value = '';
                renderTargetButtons();
            }
        } else {
            writerPanel.style.display = 'none';
            citizenWaiting.style.display = 'flex';

            if (myNum !== undefined && !amISleeping) {
                const amIRevealed = revealedSet.has(Number(myNum));
                myRoleCard.classList.remove('is-spectator');
                myRoleLabel.textContent = amIRevealed ? '내 번호 (정체 공개됨)' : '내 비밀 번호';
                myRoleNumber.textContent = `${myNum}번`;
                myRoleSub.textContent = amIRevealed
                    ? '이번 라운드에서 이미 정체가 공개되었습니다!'
                    : '명령이 선포될 때까지 비밀로 지켜주세요!';
            } else {
                myRoleCard.classList.add('is-spectator');
                myRoleLabel.textContent = amISleeping ? '수면 중' : '이번 라운드 관전';
                myRoleNumber.textContent = '👀 관전 중';
                myRoleSub.textContent = '다음 라운드(또는 번호 재셔플 시)부터 합류합니다.';
            }

            waitingKingText.textContent = isAnon
                ? '🎭 익명의 왕이 명령을 작성하고 있습니다...'
                : `👑 ${gameData.king}님(왕)이 명령을 작성하고 있습니다...`;
        }
    }

    function renderDeclaredPhase({ gameData, currentPlayers, awakePlayers, amIHost, amISleeping }) {
        const cmd = gameData.command;
        if (!cmd) return;

        const isAnon = Boolean(gameData.activeSettings?.anonymousKing);
        const maxCommands = sanitizeCommandsPerRound(gameData.activeSettings?.commandsPerRound);
        const commandIndex = Number(gameData.commandIndex || 1);
        const hasMoreCommands = commandIndex < maxCommands;

        const isRevealed = Date.now() >= Number(cmd.revealAt || 0);
        const targetNums = normalizeArray(cmd.targetNumbers).map(Number).sort((a, b) => a - b);
        const prevRevealedSet = new Set(normalizeArray(gameData.revealedNumbers).map(Number));
        const numberToPlayer = gameData.numberToPlayer || {};

        const myNum = gameData.playerToNumber?.[myNickname];
        const amITargeted = myNum !== undefined && targetNums.includes(Number(myNum));
        const amIAlreadyKnown = myNum !== undefined && prevRevealedSet.has(Number(myNum));
        const kingIsAwake = Boolean(gameData.king && awakePlayers.includes(gameData.king));
        const amIKing = gameData.king === myNickname && !amISleeping;
        const canControlNext = isRevealed && !amISleeping && (amIKing || (!kingIsAwake && amIHost));

        statusText.textContent = `👑 라운드 ${gameData.roundNumber} · ${isRevealed ? '정체 공개!' : '명령 선포!'}`;
        progressBadge.style.display = maxCommands > 1 ? 'inline-block' : 'none';
        progressBadge.textContent = `명령 ${commandIndex} / ${maxCommands}`;
        anonBadge.style.display = isAnon ? 'inline-block' : 'none';
        timerBadge.style.display = 'none';

        declaredBanner.classList.toggle('is-hit-me', amITargeted && (isRevealed || amIAlreadyKnown));
        if (amITargeted && (isRevealed || amIAlreadyKnown)) {
            declaredBanner.textContent = isAnon
                ? '🎯 익명의 왕에게 지목당했습니다! 명령을 수행하세요!'
                : `🎯 ${gameData.king}님(왕)에게 지목당했습니다! 명령을 수행하세요!`;
        } else {
            declaredBanner.textContent = isAnon
                ? '🎭 익명의 왕이 명령을 선포했습니다!'
                : `👑 ${gameData.king}님(왕)이 명령을 선포했습니다!`;
        }

        const renderKey = `${gameData.roundNumber}:${commandIndex}:${cmd.declaredAt}:${isRevealed ? 'open' : 'locked'}`;
        if (lastDeclaredRenderKey !== renderKey) {
            const wasSameLocked = lastDeclaredRenderKey === `${gameData.roundNumber}:${commandIndex}:${cmd.declaredAt}:locked`;
            lastDeclaredRenderKey = renderKey;

            billboardTargets.innerHTML = '';
            if (cmd.selectAll) {
                const chip = document.createElement('span');
                chip.className = 'king-billboard-chip';
                chip.textContent = '전원 대상';
                billboardTargets.appendChild(chip);
            } else {
                targetNums.forEach(num => {
                    const chip = document.createElement('span');
                    chip.className = 'king-billboard-chip';
                    chip.textContent = `${num}번`;
                    billboardTargets.appendChild(chip);
                });
            }
            billboardText.textContent = cmd.text || '';

            if (wasSameLocked && isRevealed && revealCardsEl.children.length === targetNums.length) {
                revealCardsEl.querySelectorAll('.king-reveal-inner').forEach(el => {
                    el.classList.add('is-revealed');
                });
            } else {
                revealCardsEl.innerHTML = '';
                targetNums.forEach(num => {
                    const targetName = numberToPlayer[num] || '?';
                    const wasKnownBefore = prevRevealedSet.has(num);
                    const isCardOpen = isRevealed || wasKnownBefore;

                    const slot = document.createElement('div');
                    slot.className = `king-reveal-slot${targetName === myNickname ? ' is-me' : ''}${wasKnownBefore ? ' is-already-known' : ''}`;

                    const inner = document.createElement('div');
                    inner.className = `king-reveal-inner${isCardOpen ? ' is-revealed' : ''}`;

                    const lockedFace = document.createElement('div');
                    lockedFace.className = 'king-reveal-face king-reveal-locked';
                    const lockNum = document.createElement('div');
                    lockNum.className = 'king-reveal-num';
                    lockNum.textContent = `${num}번`;
                    const lockSub = document.createElement('div');
                    lockSub.className = 'king-reveal-lock-sub';
                    lockSub.textContent = '🔒 두근두근...';
                    lockedFace.appendChild(lockNum);
                    lockedFace.appendChild(lockSub);

                    const openFace = document.createElement('div');
                    openFace.className = 'king-reveal-face king-reveal-opened';
                    const openNum = document.createElement('div');
                    openNum.className = 'king-reveal-open-num';
                    openNum.textContent = wasKnownBefore ? `${num}번 · 공개됨` : `${num}번`;
                    const openName = document.createElement('div');
                    openName.className = 'king-reveal-open-name';

                    const dot = document.createElement('span');
                    dot.className = 'king-color-dot';
                    dot.style.backgroundColor = resolveColor(targetName, currentPlayers);
                    const nameText = document.createElement('span');
                    nameText.textContent = targetName === myNickname ? `${targetName} (나)` : targetName;

                    openName.appendChild(dot);
                    openName.appendChild(nameText);
                    openFace.appendChild(openNum);
                    openFace.appendChild(openName);

                    inner.appendChild(lockedFace);
                    inner.appendChild(openFace);
                    slot.appendChild(inner);
                    revealCardsEl.appendChild(slot);
                });
            }

            // 번호 현황: 선포 직후에도 이전 명령에서 이미 공개된 번호는 계속 유지 표시
            const showRolesSummary = isRevealed || prevRevealedSet.size > 0;
            allRolesWrap.style.display = showRolesSummary ? 'flex' : 'none';
            if (showRolesSummary) {
                allRolesList.innerHTML = '';
                const visibleSet = isRevealed
                    ? new Set(mergeRevealedNumbers(gameData.revealedNumbers, targetNums))
                    : prevRevealedSet;
                const maxNumber = Number(gameData.maxNumber || 0);
                const revealAllNow = isRevealed && !hasMoreCommands;

                if (allRolesTitle) {
                    allRolesTitle.textContent = revealAllNow
                        ? '📋 이번 라운드 전체 번호 공개'
                        : '📋 이번 라운드 번호 현황 (지목된 번호만 공개)';
                }

                for (let num = 1; num <= maxNumber; num++) {
                    const name = numberToPlayer[num];
                    if (!name) continue;

                    const isVisible = revealAllNow || visibleSet.has(num);
                    const pill = document.createElement('span');
                    pill.className = 'king-role-pill';

                    if (isVisible) {
                        if (targetNums.includes(num)) pill.classList.add('is-targeted');

                        const dot = document.createElement('span');
                        dot.className = 'king-color-dot';
                        dot.style.backgroundColor = resolveColor(name, currentPlayers);

                        const txt = document.createElement('span');
                        txt.textContent = `${num}번 ${name}`;

                        pill.appendChild(dot);
                        pill.appendChild(txt);
                    } else {
                        pill.classList.add('is-hidden');
                        pill.textContent = `${num}번 🔒 비공개`;
                    }

                    allRolesList.appendChild(pill);
                }
            }
        }

        if (!isRevealed) {
            const remainSec = Math.max(1, Math.ceil((Number(cmd.revealAt) - Date.now()) / 1000));
            const hasKnownAmongTargets = targetNums.some(num => prevRevealedSet.has(num));
            revealStatus.textContent = hasKnownAmongTargets
                ? `⏳ ${remainSec}초 뒤 아직 비공개된 번호의 정체가 공개됩니다!`
                : `⏳ ${remainSec}초 뒤 지목된 번호의 정체가 공개됩니다!`;
        } else {
            revealStatus.textContent = hasMoreCommands
                ? '✨ 정체 공개 완료! 이어서 다음 명령을 내리거나 라운드를 끝낼 수 있습니다.'
                : '✨ 정체 공개 완료! 명령을 수행한 뒤 다음 라운드로 넘어가세요.';
        }

        // 하단 버튼 3종 제어 (다음 명령 / 번호 섞고 다음 명령 / 라운드 끝내기 or 다음 라운드 시작)
        nextRoundBtn.classList.remove('is-early-end');

        if (!isRevealed) {
            nextRoundNote.textContent = '정체 공개를 기다리는 중...';
            nextCmdBtn.style.display = 'none';
            reshuffleNextCmdBtn.style.display = 'none';
            nextRoundBtn.style.display = 'none';
        } else if (amIKing && hasMoreCommands) {
            nextRoundNote.textContent = `남은 명령 ${maxCommands - commandIndex}회`;
            nextCmdBtn.style.display = 'inline-block';
            nextCmdBtn.textContent = `▶ 다음 명령 (${commandIndex + 1}/${maxCommands})`;
            reshuffleNextCmdBtn.style.display = 'inline-block';
            nextRoundBtn.style.display = 'inline-block';
            nextRoundBtn.classList.add('is-early-end');
            nextRoundBtn.textContent = '라운드 끝내기';
        } else if (amIKing && !hasMoreCommands) {
            nextRoundNote.textContent = '이번 라운드 명령을 모두 마쳤습니다.';
            nextCmdBtn.style.display = 'none';
            reshuffleNextCmdBtn.style.display = 'none';
            nextRoundBtn.style.display = 'inline-block';
            nextRoundBtn.textContent = '다음 라운드 시작';
        } else if (!kingIsAwake && amIHost) {
            nextRoundNote.textContent = '왕이 자리를 비워 방장이 다음 라운드를 시작할 수 있습니다.';
            nextCmdBtn.style.display = 'none';
            reshuffleNextCmdBtn.style.display = 'none';
            nextRoundBtn.style.display = 'inline-block';
            nextRoundBtn.textContent = '다음 라운드 시작';
        } else {
            nextRoundNote.textContent = hasMoreCommands
                ? (isAnon
                    ? '👀 익명의 왕이 다음 명령을 준비하고 있습니다...'
                    : `👀 ${gameData.king}님(왕)이 다음 명령을 준비하고 있습니다...`)
                : (isAnon
                    ? '👀 익명의 왕이 다음 라운드를 준비하고 있습니다...'
                    : `👀 ${gameData.king}님(왕)이 다음 라운드를 준비하고 있습니다...`);
            nextCmdBtn.style.display = 'none';
            reshuffleNextCmdBtn.style.display = 'none';
            nextRoundBtn.style.display = 'none';
        }

        const enoughForReshuffle = awakePlayers.length >= MIN_KING_PLAYERS;
        nextCmdBtn.disabled = !canControlNext || !amIKing;
        reshuffleNextCmdBtn.disabled = !canControlNext || !amIKing || !enoughForReshuffle;
        nextRoundBtn.disabled = !canControlNext;
    }

    function hideTimer() {
        timerBadge.style.display = 'none';
    }

    function renderTimer(remainSec) {
        timerBadge.style.display = 'inline-block';
        timerBadge.textContent = `⏳ ${formatTimerMMSS(remainSec)}`;
        timerBadge.classList.toggle('is-urgent', remainSec <= 30);
    }

    function destroy() {
        closeCodex();
        document.removeEventListener('keydown', handleEsc);
    }

    return {
        showPhase,
        renderHostBar,
        renderNeedPlayersPhase,
        renderWritingPhase,
        renderDeclaredPhase,
        hideTimer,
        renderTimer,
        destroy
    };
}