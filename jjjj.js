// ── Konfiguracja ──────────────────────────────────────────────────────────────
const BOARD_SIZE = 10;
const SHIPS_TO_PLACE = [
  { size: 4, count: 1 },
  { size: 3, count: 2 },
  { size: 2, count: 3 },
  { size: 1, count: 4 }
];

// ── Stan gry ──────────────────────────────────────────────────────────────────
let phase = 'setup'; // setup | game | end
let currentPlayer = 1;
let currentShipOrientation = 'horizontal';
let setupQueue = []; // lista statków do postawienia dla aktualnego gracza
let currentShipIndex = 0;

let boards = {
  1: Array(BOARD_SIZE).fill(null).map(() => Array(BOARD_SIZE).fill(0)),
  2: Array(BOARD_SIZE).fill(null).map(() => Array(BOARD_SIZE).fill(0))
};
let ships = { 1: [], 2: [] };
let vsBot = false;
let botState = { mode: 'hunt', hitCells: [], targetCells: [] };
let shotHistory = [];
let turnCount = 0;

// ── Budowanie kolejki statków ─────────────────────────────────────────────────
function buildQueue() {
  const q = [];
  for (const s of SHIPS_TO_PLACE)
    for (let i = 0; i < s.count; i++)
      q.push(s.size);
  return q;
}

function placeRandomShipsForPlayer(player) {
  const shipSizes = buildQueue();
  const board = boards[player];
  ships[player] = [];

  for (const size of shipSizes) {
    let placed = false;
    let attempts = 0;
    while (!placed && attempts < 2000) {
      attempts++;
      const orientation = Math.random() < 0.5 ? 'horizontal' : 'vertical';
      const row = Math.floor(Math.random() * BOARD_SIZE);
      const col = Math.floor(Math.random() * BOARD_SIZE);
      const cells = shipCells(row, col, size, orientation);
      if (!canPlace(board, cells)) continue;
      for (const [r, c] of cells) board[r][c] = 1;
      ships[player].push({ cells, hits: 0, size });
      placed = true;
    }
    if (!placed) {
      board.forEach(r => r.fill(0));
      ships[player] = [];
      return placeRandomShipsForPlayer(player);
    }
  }
}

// ── Generowanie planszy DOM ───────────────────────────────────────────────────
function generateBoard(boardId) {
  const boardDiv = document.getElementById(boardId);
  boardDiv.innerHTML = '';
  for (let i = 0; i < BOARD_SIZE; i++) {
    for (let j = 0; j < BOARD_SIZE; j++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.row = i;
      cell.dataset.col = j;
      cell.addEventListener('click',      () => handleClick(boardId, i, j));
      cell.addEventListener('mouseenter', () => handleHover(boardId, i, j));
      cell.addEventListener('mouseleave', () => clearPreview(boardId));
      boardDiv.appendChild(cell);
    }
    boardDiv.appendChild(document.createElement('br'));
  }
}

function getCell(boardId, r, c) {
  return document.querySelector('#' + boardId + ' [data-row="' + r + '"][data-col="' + c + '"]');
}

// ── Podświetlanie (hover) przy setupie ────────────────────────────────────────
function handleHover(boardId, row, col) {
  if (phase === 'setup') {
    if (boardId !== 'player' + currentPlayer + '-board') return;
    clearPreview(boardId);

    const size = setupQueue[currentShipIndex];
    const cells = shipCells(row, col, size, currentShipOrientation);
    const board = boards[currentPlayer];
    const ok = canPlace(board, cells);

    for (const [r, c] of cells) {
      if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) continue;
      const cell = getCell(boardId, r, c);
      if (cell) cell.classList.add(ok ? 'preview' : 'preview-bad');
    }
  } else if (phase === 'game') {
    const enemyId = currentPlayer === 1 ? 2 : 1;
    if (boardId !== 'player' + enemyId + '-board') return;
    clearPreview(boardId);

    const board = boards[enemyId];
    if (board[row][col] !== 2 && board[row][col] !== 3) {
      const cell = getCell(boardId, row, col);
      if (cell) cell.classList.add('shoot-hover');
    }
  }
}

