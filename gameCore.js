// gameCore.js (ゲームの中核ロジック)

import { getGameState, saveHighScore } from './deckManager.js';
import { getCardData } from './cards.js';
import { updateDisplay, renderDiceFormula, renderHand, finalizeDieDisplay, showGameEndOverlay } from './uiRenderer.js';

// --- ゲーム状態の定義 ---
const NUM_DICE = 5;
const MAX_DIE_VALUE = 9;

export let gameData = {
    // dice: { rolledValue: 0-9, valueModifiers: [], finalValue: 0 }
    dice: [],
    // operators: { op: '+', opModifiers: [] }
    operators: [],
    // usedCardsLog: { cardId: 'id', targetType: 'Die'/'Operator'/'None', targetIndex: 0-4, handIndex: 0-4 }
    usedCardsLog: [],
    phase: 'CARD_USE',
    currentScore: 0,
    finalFormula: '', // 👈 1. 最終計算式を保持 (NEW)
    // 👈 1. グループ化の範囲を保持 ({ start: DieIndex, end: DieIndex }) (NEW)
    // 例: D[i] O[i] D[i+1] をグループ化する場合、{ start: i, end: i + 1 } を格納
    groupingRanges: [], 
};

// --- ゲーム初期化 ---

/**
 * ゲーム状態をリセットし、ダイスと演算子を初期化する
 */
export function resetGame() {
    gameData.dice = [];
    gameData.operators = [];
    gameData.usedCardsLog = [];
    gameData.phase = 'CARD_USE'; 
    gameData.currentScore = 0;
    gameData.finalFormula = ''; // 👈 2. リセット
    gameData.groupingRanges = []; // 👈 2. リセット

    // ダイスの初期化
    for (let i = 0; i < NUM_DICE; i++) {
        gameData.dice.push({
            rolledValue: 0,
            valueModifiers: [],
            finalValue: 0
        });

        // オペレーターの初期化
        if (i < NUM_DICE - 1) {
            gameData.operators.push({
                op: '+',
                opModifiers: [],
            });
        }
    }

    // ... (既存のUI更新ロジック)
    const gameState = getGameState();
    gameState.currentDeck.forEach(c => c.used = false);
    renderDiceFormula(gameData);
    updateDisplay();
    renderHand(gameState.currentDeck);
    document.getElementById('game-end-overlay').classList.add('hidden');
}


// --- カード使用ロジック ---

/**
 * カードを使用し、効果をログに記録
 * @param {string} cardId - 使用するカードのID
 * @param {number|null} targetIndex - ターゲットスロットのインデックス (Die: 0-4, Op: 0-3)
 * @param {number} handIndex - deckManager.currentDeck内のインデックス
 */
export function useCard(cardId, targetIndex, handIndex) {
    if (gameData.phase !== 'CARD_USE') return false;

    const cardData = getCardData(cardId);
    if (!cardData) return false;

    const cardTarget = cardData.target;
    const cardEffect = cardData.effect;
    
    // 3. 'group_die' カードのロジックをここに直接実装
    if (cardEffect.type === 'group_die' && cardTarget === 'Die') {
        const index = targetIndex; 

        // 括弧は (D[i] O[i] D[i+1]) の形とし、最後のダイス (インデックス 4) は不可
        if (index !== null && index >= 0 && index < NUM_DICE - 1) { 
            const newGroup = { start: index, end: index + 1 };
            
            // 重複チェック
            if (!gameData.groupingRanges.some(g => g.start === newGroup.start && g.end === newGroup.end)) {
                 gameData.groupingRanges.push(newGroup);
            } else {
                return false; // すでにグループ化されている
            }
        } else {
            return false; // 無効なターゲット
        }
    }
    // 👈 'group_die'以外のカードは、以下の既存のapplyLoggedCardEffectsで処理

    // カードをログに追加し、UI上で「使用済み」としてマーク
    const usedCard = {
        cardId: cardId,
        targetType: cardTarget,
        targetIndex: targetIndex
    };
    gameData.usedCardsLog.push(usedCard);

    // deckManagerの状態も更新
    const gameState = getGameState();
    gameState.currentDeck[handIndex].used = true;

    applyLoggedCardEffects(usedCard);
    renderDiceFormula(gameData); 

    // ... (既存のUI更新・ボタン制御ロジック)
    renderHand(gameState.currentDeck);
    const allUsed = gameState.currentDeck.every(c => c.used);
    document.getElementById('roll-dice-button').disabled = !allUsed;
    document.getElementById('reset-turn-button').disabled = false;

    return true;
}

