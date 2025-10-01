// main.js (全体の初期化とイベント管理)

import {
    getGameState, renderCardPool, finalizeDeck
} from './deckManager.js';
import {
    resetGame, finalizeRollAndCalculate, useCard
} from './gameCore.js';
import {
    showTitleScreen as uiShowTitleScreen, showDeckSelectionScreen, updateDisplay, renderHand 
} from './uiRenderer.js';


// --- DOM要素の取得 ---
const $titleScreen = document.getElementById('title-screen');
const $deckSelectionScreen = document.getElementById('deck-selection-screen');
const $gameContainer = document.getElementById('game-container');
// 👈 $gameoverScreen の取得は削除（代わりにuiRendererでオーバーレイを制御）

// --- 画面切り替えヘルパー関数 ---
/** 画面全体を制御し、指定した画面を表示する */
export function showScreen(screenElement) {
    // 👈 存在する要素のみを処理リストに残す
    [$titleScreen, $deckSelectionScreen, $gameContainer].forEach(el => {
        if (el) { // 念のためnullチェック
             el.classList.add('hidden');
        }
    });
    screenElement.classList.remove('hidden');
}


// --- イベントリスナーの設定 ---
document.addEventListener('DOMContentLoaded', () => {

    const gameState = getGameState();
    showScreen($titleScreen);
    updateDisplay(); // ハイスコアをロードして表示

    // --- タイトル画面 ---
    document.getElementById('start-deck-selection-button').addEventListener('click', () => {
        showDeckSelectionScreen();
        renderCardPool();
    });

    // --- デッキ選択画面 ---
    document.getElementById('back-to-title-button-select').addEventListener('click', uiShowTitleScreen);

    document.getElementById('confirm-deck-button').addEventListener('click', () => {
        finalizeDeck();
        resetGame(); // gameCoreの初期化とUI描画
        document.getElementById('game-phase').textContent = 'カード使用';
        document.getElementById('roll-dice-button').disabled = true;
        document.getElementById('reset-turn-button').disabled = true;
        updateDisplay();
        showScreen($gameContainer); // 👈 デッキ確定後にゲーム画面へ遷移
    });

    // --- ゲーム画面 ---\

    // ダイスを振るボタン
    document.getElementById('roll-dice-button').addEventListener('click', finalizeRollAndCalculate);

    // カード使用リセットボタン
    document.getElementById('reset-turn-button').addEventListener('click', () => {
        const gameState = getGameState();
        gameState.currentDeck.forEach(c => c.used = false);

        renderHand(gameState.currentDeck); 
        document.getElementById('roll-dice-button').disabled = true;
        document.getElementById('reset-turn-button').disabled = true;
    });

    // タイトルに戻るボタン
    document.getElementById('quit-game-button').addEventListener('click', () => {
        if (confirm('ゲームを破棄してタイトルに戻りますか？')) {
            uiShowTitleScreen();
        }
    });

    // --- ゲーム終了オーバーレイ ---
    // 👈 index.htmlの要素に合わせるため、idを 'restart-button' のままにしておく
    document.getElementById('restart-button').addEventListener('click', () => {
        resetGame(); // ゲームをリセットし、オーバーレイを非表示にする
        // showScreen($gameContainer) は不要、resetGame内で処理される
    });
});