function clearPreview(boardId) {
  document.querySelectorAll('#' + boardId + ' .preview, #' + boardId + ' .preview-bad, #' + boardId + ' .shoot-hover')
    .forEach(el => el.classList.remove('preview', 'preview-bad', 'shoot-hover'));
}

function formatCell(row, col) {
  return String.fromCharCode(65 + col) + (row + 1);
}

function addShotHistoryEntry(player, row, col, isHit, isSunk) {
  const shooter = vsBot && player === 2 ? 'Bot' : 'Gracz ' + player;
  const status = isHit ? (isSunk ? 'trafił i zatopił statek' : 'trafił') : 'spudłował';
  const message = `${shooter} ${status} strzelając w pole ${formatCell(row, col)}.`;
  shotHistory.unshift(message);
  if (shotHistory.length > 30) shotHistory.pop();
  renderShotHistory();
}

function renderShotHistory() {
  const list = document.getElementById('history-list');
  if (!list) return;
  list.innerHTML = shotHistory.map(msg => `<li>${msg}</li>`).join('');
}

// ── Obliczanie komórek statku ─────────────────────────────────────────────────
function shipCells(row, col, size, orientation) {
  const cells = [];
  for (let i = 0; i < size; i++)
    cells.push(orientation === 'horizontal' ? [row, col + i] : [row + i, col]);
  return cells;
}

// ── Sprawdzanie możliwości postawienia (zakaz stykania) ───────────────────────
function canPlace(board, cells) {
  for (const [r, c] of cells) {
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return false;
    // sprawdź komórkę i wszystkich sąsiadów (łącznie z rogami)
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE)
          if (board[nr][nc] === 1) return false;
      }
  }
  return true;
}

// ── Kliknięcie ────────────────────────────────────────────────────────────────
function handleClick(boardId, row, col) {
  if (phase === 'setup') {
    placeShip(boardId, row, col);
  } else if (phase === 'game') {
    if (vsBot && currentPlayer === 2) return;
    shoot(boardId, row, col);
  }
}

