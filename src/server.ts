import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import cors from 'cors';
import { OpenAI } from 'openai';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

app.use(cors());
app.use(express.static(path.join(__dirname, '../public')));
app.use(express.json());

// --- CROSSWORD LAYOUT ALGORITHM ---
interface PlacedWord {
    answer: string;
    clue: string;
    row: number;
    col: number;
    direction: 'across' | 'down';
    number?: number;
}

function generateCrosswordGrid(words: {answer: string, clue: string}[]): {rows: number, cols: number, words: PlacedWord[]} | null {
    if (!words || words.length === 0) return null;
    
    const boardSize = 40;
    const board = Array(boardSize).fill(null).map(() => Array(boardSize).fill(' '));
    const placed: PlacedWord[] = [];

    // Sort words by length descending to place larger words first
    words.sort((a, b) => b.answer.length - a.answer.length);

    function canPlace(word: string, row: number, col: number, dir: 'across'|'down') {
        if (dir === 'across') {
            if (col + word.length > boardSize) return false;
            for (let i = 0; i < word.length; i++) {
                const r = row, c = col + i;
                if (board[r][c] !== ' ' && board[r][c] !== word[i]) return false; // Collision
                if (board[r][c] === ' ') {
                    if (r > 0 && board[r-1][c] !== ' ') return false; // No adjacent parallel words
                    if (r < boardSize - 1 && board[r+1][c] !== ' ') return false;
                }
            }
            if (col > 0 && board[row][col-1] !== ' ') return false; // End caps
            if (col + word.length < boardSize && board[row][col+word.length] !== ' ') return false;
        } else {
            if (row + word.length > boardSize) return false;
            for (let i = 0; i < word.length; i++) {
                const r = row + i, c = col;
                if (board[r][c] !== ' ' && board[r][c] !== word[i]) return false; // Collision
                if (board[r][c] === ' ') {
                    if (c > 0 && board[r][c-1] !== ' ') return false; // No adjacent parallel words
                    if (c < boardSize - 1 && board[r][c+1] !== ' ') return false;
                }
            }
            if (row > 0 && board[row-1][col] !== ' ') return false; // End caps
            if (row + word.length < boardSize && board[row+word.length][col] !== ' ') return false;
        }
        return true;
    }

    function place(wordObj: {answer: string, clue: string}, row: number, col: number, dir: 'across'|'down') {
        const word = wordObj.answer;
        for (let i = 0; i < word.length; i++) {
            if (dir === 'across') board[row][col+i] = word[i];
            else board[row+i][col] = word[i];
        }
        placed.push({ ...wordObj, row, col, direction: dir });
    }

    // 1. Place the first word centrally
    place(words[0], 20, 20, 'across');

    // 2. Iterate and attach remaining words
    for (let i = 1; i < words.length; i++) {
        const wordObj = words[i];
        const word = wordObj.answer;
        let bestPlacement = null;

        for (let p of placed) {
            const pWord = p.answer;
            for (let j = 0; j < word.length; j++) {
                for (let k = 0; k < pWord.length; k++) {
                    if (word[j] === pWord[k]) { // Found matching letter
                        const dir = p.direction === 'across' ? 'down' : 'across';
                        const r = p.direction === 'across' ? p.row - j : p.row + k;
                        const c = p.direction === 'across' ? p.col + k : p.col - j;
                        
                        if (canPlace(word, r, c, dir)) {
                            bestPlacement = { r, c, dir };
                            break; 
                        }
                    }
                }
                if (bestPlacement) break;
            }
            if (bestPlacement) break;
        }

        if (bestPlacement) {
            // Update line 108 to this:
            place(wordObj, bestPlacement.r, bestPlacement.c, bestPlacement.dir as 'across' | 'down');
        }
    }

    // 3. Crop empty space and set zero-index coordinates
    let minR = boardSize, maxR = 0, minC = boardSize, maxC = 0;
    placed.forEach(p => {
        minR = Math.min(minR, p.row);
        maxR = Math.max(maxR, p.direction === 'down' ? p.row + p.answer.length - 1 : p.row);
        minC = Math.min(minC, p.col);
        maxC = Math.max(maxC, p.direction === 'across' ? p.col + p.answer.length - 1 : p.col);
    });

    const finalPlaced = placed.map(p => ({
        ...p,
        row: p.row - minR,
        col: p.col - minC
    }));

    // 4. Assign standard Crossword numbers (top-left to bottom-right)
    finalPlaced.sort((a, b) => {
        if (a.row !== b.row) return a.row - b.row;
        return a.col - b.col;
    });

    let currentNum = 1;
    finalPlaced.forEach(p => {
        const existing = finalPlaced.find(x => x !== p && x.row === p.row && x.col === p.col && x.number);
        if (existing) {
            p.number = existing.number; // Share number if starting in same cell
        } else {
            p.number = currentNum++;
        }
    });

    return {
        rows: maxR - minR + 1,
        cols: maxC - minC + 1,
        words: finalPlaced
    };
}
// ------------------------------------


app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

app.post('/generate-crossword', async (req, res) => {
  try {
    const { topic } = req.body;
    
    if (!topic) {
      return res.status(400).json({ error: 'Topic is required' });
    }

    console.log(`Asking AI for words about: "${topic}"`);

    // Notice we ONLY ask the AI for the raw data now, no spatial math.
    const prompt = `Generate 10 unique words and clues related to the topic: "${topic}".
    Return a JSON object with this exact structure:
    {
      "words": [
        { "answer": "PLANET", "clue": "A large body orbiting a star" },
        { "answer": "MARS", "clue": "The red planet" }
      ]
    }
    RULES:
    1. "answer" must be single words in ALL UPPERCASE.
    2. No spaces, no hyphens, no punctuation in the answers.
    3. Keep words between 3 and 10 letters long.`;

    const response = await openai.chat.completions.create({
      model: 'gpt-5.4-nano', // gpt-4o-mini is perfectly fine for just generating words
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    });

    const resultString = response.choices[0].message.content;
    if (!resultString) throw new Error("OpenAI returned empty content.");

    const aiData = JSON.parse(resultString);
    
    // Pass the AI's words to our mathematical layout algorithm
    const gameData = generateCrosswordGrid(aiData.words);

    if (!gameData || gameData.words.length < 3) {
      throw new Error("Could not intersect enough words to make a valid puzzle.");
    }

    res.json({
      success: true,
      data: gameData
    });

  } catch (error: any) {
    console.error('Error generating crossword:', error);
    res.status(500).json({
      error: 'Failed to generate crossword content',
      details: error.message
    });
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.listen(PORT, () => {
  console.log(`🧩 Crossword Server running on http://localhost:${PORT}`);
});