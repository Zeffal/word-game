class CrosswordGame {
    constructor() {
        this.setupScreen = document.getElementById('setupScreen');
        this.loadingScreen = document.getElementById('loadingScreen');
        this.gameScreen = document.getElementById('gameScreen');
        this.resultScreen = document.getElementById('resultScreen');
        
        this.topicInput = document.getElementById('topicInput');
        this.startGameBtn = document.getElementById('startGameBtn');
        this.newGameBtn = document.getElementById('newGameBtn');
        this.playAgainBtn = document.getElementById('playAgainBtn');
        this.checkAnswersBtn = document.getElementById('checkAnswersBtn');
        
        this.topicDisplay = document.getElementById('topicDisplay');
        this.crosswordGrid = document.getElementById('crosswordGrid');
        this.acrossClues = document.getElementById('acrossClues');
        this.downClues = document.getElementById('downClues');
        this.finalScore = document.getElementById('finalScore');
        this.resultIcon = document.getElementById('resultIcon');
        this.resultTitle = document.getElementById('resultTitle');
        
        this.gameData = null;
        this.totalLetters = 0;
        
        this.initEventListeners();
    }
    
    initEventListeners() {
        this.startGameBtn?.addEventListener('click', () => this.startGame());
        this.newGameBtn?.addEventListener('click', () => this.resetToSetup());
        this.playAgainBtn?.addEventListener('click', () => this.resetToSetup());
        this.checkAnswersBtn?.addEventListener('click', () => this.checkAnswers());
    }
    
    showScreen(screen) {
        [this.setupScreen, this.loadingScreen, this.gameScreen, this.resultScreen].forEach(s => {
            if (s) s.classList.remove('active');
        });
        screen?.classList.add('active');
    }
    
    async startGame() {
        const topic = this.topicInput.value.trim();
        if (!topic) {
            alert('Please enter a topic');
            return;
        }
        
        this.showScreen(this.loadingScreen);
        
        try {
            const response = await fetch('/generate-crossword', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ topic })
            });
            
            const result = await response.json();
            
            if (result.success && result.data) {
                this.initializeGame(result.data, topic);
            } else {
                throw new Error(result.error || 'Failed to generate game');
            }
        } catch (error) {
            console.error('Error starting game:', error);
            alert('Error generating game. The AI might have failed to create a valid grid. Try again!');
            this.resetToSetup();
        }
    }
    
    initializeGame(data, topic) {
        this.gameData = data;
        this.totalLetters = 0;
        this.topicDisplay.textContent = topic;
        this.checkAnswersBtn.style.display = 'inline-block';
        
        this.renderGrid();
        this.renderClues();
        this.showScreen(this.gameScreen);
    }
    
    renderGrid() {
        const { rows, cols, words } = this.gameData;
        
        // Ensure minimum 8x8 size for rendering purposes
        const displayRows = Math.max(rows, 8);
        const displayCols = Math.max(cols, 8);

        this.crosswordGrid.style.gridTemplateColumns = `repeat(${displayCols}, 40px)`;
        this.crosswordGrid.style.gridTemplateRows = `repeat(${displayRows}, 40px)`;
        this.crosswordGrid.innerHTML = '';

        // Create a 2D array representation of the grid
        const gridMap = Array(displayRows).fill(null).map(() => Array(displayCols).fill(null));

        words.forEach(wordObj => {
            let r = wordObj.row;
            let c = wordObj.col;
            const word = wordObj.answer;

            for (let i = 0; i < word.length; i++) {
                // Bounds check in case AI made a math error
                if (r < displayRows && c < displayCols) {
                    if (!gridMap[r][c]) {
                        gridMap[r][c] = { letter: word[i], number: null };
                        this.totalLetters++;
                    }
                    if (i === 0) {
                        gridMap[r][c].number = wordObj.number;
                    }
                }
                if (wordObj.direction === 'across') c++;
                else r++;
            }
        });

        // Render HTML elements based on the 2D array
        for (let r = 0; r < displayRows; r++) {
            for (let c = 0; c < displayCols; c++) {
                const cellData = gridMap[r][c];
                const cellEl = document.createElement('div');
                cellEl.className = 'crossword-cell';

                if (cellData) {
                    cellEl.classList.add('active');
                    
                    if (cellData.number) {
                        const numEl = document.createElement('span');
                        numEl.className = 'cell-number';
                        numEl.textContent = cellData.number;
                        cellEl.appendChild(numEl);
                    }

                    const input = document.createElement('input');
                    input.type = 'text';
                    input.maxLength = 1;
                    input.className = 'cell-input';
                    input.dataset.correct = cellData.letter.toUpperCase();
                    
                    // Auto-focus logic for better UX
                    input.addEventListener('input', function() {
                        this.value = this.value.toUpperCase();
                        // Optional: advanced logic would advance focus to next input
                    });

                    cellEl.appendChild(input);
                } else {
                    cellEl.classList.add('empty');
                }
                this.crosswordGrid.appendChild(cellEl);
            }
        }
    }

    renderClues() {
        this.acrossClues.innerHTML = '';
        this.downClues.innerHTML = '';

        this.gameData.words.forEach(w => {
            const li = document.createElement('li');
            li.innerHTML = `<span class="clue-num">${w.number}.</span> ${w.clue}`;
            if (w.direction === 'across') this.acrossClues.appendChild(li);
            else this.downClues.appendChild(li);
        });
    }
    
    checkAnswers() {
        const inputs = this.crosswordGrid.querySelectorAll('.cell-input');
        let correctCount = 0;

        inputs.forEach(input => {
            const isCorrect = input.value.toUpperCase() === input.dataset.correct;
            
            input.classList.remove('correct', 'incorrect');
            input.disabled = true;

            if (isCorrect) {
                input.classList.add('correct');
                correctCount++;
            } else {
                if(input.value.trim() !== '') input.classList.add('incorrect');
                // Show the correct letter in red if they got it wrong or missed it
                input.value = input.dataset.correct; 
                if(!isCorrect) input.style.color = '#dc3545';
            }
        });

        this.checkAnswersBtn.style.display = 'none';
        setTimeout(() => this.showResults(correctCount), 1500);
    }
    
    showResults(correct) {
        this.finalScore.textContent = `${correct} / ${this.totalLetters}`;
        
        if (correct === this.totalLetters) {
            this.resultIcon.textContent = '🏆';
            this.resultTitle.textContent = 'Perfect!';
        } else if (correct > this.totalLetters / 2) {
            this.resultIcon.textContent = '👍';
            this.resultTitle.textContent = 'Good Job!';
        } else {
            this.resultIcon.textContent = '📚';
            this.resultTitle.textContent = 'Keep Practicing!';
        }
        
        this.showScreen(this.resultScreen);
    }
    
    resetToSetup() {
        this.gameData = null;
        this.showScreen(this.setupScreen);
    }
}

const game = new CrosswordGame();