// ── Stawianie statków ─────────────────────────────────────────────────────────
function placeShip(boardId, row, col) {
  if (boardId !== 'player' + currentPlayer + '-board') return;
  const board = boards[currentPlayer];
  const size  = setupQueue[currentShipIndex];
  const cells = shipCells(row, col, size, currentShipOrientation);

  if (!canPlace(board, cells)) {
    updateStatus('Nie można tu postawić statku! Statki nie mogą się stykać.');
    return;
  }

  // postaw statek
  for (const [r, c] of cells) board[r][c] = 1;
  ships[currentPlayer].push({ cells, hits: 0, size });
  currentShipIndex++;
  clearPreview(boardId);
  renderBoard(boardId, board, true);

  if (currentShipIndex < setupQueue.length) {
    updateStatus('Gracz ' + currentPlayer + ': postaw statek o rozmiarze ' + setupQueue[currentShipIndex] + ' (' + (currentShipIndex + 1) + '/' + setupQueue.length + ')');
    return;
  }

  // gracz skończył stawianie
  if (currentPlayer === 1) {
    if (vsBot) {
      showTransition(
        'Gracz 1 ustawił statki!',
        'Gra się rozpoczyna. Zaczyna Gracz 1.',
        () => {
          phase = 'game';
          currentPlayer = 1;
          document.getElementById('player1-board').style.display = 'block';
          document.getElementById('player2-board').style.display = 'block';
          document.getElementById('orientation-btn').style.display = 'none';
          document.getElementById('bot-mode-btn').style.display = 'none';
          renderBoard('player1-board', boards[1], true);
          renderBoard('player2-board', boards[2], false);
          updateStatus('Gracz 1 strzela! Kliknij na planszę przeciwnika.');
        }
      );
    } else {
      showTransition(
        'Gracz 1 ustawił statki!',
        'Przekaż komputer Graczowi 2.',
        () => {
          currentPlayer = 2;
          currentShipIndex = 0;
          document.getElementById('player1-board').style.display = 'none';
          document.getElementById('player2-board').style.display = 'block';
          document.getElementById('orientation-btn').style.display = 'inline-block';
          document.getElementById('randomize-btn').style.display = 'inline-block';
          document.getElementById('bot-mode-btn').style.display = 'inline-block';
          renderBoard('player2-board', boards[2], true);
          updateStatus('Gracz 2: postaw statek o rozmiarze ' + setupQueue[0] + ' (1/' + setupQueue.length + ')');
        }
      );
    }
  } else {
    showTransition(
      'Gracz 2 ustawił statki!',
      'Gra się rozpoczyna. Zaczyna Gracz 1.',
      () => {
        phase = 'game';
        currentPlayer = 1;
        document.getElementById('player1-board').style.display = 'block';
        document.getElementById('player2-board').style.display = 'block';
        document.getElementById('orientation-btn').style.display = 'none';
        document.getElementById('randomize-btn').style.display = 'none';
        document.getElementById('bot-mode-btn').style.display = 'none';
        renderBoard('player1-board', boards[1], true);
        renderBoard('player2-board', boards[2], false);
        updateStatus('Gracz 1 strzela! Kliknij na planszę przeciwnika.');
      }
    );
  }
}

function randomizeCurrentPlayerShips() {
  if (phase !== 'setup') return;
  placeRandomShipsForPlayer(currentPlayer);
  renderBoard('player' + currentPlayer + '-board', boards[currentPlayer], true);

  if (currentPlayer === 1) {
    if (vsBot) {
      showTransition(
        'Gracz 1 ustawił statki!',
        'Gra się rozpoczyna. Zaczyna Gracz 1.',
        () => {
          phase = 'game';
          currentPlayer = 1;
          document.getElementById('player1-board').style.display = 'block';
          document.getElementById('player2-board').style.display = 'block';
          document.getElementById('orientation-btn').style.display = 'none';
          document.getElementById('randomize-btn').style.display = 'none';
          document.getElementById('bot-mode-btn').style.display = 'none';
          renderBoard('player1-board', boards[1], true);
          renderBoard('player2-board', boards[2], false);
          updateStatus('Gracz 1 strzela! Kliknij na planszę przeciwnika.');
        }
      );
    } else {
      showTransition(
        'Gracz 1 ustawił statki!',
        'Przekaż komputer Graczowi 2.',
        () => {
          currentPlayer = 2;
          currentShipIndex = 0;
          document.getElementById('player1-board').style.display = 'none';
          document.getElementById('player2-board').style.display = 'block';
          document.getElementById('orientation-btn').style.display = 'inline-block';
          document.getElementById('randomize-btn').style.display = 'inline-block';
          document.getElementById('bot-mode-btn').style.display = 'inline-block';
          renderBoard('player2-board', boards[2], true);
          updateStatus('Gracz 2: postaw statek o rozmiarze ' + setupQueue[0] + ' (1/' + setupQueue.length + ')');
        }
      );
    }
  } else {
    showTransition(
      'Gracz 2 ustawił statki!',
      'Gra się rozpoczyna. Zaczyna Gracz 1.',
      () => {
        phase = 'game';
        currentPlayer = 1;
        document.getElementById('player1-board').style.display = 'block';
        document.getElementById('player2-board').style.display = 'block';
        document.getElementById('orientation-btn').style.display = 'none';
        document.getElementById('randomize-btn').style.display = 'none';
        document.getElementById('bot-mode-btn').style.display = 'none';
        renderBoard('player1-board', boards[1], true);
        renderBoard('player2-board', boards[2], false);
        updateStatus('Gracz 1 strzela! Kliknij na planszę przeciwnika.');
      }
    );
  }
}

