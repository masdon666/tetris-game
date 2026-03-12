const canvas = document.getElementById('tetris');
const context = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-piece');
const nextContext = nextCanvas.getContext('2d');
const holdCanvas = document.getElementById('hold-piece');
const holdContext = holdCanvas.getContext('2d');

const BLOCK_SIZE = 30;
const ROWS = 20;
const COLS = 10;

context.scale(BLOCK_SIZE, BLOCK_SIZE);
nextContext.scale(BLOCK_SIZE, BLOCK_SIZE);
holdContext.scale(BLOCK_SIZE, BLOCK_SIZE);

// Colors for tetrominoes based on modern palette
const COLORS = [
    null,
    '#38bdf8', // I - light blue
    '#3b82f6', // J - blue
    '#f97316', // L - orange
    '#fbbf24', // O - yellow
    '#4ade80', // S - green
    '#a855f7', // T - purple
    '#ef4444'  // Z - red
];

// Tetromino matrices
const PIECES = [
    [],
    [
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
    ], // I
    [
        [2, 0, 0],
        [2, 2, 2],
        [0, 0, 0]
    ], // J
    [
        [0, 0, 3],
        [3, 3, 3],
        [0, 0, 0]
    ], // L
    [
        [4, 4],
        [4, 4]
    ], // O
    [
        [0, 5, 5],
        [5, 5, 0],
        [0, 0, 0]
    ], // S
    [
        [0, 6, 0],
        [6, 6, 6],
        [0, 0, 0]
    ], // T
    [
        [7, 7, 0],
        [0, 7, 7],
        [0, 0, 0]
    ]  // Z
];

let board = createMatrix(COLS, ROWS);
let score = 0;
let level = 1;
let lines = 0;
let combo = -1; // -1 means no lines cleared yet. 0 is 1st line clear (no bonus). 1 is 2nd consecutive clear.

let dropCounter = 0;
let dropInterval = 1000;
let lockCounter = 0;
const LOCK_DELAY_LIMIT = 500; // 500ms grace period on the floor
let lastTime = 0;
let animationId = null;

let isGameOver = false;
let gameStarted = false;

// Custom input handling (DAS and ARR)
let sensitivity = 5;
let dasDelay = 200; // Delay before repeating starts
let arrDelay = 50;  // Repeat rate

const keyState = {
    left: { active: false, time: 0 },
    right: { active: false, time: 0 },
    down: { active: false, time: 0 }
};

const player = {
    pos: {x: 0, y: 0},
    matrix: null,
    next: null,
    hold: null,
    canHold: true // Can only hold once per drop
};

// Handle slider changes
document.getElementById('sensitivity').addEventListener('input', (e) => {
    sensitivity = parseInt(e.target.value);
    // sensitivity 1 -> slow, 10 -> fast
    // DAS: map 1-10 to 300ms - 100ms
    dasDelay = 300 - (sensitivity - 1) * 22;
    // ARR: map 1-10 to 100ms - 20ms
    arrDelay = 100 - (sensitivity - 1) * 8.8;
});
// Initialize initial values
document.getElementById('sensitivity').dispatchEvent(new Event('input'));

function createMatrix(w, h) {
    const matrix = [];
    while (h--) {
        matrix.push(new Array(w).fill(0));
    }
    return matrix;
}

function collide(board, player) {
    const m = player.matrix;
    const o = player.pos;
    for (let y = 0; y < m.length; ++y) {
        for (let x = 0; x < m[y].length; ++x) {
            if (m[y][x] !== 0 &&
               (board[y + o.y] && board[y + o.y][x + o.x]) !== 0) {
                return true;
            }
        }
    }
    return false;
}

function merge(board, player) {
    player.matrix.forEach((row, y) => {
        row.forEach((value, x) => {
            if (value !== 0) {
                board[y + player.pos.y][x + player.pos.x] = value;
            }
        });
    });
}

