// main.js (全体の初期化とイベント管理)

import {
    getGameState, renderCardPool, finalizeDeck
} from './deckManager.js';
import {
    resetGame, finalizeRollAndCalculate, useCard
} from './gameCore.js';
import {
    showTitleScreen as uiShowTitleScreen, showDeckSelectionScreen, updateDisplay, renderHand // 🌟 renderHandを追加
} from './uiRenderer.js';


// --- DOM要素の取得 ---
const $titleScreen = document.getElementById('title-screen');
const $deckSelectionScreen = document.getElementById('deck-selection-screen');
const $gameContainer = document.getElementById('game-container');
const $gameoverScreen = document.getElementById('gameover-screen');

// --- 画面切り替えヘルパー関数 ---
/** 画面全体を制御し、指定した画面を表示する */
export function showScreen(screenElement) {
    [$titleScreen, $deckSelectionScreen, $gameContainer, $gameoverScreen].forEach(el => {
        el.classList.add('hidden');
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
        gameState.selectedCards = []; // 選択デッキをリセット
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
    });

    // --- ゲーム画面 ---

    // ダイスを振るボタン
    document.getElementById('roll-dice-button').addEventListener('click', finalizeRollAndCalculate);

    // カード使用リセットボタン
    document.getElementById('reset-turn-button').addEventListener('click', () => {
        const gameState = getGameState();
        gameState.currentDeck.forEach(c => c.used = false);

        renderHand(gameState.currentDeck); // 🌟 renderHandを直接呼び出し
        document.getElementById('roll-dice-button').disabled = true;
        document.getElementById('reset-turn-button').disabled = true;
    });

    // タイトルに戻るボタン
    document.getElementById('quit-game-button').addEventListener('click', () => {
        if (confirm('ゲームを破棄してタイトルに戻りますか？')) {
            uiShowTitleScreen();
        }
    });

    // --- ゲームオーバー画面 ---
    document.getElementById('restart-button').addEventListener('click', () => {
        showDeckSelectionScreen();
        gameState.selectedCards = []; // 選択デッキをリセット
        renderCardPool();
    });
});