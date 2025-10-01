// cards.js

/**
 * カードの基本データと効果の定義
 * type: 'Value' (ダイス値の変更), 'Operator' (演算子の変更), 'Formula' (計算式の変更)
 * target: 'Die' (ダイススロット), 'Operator' (オペレータースロット), 'None' (ターゲットなし/全体)
 */
export const ALL_CARDS = [
    {
        id: 'set_four', // 👈 変更: 'set_nine' から 'set_four' へ
        name: 'ダイス固定 (4)',
        type: 'Value',
        target: 'Die',
        description: '選択したダイスの値を確定ロール時に4にする。',
        effect: { type: 'set', value: 4 } // 👈 変更: value 9 から 4 へ
    },
    {
        id: 'mult_op', // 変更なし
        name: '乗算',
        type: 'Operator',
        target: 'Operator',
        description: '選択した演算子を「+」から「x」に変更する。',
        effect: { type: 'set', value: 'x' }
    },
    {
        id: 'plus_two', // 👈 変更: 'plus_three' から 'plus_two' へ
        name: 'ダイス増強 (+2)',
        type: 'Value',
        target: 'Die',
        description: '選択したダイスの最終値に+2する（最大9）。',
        effect: { type: 'add', value: 2 } // 👈 変更: value 3 から 2 へ
    },
    {
        id: 'group_op', // 👈 変更: 'swap_adjacent' から 'group_op' へ
        name: 'グループ化 (演算子)',
        type: 'Formula',
        target: 'Operator',
        description: '選択した演算子を挟む2つのダイスの計算を括弧で囲み、優先させる。',
        // 👈 新しい効果タイプ: 'group_op' を定義 (gameCore.jsでの処理が必要)
        effect: { type: 'group_op' }
    },
    {
        id: 'group_die', // 👈 新規追加: 'group_die'
        name: 'グループ化 (ダイス)',
        type: 'Formula',
        target: 'Die',
        description: '選択したダイスを挟む2つの演算子の計算を括弧で囲み、優先させる。',
        // 👈 新しい効果タイプ: 'group_die' を定義 (gameCore.jsでの処理が必要)
        effect: { type: 'group_die' }
    },
    {
        id: 'all_plus_one', // 変更なし
        name: '全体ブースト (+1)',
        type: 'Value',
        target: 'None',
        description: '全ダイスの最終値に+1する（最大9）。',
        effect: { type: 'add', value: 1 }
    },
    {
        id: 'invert_value', // 👈 新規追加: 'invert_value'
        name: '値反転',
        type: 'Value',
        target: 'Die',
        description: '選択したダイスの値を確定ロール時に反転する (0↔9, 1↔8, ...)。',
        // 👈 新しい効果タイプ: 'invert' を定義 (gameCore.jsでの処理が必要)
        effect: { type: 'invert' }
    }
];

/**
 * 指定されたIDのカードの基本データを取得
 */
export function getCardData(cardId) {
    return ALL_CARDS.find(card => card.id === cardId);
}

/**
 * カードデータを基にHTMLを生成
 */
export function renderCardHTML(card, index, listType = 'hand') {
    const isHand = listType === 'hand';
    return `
        <div class="card-item ${isHand ? '' : 'card-item-selectable'}" 
             data-card-id="${card.id}" 
             data-hand-index="${isHand ? index : ''}"
             data-target-type="${card.target}">
            <h4>${card.name}</h4>
            <p>${card.description}</p>
            <p class="card-type">[${card.type} / 対象: ${card.target === 'Die' ? 'ダイス' : card.target === 'Operator' ? '演算子' : '全体'}]</p>
        </div>
    `;
}