function drawBlock(ctx, x, y, colorCode) {
    ctx.fillStyle = COLORS[colorCode];
    ctx.fillRect(x, y, 1, 1);
    
    // Add shine effect (top and left)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.fillRect(x, y, 1, 0.1);
    ctx.fillRect(x, y, 0.1, 1);
    
    // Add shadow effect (bottom and right)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fillRect(x, y + 0.9, 1, 0.1);
    ctx.fillRect(x + 0.9, y, 0.1, 1);
    
    // Inner border for style
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.05;
    ctx.strokeRect(x, y, 1, 1);
}

function drawMatrix(matrix, offset, ctx, alpha = 1) {
    matrix.forEach((row, y) => {
        row.forEach((value, x) => {
            if (value !== 0) {
                // Determine color, apply alpha for ghost piece
                const baseColor = COLORS[value];
                ctx.globalAlpha = alpha;
                drawBlock(ctx, x + offset.x, y + offset.y, value);
                ctx.globalAlpha = 1.0; // Reset alpha
            }
        });
    });
}

function drawNext() {
    // Clear next canvas
    nextContext.fillStyle = 'transparent';
    nextContext.clearRect(0, 0, nextCanvas.width / BLOCK_SIZE, nextCanvas.height / BLOCK_SIZE);
    
    if (player.next) {
        // Center the piece
        const displayMatrix = player.next;
        let pWidth = displayMatrix[0].length;
        let pHeight = displayMatrix.length;
        
        // Handle bounding box of piece for better centering
        // Just approx is fine here
        const offsetX = (4 - pWidth) / 2;
        const offsetY = (4 - pHeight) / 2;
        
        drawMatrix(displayMatrix, {x: offsetX, y: offsetY}, nextContext);
    }
}

function drawHold() {
    holdContext.fillStyle = 'transparent';
    holdContext.clearRect(0, 0, holdCanvas.width / BLOCK_SIZE, holdCanvas.height / BLOCK_SIZE);
    
    if (player.hold) {
        const displayMatrix = player.hold;
        let pWidth = displayMatrix[0].length;
        let pHeight = displayMatrix.length;
        
        const offsetX = (4 - pWidth) / 2;
        const offsetY = (4 - pHeight) / 2;
        
        drawMatrix(displayMatrix, {x: offsetX, y: offsetY}, holdContext);
    }
}

function drawBoardGrid() {
    context.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    context.lineWidth = 0.05;
    for (let c = 0; c < COLS; c++) {
        for (let r = 0; r < ROWS; r++) {
            context.strokeRect(c, r, 1, 1);
        }
    }
}

function drawGhost() {
    if (!player.matrix) return;
    
    // Create a copy of the player to simulate dropping
    const ghost = {
        matrix: player.matrix,
        pos: { x: player.pos.x, y: player.pos.y }
    };
    
    // Drop the ghost as far down as possible
    while (!collide(board, ghost)) {
        ghost.pos.y++;
    }
    ghost.pos.y--; // Move back up one step to valid position
    
    // Only draw ghost if it's lower than current player piece
    if (ghost.pos.y > player.pos.y) {
        drawMatrix(ghost.matrix, ghost.pos, context, 0.2); // Draw with 0.2 opacity
    }
}

function draw() {
    // Clear board
    context.fillStyle = '#0f172a'; // slightly lighter than pure black to match theme
    context.fillRect(0, 0, canvas.width / BLOCK_SIZE, canvas.height / BLOCK_SIZE);
    
    drawBoardGrid();
    drawMatrix(board, {x: 0, y: 0}, context);
    drawGhost();
    if (player.matrix) {
        drawMatrix(player.matrix, player.pos, context);
    }
}

function triggerLockEffect() {
    const gameContainer = document.querySelector('.center-panel');
    gameContainer.classList.add('shake');
    setTimeout(() => {
        gameContainer.classList.remove('shake');
    }, 150);
}

function playerDrop() {
    player.pos.y++;
    if (collide(board, player)) {
        player.pos.y--;
        // Don't merge instantly, wait for lock delay
        lockCounter += 1000/60; // rough approximation per frame if this was called from hard drop, but we track lockCounter in update() now.
        // For auto drop, actual locking is handled in update()
    } else {
        // If it moved down successfully, reset lock counter
        lockCounter = 0;
    }
    dropCounter = 0;
}