// ── Strzelanie ────────────────────────────────────────────────────────────────
function shoot(boardId, row, col) {
  const enemyId = currentPlayer === 1 ? 2 : 1;
  const expectedBoard = 'player' + enemyId + '-board';
  if (boardId !== expectedBoard) {
    updateStatus('Strzelaj na planszę przeciwnika!');
    return;
  }

  const board = boards[enemyId];
  if (board[row][col] === 2 || board[row][col] === 3) {
    updateStatus('Już tu strzelałeś! Wybierz inne pole.');
    return;
  }

  if (board[row][col] === 1) {
    board[row][col] = 2; // trafienie
    if (currentPlayer === 2 && vsBot && enemyId === 1) botRegisterHit(row, col);

    const ship = ships[enemyId].find(s => s.cells.some(([r, c]) => r === row && c === col));
    if (ship) {
      ship.hits++;
      if (ship.hits === ship.size) {
        // zatopiony – oznacz otoczenie jako pudła
        markSunkSurroundings(board, ship.cells);
        renderBoard(expectedBoard, board, false);
        highlightSunkShip(expectedBoard, ship.cells);
        addShotHistoryEntry(currentPlayer, row, col, true, true);
        if (currentPlayer === 2 && vsBot && enemyId === 1) resetBotState();
        if (ships[enemyId].every(s => s.hits === s.size)) {
          phase = 'end';
          const winner = (vsBot && currentPlayer === 2) ? 'Bot' : 'Gracz ' + currentPlayer;
          showTransition(
            '🏆 ' + winner + ' wygrywa!',
            'Wszystkie statki przeciwnika zostały zatopione.',
            () => {
              document.getElementById('bot-mode-btn').style.display = 'none';
              updateStatus('🏆 ' + winner + ' wygrał!');
            },
            3,
            true
          );
          return;
        }
        updateStatus('💥 Zatopiony! Gracz ' + currentPlayer + ' strzela ponownie.');
        if (currentPlayer === 2 && vsBot) setTimeout(botShoot, 300);
      } else {
        renderBoard(expectedBoard, board, false);
        addShotHistoryEntry(currentPlayer, row, col, true, false);
        updateStatus('🎯 Trafiony! Gracz ' + currentPlayer + ' strzela ponownie.');
        if (currentPlayer === 2 && vsBot) setTimeout(botShoot, 300);
      }
    }
    // trafienie = gracz strzela dalej
  } else {
    board[row][col] = 3; // pudło
    if (currentPlayer === 2 && vsBot && enemyId === 1) botRegisterMiss(row, col);
    renderBoard(expectedBoard, board, false);
    addShotHistoryEntry(currentPlayer, row, col, false, false);
    turnCount++;
    updateTurnCounter();
    const next = enemyId;
    showTransition(
      'Pudło! Zmiana tury.',
      'Przekaż komputer Graczowi ' + next + '.',
      () => {
        currentPlayer = next;
        if (vsBot) {
          renderBoard('player1-board', boards[1], true);
          renderBoard('player2-board', boards[2], false);
        } else {
          renderBoard('player1-board', boards[1], currentPlayer === 1);
          renderBoard('player2-board', boards[2], currentPlayer === 2);
        }
        updateStatus('Gracz ' + currentPlayer + ' strzela!');
        if (currentPlayer === 2 && vsBot) setTimeout(botShoot, 400);
      }
    );
  }
}

// Oznacza pola wokół zatopionego statku jako pudła (aby nie strzelać obok)
function markSunkSurroundings(board, cells) {
  for (const [r, c] of cells) {
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE && board[nr][nc] === 0)
          board[nr][nc] = 3;
      }
  }
}