/**
 * ログに記録されたカード効果をデータ構造に適用
 * ※ group_die の効果は useCard で既に groupingRanges に記録されているため、ここでは何もせずダイスにダミー記録
 */
function applyLoggedCardEffects(usedCard) {
    const card = getCardData(usedCard.cardId);

    if (card.type === 'Value') {
        if (card.target === 'Die') {
            gameData.dice[usedCard.targetIndex].valueModifiers.push(card.effect);
        } else if (card.target === 'None') {
            gameData.dice.forEach(die => die.valueModifiers.push(card.effect));
        }
    } else if (card.type === 'Operator' && card.target === 'Operator') {
        gameData.operators[usedCard.targetIndex].op = card.effect.value; 
    } else if (card.type === 'Formula') { 
        if (card.target === 'Operator') {
            gameData.operators[usedCard.targetIndex].opModifiers.push(card.effect); 
        } else if (card.target === 'Die') {
            // group_die は既に useCard で groupingRanges に記録済み。ここでは計算ロジック用にmodを記録
            // group_die の効果を計算ロジックで利用するために valueModifiers にも記録を残す
            gameData.dice[usedCard.targetIndex].valueModifiers.push(card.effect); 
        }
    }
}

// 4. (NEW) 最終計算式文字列を生成する関数
/**
 * 最終的なダイスと演算子の値、グループ化情報から計算式文字列を生成し、gameData.finalFormulaに保存する
 */
function setFinalFormulaExpression() {
    // finalValueと最終的な演算子を取得
    const terms = gameData.dice.map(d => d.finalValue);
    const ops = gameData.operators.map(o => o.op);
    let formula = '';
    const NUM_TERMS = terms.length;

    // グループ化の開始/終了をチェックするヘルパー関数
    function isGroupStart(dieIndex) {
        return gameData.groupingRanges.some(g => g.start === dieIndex);
    }
    function isGroupEnd(dieIndex) {
        return gameData.groupingRanges.some(g => g.end === dieIndex);
    }

    for (let i = 0; i < NUM_TERMS; i++) {
        // 1. Group Start (ダイスの前に '(' を挿入)
        if (isGroupStart(i)) {
            formula += '(';
        }

        // 2. Die Value
        formula += terms[i];

        // 3. Group End (ダイスの後に ')' を挿入)
        if (isGroupEnd(i)) {
            formula += ')';
        }

        // 4. Operator (最後のダイスでなければ挿入)
        if (i < NUM_TERMS - 1) {
            formula += ` ${ops[i]} `;
        }
    }
    gameData.finalFormula = formula;
}


// --- ダイスロールとスコア計算ロジック ---

/**
 * 最終ダイスロールを実行し、スコアを計算
 */
export async function finalizeRollAndCalculate() {
    // ... (既存のロール準備、ダイスロール、アニメーションロジック)
    gameData.phase = 'ROLLING';
    document.getElementById('game-phase').textContent = 'ダイスロール中...';
    document.getElementById('roll-dice-button').disabled = true;
    document.getElementById('reset-turn-button').disabled = true;

    // 2. ダイスロール (0-9)
    gameData.dice.forEach(die => {
        die.rolledValue = Math.floor(Math.random() * 10); // 0から9
    });

    renderDiceFormula(gameData, false);

    // 4. ダイス値の最終確定 (Valueカードの効果適用)
    finalizeDiceValues();

    // 5. ダイスを左から順番に停止させる
    const stopDuration = 500; 
    for (let i = 0; i < gameData.dice.length; i++) {
        await new Promise(resolve => setTimeout(resolve, stopDuration));
        finalizeDieDisplay(i, gameData.dice[i].finalValue);
    }
    renderDiceFormula(gameData, true);

    // 6. スワップ効果の適用 (Formulaカードの効果適用) - 最終値が確定した後に適用
    // applyFormulaModifiers(); 

    // 7. 計算式文字列の生成 (NEW)
    setFinalFormulaExpression();

    // 8. スコアの計算 (既存の calculateScore)
    calculateScore();

    // 9. ゲーム終了処理とUI更新
    gameData.phase = 'RESULT';
    document.getElementById('game-phase').textContent = '結果確定！';
    updateDisplay();

    const gameState = getGameState();
    saveHighScore(gameData.currentScore);

    // 10. ゲーム終了画面表示
    showGameEndOverlay(gameData.currentScore, gameState.highScore);
}

/**
 * Valueカードの効果を適用してダイスの最終値を確定
 */