function playerMove(offset) {
    player.pos.x += offset;
    if (collide(board, player)) {
        player.pos.x -= offset;
    } else {
        // Reset lock delay if piece was successfully moved
        lockCounter = 0;
    }
}

function rotate(matrix, dir) {
    // Transpose
    for (let y = 0; y < matrix.length; ++y) {
        for (let x = 0; x < y; ++x) {
            [matrix[x][y], matrix[y][x]] = [matrix[y][x], matrix[x][y]];
        }
    }
    // Reverse rows
    if (dir > 0) {
        matrix.forEach(row => row.reverse());
    } else {
        matrix.reverse();
    }
    lockCounter = 0; // Reset lock delay on rotation
}

function playerRotate(dir) {
    const pos = player.pos.x;
    let offset = 1;
    rotate(player.matrix, dir);
    while (collide(board, player)) {
        player.pos.x += offset;
        offset = -(offset + (offset > 0 ? 1 : -1));
        if (offset > player.matrix[0].length) {
            rotate(player.matrix, -dir); // Undo rotation if it doesn't fit
            player.pos.x = pos;
            return;
        }
    }
}

function playerHardDrop() {
    while (!collide(board, player)) {
        player.pos.y++;
    }
    player.pos.y--;
    merge(board, player);
    triggerLockEffect();
    playerReset();
    boardSweep();
    updateScore();
    dropCounter = 0;
}

function getRandomPiece() {
    // Bag system can be implemented here, using simple random for now
    const typeId = Math.floor(Math.random() * 7) + 1;
    return PIECES[typeId];
}

function createPiece() {
    return getRandomPiece().map(row => [...row]);
}

function playerReset() {
    if (!player.next) {
        player.next = createPiece();
    }
    player.matrix = player.next;
    player.next = createPiece();
    player.pos.y = 0;
    player.pos.x = Math.floor(COLS / 2) - Math.floor(player.matrix[0].length / 2);
    player.canHold = true;
    
    // Fix: Reset drop counter fully when a new piece spawns so it doesn't instantly drop
    dropCounter = 0;
    lockCounter = 0;
    
    drawNext();

    if (collide(board, player)) {
        gameOver();
    }
}

function playerHold() {
    if (!player.canHold) return;
    
    if (player.hold === null) {
        player.hold = player.matrix;
        playerReset();
    } else {
        const temp = player.matrix;
        player.matrix = player.hold;
        player.hold = temp;
        
        // Reset position to top
        player.pos.y = 0;
        player.pos.x = Math.floor(COLS / 2) - Math.floor(player.matrix[0].length / 2);
    }
    
    player.canHold = false;
    dropCounter = 0;
    drawHold();
    
    // Safety check just in case swapping places it inside existing blocks
    if (collide(board, player)) {
        player.pos.y--; // bump it up
    }
}

function boardSweep() {
    let rowCount = 0;
    outer: for (let y = board.length - 1; y >= 0; --y) {
        for (let x = 0; x < board[y].length; ++x) {
            if (board[y][x] === 0) {
                continue outer;
            }
        }

        const row = board.splice(y, 1)[0].fill(0);
        board.unshift(row);
        ++y;
        rowCount++;
    }

    if (rowCount > 0) {
        combo++;
        const lineScores = [0, 40, 100, 300, 1200];
        // Score calculation: Base line score + (Combo bonus: 50 * combo * level)
        const comboBonus = combo > 0 ? (50 * combo * level) : 0;
        score += (lineScores[rowCount] * level) + comboBonus;
        lines += rowCount;
        
        level = Math.floor(lines / 10) + 1;
        dropInterval = Math.max(100, 1000 - (level - 1) * 80);
        showComboEffect();
    } else {
        // Reset combo if piece dropped but didn't clear lines
        combo = -1;
        updateComboUI();
    }
}

function showComboEffect() {
    updateComboUI();
    if (combo > 0) {
        const comboElement = document.getElementById('combo');
        comboElement.classList.add('combo-pop');
        setTimeout(() => {
            comboElement.classList.remove('combo-pop');
        }, 150);
    }
}