// ── Renderowanie planszy ──────────────────────────────────────────────────────
function renderBoard(boardId, board, showShips) {
  for (let r = 0; r < BOARD_SIZE; r++)
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = getCell(boardId, r, c);
      if (!cell) continue;
      cell.className = 'cell';
      const v = board[r][c];
      if      (v === 1 && showShips) cell.classList.add('ship');
      else if (v === 2)              cell.classList.add('hit');
      else if (v === 3)              cell.classList.add('miss');
      else                           cell.classList.add('empty');
    }
}

// ── Ekran przejścia z odliczaniem ─────────────────────────────────────────────
function showTransition(title, sub, onDone, countSeconds = 3, forceShow = false) {
  if (vsBot && !forceShow) {
    onDone();
    return;
  }

  document.getElementById('transition-title').textContent = title;
  document.getElementById('transition-sub').textContent   = sub;
  const screen = document.getElementById('transition-screen');
  const cntEl  = document.getElementById('transition-count');
  screen.style.display = 'flex';

  if (countSeconds === 0) {
    cntEl.classList.add('hidden');
  } else {
    cntEl.classList.remove('hidden');
  }

  let n = countSeconds || 3;
  cntEl.textContent = n;

  const iv = setInterval(() => {
    n--;
    cntEl.textContent = n;
    if (n <= 0) {
      clearInterval(iv);
      screen.style.display = 'none';
      onDone();
    }
  }, 1000);
}


// ── Logika bota ───────────────────────────────────────────────────────────────
function getUnshotCells(board) {
  const cells = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] !== 2 && board[r][c] !== 3) cells.push([r, c]);
    }
  }
  return cells;
}

function isCellUnshot(board, row, col) {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE && board[row][col] !== 2 && board[row][col] !== 3;
}

function getAdjacentTargetCells(row, col, board) {
  const candidates = [];
  const directions = [[-1,0],[1,0],[0,-1],[0,1]];
  for (const [dr, dc] of directions) {
    const nr = row + dr;
    const nc = col + dc;
    if (isCellUnshot(board, nr, nc)) candidates.push([nr, nc]);
  }
  return candidates;
}

function getAxisTargetCells(hitCells, board) {
  if (hitCells.length < 2) {
    return getAdjacentTargetCells(hitCells[0][0], hitCells[0][1], board);
  }

  const [[r1,c1], [r2,c2]] = hitCells;
  const axis = r1 === r2 ? 'horizontal' : 'vertical';
  const sorted = [...hitCells].sort((a,b) => axis === 'horizontal' ? a[1] - b[1] : a[0] - b[0]);
  const candidates = [];
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  if (axis === 'horizontal') {
    if (isCellUnshot(board, first[0], first[1] - 1)) candidates.push([first[0], first[1] - 1]);
    if (isCellUnshot(board, last[0], last[1] + 1)) candidates.push([last[0], last[1] + 1]);
  } else {
    if (isCellUnshot(board, first[0] - 1, first[1])) candidates.push([first[0] - 1, first[1]]);
    if (isCellUnshot(board, last[0] + 1, last[1])) candidates.push([last[0] + 1, last[1]]);
  }

  return candidates.length ? candidates : getAdjacentTargetCells(hitCells[0][0], hitCells[0][1], board);
}

function botChooseShot() {
  const board = boards[1];
  if (botState.mode === 'hunt') {
    const options = getUnshotCells(board);
    return options[Math.floor(Math.random() * options.length)];
  }

  if (botState.mode === 'axis' || botState.mode === 'target') {
    const options = botState.targetCells.filter(([r,c]) => isCellUnshot(board, r, c));
    if (options.length) return options[Math.floor(Math.random() * options.length)];
    botState.mode = 'hunt';
    botState.targetCells = [];
    botState.hitCells = [];
    return botChooseShot();
  }

  return null;
}

