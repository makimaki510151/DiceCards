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
    
    // 3. 'group_die' カードのロジックをここに直接実装 (削除し、applyLoggedCardEffects に移す)
    // 旧バージョンのグループ化ロジックは削除し、applyLoggedCardEffectsで一元管理します。
    /* if (cardEffect.type === 'group_die' && cardTarget === 'Die') {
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
    */
    // 👈 'group_die'以外のカードは、以下の既存のapplyLoggedCardEffectsで処理

    // カードをログに追加し、UI上で「使用済み」としてマーク
    const usedCard = {
        cardId: cardId,
        targetType: cardTarget,
        targetIndex: targetIndex
    };
    // ターゲットが必要なカードなのにtargetIndexがない場合は弾く
    if (cardTarget !== 'None' && targetIndex === null) {
        return false;
    }
    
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
        
        // 🌟 演算子グループ化 (x+x) - Opをターゲット
        if (card.target === 'Operator' && card.effect.type === 'group_op') {
            const opIndex = usedCard.targetIndex; // Operator index (0-3)
            // 演算子 O[i] を挟む D[i] O[i] D[i+1] をグループ化
            const newGroup = { start: opIndex, end: opIndex + 1 }; 
            
            if (!gameData.groupingRanges.some(g => g.start === newGroup.start && g.end === newGroup.end)) {
                 gameData.groupingRanges.push(newGroup);
            }
        } 
        // 🌟 ダイスグループ化 (x+x+x) - Dieをターゲット
        else if (card.target === 'Die' && card.effect.type === 'group_die') {
            const dieIndex = usedCard.targetIndex; // Die index (0-4)
            // 選択したダイス D[i] を挟む D[i-1] O[i-1] D[i] O[i] D[i+1] をグループ化
            // ターゲットダイスはインデックス 1, 2, 3 のみ有効 (D0とD4は不可)
            if (dieIndex >= 1 && dieIndex <= NUM_DICE - 2) { 
                 const newGroup = { start: dieIndex - 1, end: dieIndex + 1 };
                 if (!gameData.groupingRanges.some(g => g.start === newGroup.start && g.end === newGroup.end)) {
                     gameData.groupingRanges.push(newGroup);
                 }
            } else {
                // 不正なターゲットが選択された場合、グループ化は行わない
                console.warn(`Invalid target die index ${dieIndex} for group_die card.`);
            }
            // group_die は計算ロジック用にmodを記録（既存のロジックを保持）
            gameData.dice[usedCard.targetIndex].valueModifiers.push(card.effect);
        } 
        // Formula type の Operator/Die ターゲットで、grouping 以外の効果の場合 (例: swap_adjacent)
        else if (card.target === 'Operator') {
            gameData.operators[usedCard.targetIndex].opModifiers.push(card.effect); 
        } else if (card.target === 'Die') {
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
 * ダイス値の最終確定 (Valueカードの効果適用)
 */
function finalizeDiceValues() {
    gameData.dice.forEach(die => {
        let finalValue = die.rolledValue;

        die.valueModifiers.forEach(mod => {
            if (mod.type === 'set') {
                finalValue = mod.value;
            } else if (mod.type === 'add') {
                finalValue += mod.value;
            } else if (mod.type === 'invert') {
                finalValue = MAX_DIE_VALUE - finalValue; // 9 - value
            }
            // 0-9の範囲に収める
            if (finalValue < 0) finalValue = 0;
            if (finalValue > MAX_DIE_VALUE) finalValue = MAX_DIE_VALUE;
        });

        die.finalValue = finalValue;
    });
}

// /**
//  * スワップ効果の適用 (Formulaカードの効果適用)
//  * NOTE: スワップは計算順序に影響しないため、ここでは未実装
//  */
// function applyFormulaModifiers() {
//     // 将来的に計算順序を変えるFormulaカード（例：入れ替え）のための予約
// }

/**
 * 計算式を評価し、スコアを計算する
 */
function calculateScore() {
    // 1. 最終値を取得
    const terms = gameData.dice.map(d => d.finalValue);
    const ops = gameData.operators.map(o => o.op);

    // 2. グループ化された計算を優先して実行
    // D[i] O[i] D[i+1] をグループ化する場合、{ start: i, end: i + 1 }
    // D[i-1] O[i-1] D[i] O[i] D[i+1] をグループ化する場合、{ start: i-1, end: i+1 }

    // 計算実行のために、項(terms)と演算子(ops)のコピーを作成
    let tempTerms = [...terms];
    let tempOps = [...ops];

    // groupingRangesに基づいて、グループ内の計算を先に実行
    // 逆順に処理することで、インデックスのずれを回避 (例: [1, 3]と[2, 4]のグループが同時に存在する場合など)
    // ただし、現在のゲームルールではグループの重複は防いでいるので順序は重要ではない。
    // 簡略化のため、最も大きい範囲から順に処理
    const sortedRanges = [...gameData.groupingRanges].sort((a, b) => (b.end - b.start) - (a.end - a.start));

    for (const group of sortedRanges) {
        // グループの開始ダイスインデックス: group.start
        // グループの終了ダイスインデックス: group.end
        // グループ内の演算子インデックス: group.start から group.end - 1

        let groupResult = tempTerms[group.start];
        const initialOperatorIndex = group.start;

        // グループ内の計算 (左から順に乗算、加算の順)
        for (let i = group.start; i < group.end; i++) {
            const op = tempOps[initialOperatorIndex]; // 演算子は常に元の配列のインデックスを使用
            const nextTerm = tempTerms[i + 1];

            if (op === 'x') {
                groupResult *= nextTerm;
            } else {
                groupResult += nextTerm;
            }
        }
        
        // 変更された項と演算子を削除し、結果を挿入
        const numTermsToRemove = group.end - group.start; // 削除する項の数 (D[i+1]...D[end])
        const numOpsToRemove = numTermsToRemove;         // 削除する演算子の数 (O[i]...O[end-1])

        // 項の更新: D[start]からD[end]までの項を groupResult に置き換え
        tempTerms.splice(group.start, numTermsToRemove + 1, groupResult);
        
        // 演算子の削除: O[start]からO[end-1]までの演算子を削除
        tempOps.splice(group.start, numOpsToRemove);
    }
    
    // 3. 残りの乗算の実行 (結合法則に従い、右から左に実行)
    // グループ化がない場合、結合順序は左から右であるため、乗算の優先度はそのままでOK
    for (let i = tempOps.length - 1; i >= 0; i--) {
        if (tempOps[i] === 'x') {
            // 右から左へ処理
            const result = tempTerms[i] * tempTerms[i + 1];
            tempTerms.splice(i + 1, 1);
            tempTerms[i] = result;
            tempOps.splice(i, 1);
        }
    }

    // 4. 残りの加算の実行 (左から右に実行)
    let finalScore = tempTerms[0] !== undefined ? tempTerms[0] : 0;

    for (let i = 0; i < tempOps.length; i++) {
        finalScore += tempTerms[i + 1];
    }

    gameData.currentScore = finalScore;
}

/**
 * 最終ダイスロールを実行し、スコアを計算
 */
export async function finalizeRollAndCalculate() {
    // 1. フェーズの切り替えとボタンの無効化
    gameData.phase = 'ROLLING';
    document.getElementById('game-phase').textContent = 'ダイスロール中...';
    document.getElementById('roll-dice-button').disabled = true;
    document.getElementById('reset-turn-button').disabled = true;

    // 2. ダイスロール (0-9)
    gameData.dice.forEach(die => {
        die.rolledValue = Math.floor(Math.random() * 10); // 0から9
    });
    renderDiceFormula(gameData, false);

    // 3. ダイスのアニメーション開始 (uiRenderer.js側で実行)

    // 4. ダイス値の最終確定 (Valueカードの効果適用)
    finalizeDiceValues();

    // 5. ダイスを左から順番に停止させる
    const stopDuration = 500;
    for (let i = 0; i < gameData.dice.length; i++) {
        await new Promise(resolve => setTimeout(resolve, stopDuration));
        finalizeDieDisplay(i, gameData.dice[i].finalValue);
    }

    renderDiceFormula(gameData, true); // 確定した表示に切り替え

    // 6. スワップ効果の適用 (Formulaカードの効果適用) - 最終値が確定した後に適用
    // applyFormulaModifiers(); // 現在、未実装

    // 7. 計算式文字列の生成 (NEW)
    setFinalFormulaExpression();

    // 8. スコアの計算 (既存の calculateScore)
    calculateScore();

    // 9. ゲーム終了処理とUI更新
    gameData.phase = 'RESULT';
    document.getElementById('game-phase').textContent = `結果 (スコア: ${gameData.currentScore})`;
    
    const gameState = getGameState();
    saveHighScore(gameData.currentScore);

    // ハイスコアを更新してUIを再描画
    updateDisplay(); 

    // ゲーム終了オーバーレイの表示
    showGameEndOverlay(gameData.currentScore, gameState.highScore);
}

/**
 * カード使用をリセットし、ダイス・オペレーターへの効果を取り消す
 */
export function resetTurn() {
    // 1. 効果をデータ構造からクリア
    gameData.dice.forEach(die => die.valueModifiers = []);
    gameData.operators.forEach(op => {
        op.op = '+';
        op.opModifiers = [];
    });
    gameData.usedCardsLog = [];
    gameData.groupingRanges = []; // 👈 グループ化もリセット
    
    // 2. 使用済みフラグをリセット (deckManager側で処理)
    const gameState = getGameState();
    gameState.currentDeck.forEach(c => c.used = false);

    // 3. UIを更新
    renderDiceFormula(gameData);
    renderHand(gameState.currentDeck);
}