function updateComboUI() {
    const comboContainer = document.getElementById('combo-container');
    const comboElement = document.getElementById('combo');
    
    if (combo > 0) {
        comboContainer.classList.remove('hidden-combo');
        comboElement.innerText = combo + 'x';
    } else {
        comboContainer.classList.add('hidden-combo');
    }
}

function updateScore() {
    document.getElementById('score').innerText = score;
    document.getElementById('level').innerText = level;
    document.getElementById('lines').innerText = lines;
}

function gameOver() {
    isGameOver = true;
    gameStarted = false;
    cancelAnimationFrame(animationId);
    document.getElementById('final-score').innerText = score;
    document.getElementById('game-over').classList.remove('hidden');
}

function startGame() {
    board = createMatrix(COLS, ROWS);
    score = 0;
    level = 1;
    lines = 0;
    combo = -1;
    dropInterval = 1000;
    
    isGameOver = false;
    gameStarted = true;
    
    document.getElementById('start-screen').classList.add('hidden');
    document.getElementById('game-over').classList.add('hidden');
    
    updateScore();
    player.next = null;
    player.hold = null;
    player.canHold = true;
    drawHold();
    playerReset();
    
    lastTime = 0;
    dropCounter = 0;
    
    if (animationId) {
        cancelAnimationFrame(animationId);
    }
    update();
}

function update(time = 0) {
    if (isGameOver || !gameStarted) return;
    
    const deltaTime = time - lastTime;
    lastTime = time;
    
    // Auto drop gravity
    dropCounter += deltaTime;
    if (dropCounter > dropInterval) {
        playerDrop();
    }
    
    // Check for locking
    player.pos.y++;
    const isTouchingFloor = collide(board, player);
    player.pos.y--;
    
    if (isTouchingFloor) {
        lockCounter += deltaTime;
        if (lockCounter > LOCK_DELAY_LIMIT) {
            merge(board, player);
            triggerLockEffect();
            playerReset();
            boardSweep();
            updateScore();
            lockCounter = 0;
            dropCounter = 0;
        }
    } else {
        lockCounter = 0; // Only reset if completely falling, handled mostly in moves
    }
    
    // Handle custom input repeat rate
    ['left', 'right', 'down'].forEach(dir => {
        if (keyState[dir].active) {
            keyState[dir].time += deltaTime;
            if (keyState[dir].time > dasDelay) {
                while (keyState[dir].time > dasDelay + arrDelay) {
                    keyState[dir].time -= arrDelay;
                    if (dir === 'left') playerMove(-1);
                    if (dir === 'right') playerMove(1);
                    if (dir === 'down') playerDrop();
                }
            }
        }
    });
    
    draw();
    animationId = requestAnimationFrame(update);
}

document.addEventListener('keydown', event => {
    if (isGameOver || !gameStarted) return;
    
    // Prevent default scrolling for game keys
    if ([32, 37, 38, 39, 40].includes(event.keyCode)) {
        event.preventDefault();
    }
    
    switch(event.keyCode) {
        case 37: // Left arrow
            if (!keyState.left.active) {
                keyState.left.active = true;
                keyState.left.time = 0;
                playerMove(-1);
            }
            break;
        case 39: // Right arrow
            if (!keyState.right.active) {
                keyState.right.active = true;
                keyState.right.time = 0;
                playerMove(1);
            }
            break;
        case 40: // Down arrow
            if (!keyState.down.active) {
                keyState.down.active = true;
                keyState.down.time = 0;
                playerDrop();
            }
            break;
        case 38: // Up arrow (Not held down usually, just single press)
            playerRotate(1);
            break;
        case 32: // Space (Hard drop)
            playerHardDrop();
            break;
        case 67: // Key C
            playerHold();
            break;
    }
});

document.addEventListener('keyup', event => {
    switch(event.keyCode) {
        case 37: keyState.left.active = false; break;
        case 39: keyState.right.active = false; break;
        case 40: keyState.down.active = false; break;
    }
});

document.getElementById('start-btn').addEventListener('click', startGame);
document.getElementById('restart-btn').addEventListener('click', startGame);

// Draw initial empty grid before start
draw();