function botRegisterHit(row, col) {
  botState.hitCells.push([row, col]);
  if (botState.hitCells.length === 1) {
    botState.mode = 'target';
    botState.targetCells = getAdjacentTargetCells(row, col, boards[1]);
  } else {
    botState.mode = 'axis';
    botState.targetCells = getAxisTargetCells(botState.hitCells, boards[1]);
  }
}

function botRegisterMiss(row, col) {
  botState.targetCells = botState.targetCells.filter(([r,c]) => r !== row || c !== col);
  if (botState.mode === 'axis' && botState.targetCells.length === 0 && botState.hitCells.length > 0) {
    botState.mode = 'target';
    botState.targetCells = getAdjacentTargetCells(botState.hitCells[0][0], botState.hitCells[0][1], boards[1]);
  }
}

function resetBotState() {
  botState = { mode: 'hunt', hitCells: [], targetCells: [] };
}

function botShoot() {
  if (phase !== 'game' || currentPlayer !== 2) return;
  const shot = botChooseShot();
  if (!shot) return;
  const [row, col] = shot;
  shoot('player1-board', row, col);
}

// ── Status ────────────────────────────────────────────────────────────────────
function updateStatus(msg) {
  document.getElementById('status').textContent = msg;
}

function updateTurnCounter() {
  document.getElementById('turn-counter').textContent = 'Tura: ' + turnCount;
}

function highlightSunkShip(boardId, cells) {
  cells.forEach(([r, c]) => {
    const cell = getCell(boardId, r, c);
    if (cell) {
      cell.classList.add('sunk');
      setTimeout(() => cell.classList.remove('sunk'), 600);
    }
  });
}

// ── Init ──────────────────────────────────────────────────────────────────────
function initGame() {
  phase = 'setup';
  currentPlayer = 1;
  currentShipIndex = 0;
  currentShipOrientation = 'horizontal';
  boards = {
    1: Array(BOARD_SIZE).fill(null).map(() => Array(BOARD_SIZE).fill(0)),
    2: Array(BOARD_SIZE).fill(null).map(() => Array(BOARD_SIZE).fill(0))
  };
  ships = { 1: [], 2: [] };
  shotHistory = [];
  renderShotHistory();
  turnCount = 0;
  updateTurnCounter();
  setupQueue = buildQueue();
  resetBotState();

  generateBoard('player1-board');
  generateBoard('player2-board');

  if (vsBot) {
    placeRandomShipsForPlayer(2);
  }
  document.getElementById('player1-board').style.display = 'block';
  document.getElementById('player2-board').style.display = 'none';
  document.getElementById('orientation-btn').style.display = 'inline-block';
  document.getElementById('randomize-btn').style.display = 'inline-block';
  document.getElementById('bot-mode-btn').style.display = 'inline-block';

  updateStatus('Gracz 1: postaw statek o rozmiarze ' + setupQueue[0] + ' (1/' + setupQueue.length + ')');
}

// ── Przyciski ─────────────────────────────────────────────────────────────────
document.getElementById('reset-btn').addEventListener('click', initGame);
document.getElementById('randomize-btn').addEventListener('click', randomizeCurrentPlayerShips);
document.getElementById('bot-mode-btn').addEventListener('click', () => {
  vsBot = !vsBot;
  document.getElementById('bot-mode-btn').textContent = vsBot ? 'Tryb: gracz vs bot' : 'Tryb: gracz vs gracz';
  initGame();
});
document.getElementById('orientation-btn').addEventListener('click', () => {
  currentShipOrientation = currentShipOrientation === 'horizontal' ? 'vertical' : 'horizontal';
  document.getElementById('orientation-btn').textContent =
    'Orientacja: ' + (currentShipOrientation === 'horizontal' ? 'pozioma' : 'pionowa');
});

document.getElementById('bot-mode-btn').textContent = 'Tryb: gracz vs gracz';

initGame();
