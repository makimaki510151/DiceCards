// gameCore.js (ゲームの中核ロジック)

import { getGameState, saveHighScore } from './deckManager.js';
import { getCardData } from './cards.js';
import { updateDisplay, renderDiceFormula, showGameOverScreen, renderHand, finalizeDieDisplay } from './uiRenderer.js'; // 👈 finalizeDieDisplay を追加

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
    phase: 'CARD_USE', // 'CARD_USE', 'ROLLING', 'RESULT'
    currentScore: 0,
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

    // デッキマネージャーから手札を再描画するため、usedフラグをリセット
    const gameState = getGameState();
    gameState.currentDeck.forEach(c => c.used = false);

    renderDiceFormula(gameData);
    updateDisplay();
    renderHand(gameState.currentDeck);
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

    const card = getCardData(cardId);
    if (!card) return false;

    // カードをログに追加し、UI上で「使用済み」としてマーク
    const usedCard = {
        cardId: cardId,
        targetType: card.target,
        targetIndex: targetIndex
    };
    gameData.usedCardsLog.push(usedCard);

    // deckManagerの状態も更新
    const gameState = getGameState();
    gameState.currentDeck[handIndex].used = true;

    applyLoggedCardEffects(usedCard);
    renderDiceFormula(gameData); // 効果適用後の計算式を反映

    // 全てのカードが使用されたかチェック
    const allUsed = gameState.currentDeck.every(c => c.used);
    document.getElementById('roll-dice-button').disabled = !allUsed;
    document.getElementById('reset-turn-button').disabled = false;

    return true;
}

/**
 * ログに記録されたカード効果をデータ構造に適用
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
        gameData.operators[usedCard.targetIndex].op = card.effect.value; // '+' -> 'x'
    } else if (card.type === 'Formula' && card.target === 'Operator') {
        gameData.operators[usedCard.targetIndex].opModifiers.push(card.effect); // スワップ効果
    }
}


// --- ダイスロールとスコア計算ロジック ---

/**
 * 最終ダイスロールを実行し、スコアを計算
 */
export async function finalizeRollAndCalculate() {
    // 1. ロール準備とボタン無効化
    gameData.phase = 'ROLLING';
    document.getElementById('game-phase').textContent = 'ダイスロール中...';
    document.getElementById('roll-dice-button').disabled = true;
    document.getElementById('reset-turn-button').disabled = true;

    // 2. ダイスロール (0-9)
    gameData.dice.forEach(die => {
        die.rolledValue = Math.floor(Math.random() * 10); // 0から9
    });

    // 3. UIのローリングアニメーション表示を開始 (renderDiceFormulaでROLLINGフェーズのアニメーションを開始)
    renderDiceFormula(gameData, false); // finalized=falseでローリングアニメーション開始

    // 4. ダイス値の最終確定 (Valueカードの効果適用)
    finalizeDiceValues();

    // 5. (NEW) ダイスを左から順番に停止させる
    const stopDuration = 500; // ダイス1つあたりの停止時間
    for (let i = 0; i < gameData.dice.length; i++) {
        await new Promise(resolve => setTimeout(resolve, stopDuration));

        // 停止アニメーションの表示（`uiRenderer.js`の新しい関数を呼び出し）
        finalizeDieDisplay(i, gameData.dice[i].finalValue);
    }

    // 6. スワップ効果の適用 (Formulaカードの効果適用) - 最終値が確定した後に適用
    applyFormulaModifiers();

    // 7. スコアの計算
    calculateScore();

    // 8. ゲーム終了処理とUI更新
    gameData.phase = 'RESULT';
    document.getElementById('game-phase').textContent = '結果確定！';
    updateDisplay();

    const gameState = getGameState();
    saveHighScore(gameData.currentScore);

    // 9. ゲーム終了画面表示
    showGameOverScreen(gameData.currentScore, gameState.highScore);

    // (OLD: 削除)
    // const rollDuration = 1000;
    // renderDiceFormula(gameData, true); // finalized=trueで確定値表示
    // await new Promise(resolve => setTimeout(resolve, rollDuration));
    // finalizeDiceValues();
    // applyFormulaModifiers();
    // calculateScore();
    // gameData.phase = 'RESULT';
    // document.getElementById('game-phase').textContent = '結果確定！';
    // updateDisplay();
    // const gameState = getGameState();
    // saveHighScore(gameData.currentScore);
    // showGameOverScreen(gameData.currentScore, gameState.highScore);
}

/**
 * Valueカードの効果を適用してダイスの最終値を確定
 */
function finalizeDiceValues() {
    gameData.dice.forEach(die => {
        let value = die.rolledValue;

        die.valueModifiers.forEach(mod => {
            if (mod.type === 'set') {
                value = mod.value; // 9固定
            } else if (mod.type === 'add') {
                value += mod.value; // +3, +1
            }
        });

        // 最大値9、最小値0を超えないように制限
        die.finalValue = Math.min(Math.max(0, value), MAX_DIE_VALUE);
    });
}

/**
 * Formulaカードの効果（スワップ）を適用
 */
function applyFormulaModifiers() {
    // スワップはオペレーターに付随するため、オペレーターのインデックスを基に行う
    gameData.operators.forEach((opEntry, opIndex) => {
        if (opEntry.opModifiers.some(mod => mod.type === 'swap')) {
            const die1Index = opIndex;
            const die2Index = opIndex + 1;

            // 最終値を入れ替える
            const tempValue = gameData.dice[die1Index].finalValue;
            gameData.dice[die1Index].finalValue = gameData.dice[die2Index].finalValue;
            gameData.dice[die2Index].finalValue = tempValue;
        }
    });
}


/**
 * 最終的な計算式でスコアを計算
 * 🌟 演算子優先順位（乗算 > 加算）で計算する
 */
function calculateScore() {
    const terms = [];
    const operators = [];

    gameData.dice.forEach(die => terms.push(die.finalValue));
    gameData.operators.forEach(op => operators.push(op.op));

    // 1. 乗算の実行 (優先順位の高い '*' を先に処理)
    let tempTerms = [...terms];
    let tempOps = [...operators];

    // 後ろから見ていくことで、配列操作時のインデックスずれを防ぐ
    for (let i = tempOps.length - 1; i >= 0; i--) {
        if (tempOps[i] === 'x') {
            const result = tempTerms[i] * tempTerms[i + 1];

            tempTerms.splice(i + 1, 1);
            tempTerms[i] = result;

            tempOps.splice(i, 1);
        }
    }

    // 2. 加算の実行
    let finalScore = tempTerms[0] !== undefined ? tempTerms[0] : 0;

    for (let i = 0; i < tempOps.length; i++) {
        // この時点で残っている演算子は全て '+'
        finalScore += tempTerms[i + 1];
    }

    gameData.currentScore = finalScore;
}