function finalizeDiceValues() {
    // ... (変更なし)
    gameData.dice.forEach(die => {
        let value = die.rolledValue;

        const invertMod = die.valueModifiers.find(mod => mod.type === 'invert');
        if (invertMod) {
            value = MAX_DIE_VALUE - value; 
        }

        die.valueModifiers.forEach(mod => {
            if (mod.type === 'set') {
                value = mod.value; 
            } else if (mod.type === 'add') {
                value += mod.value; 
            }
        });

        die.finalValue = Math.min(Math.max(0, value), MAX_DIE_VALUE);
    });
}

/**
 * Formulaカードの効果（スワップ）を適用
 */
function applyFormulaModifiers() {
    // ... (変更なし)
    gameData.operators.forEach((opEntry, opIndex) => {
        if (opEntry.opModifiers.some(mod => mod.type === 'swap')) {
            const die1Index = opIndex;
            const die2Index = opIndex + 1;

            const tempValue = gameData.dice[die1Index].finalValue;
            gameData.dice[die1Index].finalValue = gameData.dice[die2Index].finalValue;
            gameData.dice[die2Index].finalValue = tempValue;
        }
    });
}


/**
 * 最終的な計算式でスコアを計算
 * 🌟 演算子優先順位（乗算 > 加算）で計算する
 * ※ グループ化の計算ロジックは既存のコードを利用し、変更なし
 */
function calculateScore() {
    // ... (変更なし)
    const finalTerms = [];
    const operators = [];

    gameData.dice.forEach(die => finalTerms.push(die.finalValue));
    gameData.operators.forEach(op => operators.push(op.op));

    // 1. グループ化の適用 (括弧を処理)
    let groupedCalculation = [];
    const isGrouped = new Array(operators.length).fill(false); 

    // group_op: 演算子を挟むダイスをグループ化
    gameData.operators.forEach((opEntry, opIndex) => {
        if (opEntry.opModifiers.some(mod => mod.type === 'group_op')) {
            isGrouped[opIndex] = true;
        }
    });

    // group_die: ダイスを挟む演算子をグループ化
    gameData.dice.forEach((dieEntry, dieIndex) => {
        if (dieIndex === 0 || dieIndex === gameData.dice.length - 1) return;

        if (dieEntry.valueModifiers.some(mod => mod.type === 'group_die')) {
            isGrouped[dieIndex - 1] = true; 
            isGrouped[dieIndex] = true;     
        }
    });


    // 2. グループ化された部分の計算を先に実行
    let tempTerms = [...finalTerms];
    let tempOps = [...operators];
    const originalLength = tempOps.length;

    for (let i = originalLength - 1; i >= 0; i--) {
        if (isGrouped[i]) {
            if (tempOps[i] === 'x') {
                const result = tempTerms[i] * tempTerms[i + 1];
                tempTerms.splice(i + 1, 1);
                tempTerms[i] = result;
                tempOps.splice(i, 1);
            } else { 
                const result = tempTerms[i] + tempTerms[i + 1];
                tempTerms.splice(i + 1, 1);
                tempTerms[i] = result;
                tempOps.splice(i, 1);
            }
        }
    }


    // 3. 残りの乗算の実行
    for (let i = tempOps.length - 1; i >= 0; i--) {
        if (tempOps[i] === 'x') {
            const result = tempTerms[i] * tempTerms[i + 1];
            tempTerms.splice(i + 1, 1);
            tempTerms[i] = result;
            tempOps.splice(i, 1);
        }
    }

    // 4. 残りの加算の実行
    let finalScore = tempTerms[0] !== undefined ? tempTerms[0] : 0;

    for (let i = 0; i < tempOps.length; i++) {
        finalScore += tempTerms[i + 1];
    }

    gameData.currentScore = finalScore;
}

/**
 * カード使用をリセットし、ダイス・オペレーターへの効果を取り消す
 */
export function resetTurn() {
    // 1. 効果をデータ構造からクリア
    gameData.dice.forEach(die => die.valueModifiers = []);
    gameData.operators.forEach(op => {
        op.op = '+'; // 演算子を初期値に戻す
        op.opModifiers = [];
    });
    // 👈 リセット処理にグループ化情報のクリアを追加
    gameData.groupingRanges = []; 

    // 2. ログをクリア
    gameData.usedCardsLog = [];

    // 3. deckManagerの状態もリセット（手札を再利用可能にする）
    const gameState = getGameState();
    gameState.currentDeck.forEach(c => c.used = false);

    // 4. UIの更新
    renderDiceFormula(gameData);
    renderHand(gameState.currentDeck); 
}