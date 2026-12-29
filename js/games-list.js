/* あそびの一覧（ホームと感想ページで使う）。あそびを足したらここにも足す。 */
window.GAME_CATS = [
  { key: 'rhythm', title: '🥁 リズム', note: '音に合わせてたたく' },
  { key: 'memory', title: '🧠 きおく', note: 'おぼえる' },
  { key: 'calc', title: '🔢 けいさん', note: '数をあつかう' },
];

window.GAMES = [
  {
    id: 'tataki',
    cat: 'rhythm',
    emoji: '🥁',
    title: 'リズムたたき',
    desc: '落ちてくる玉を、左右のたいこでタイミングよくたたく。',
    tag: 'リズム・左右の使い分け',
    href: 'games/tataki.html',
  },
  {
    id: 'keisan',
    cat: 'rhythm',
    emoji: '🧮',
    title: 'リズム＋けいさん',
    desc: 'たいこをたたき続けながら、けいさんにも答える。',
    tag: '2つのことを同時に',
    href: 'games/keisan.html',
  },
  {
    id: 'iro',
    cat: 'rhythm',
    emoji: '🎨',
    title: '色ことばリズム',
    desc: '文字と色がおなじときだけたたく。ちがうときはがまん。',
    tag: '見きわめ・がまん',
    href: 'games/iro.html',
  },
  {
    id: 'mane',
    cat: 'rhythm',
    emoji: '👂',
    title: 'リズムまねっこ',
    desc: 'お手本のリズムをおぼえて、同じようにたたく。',
    tag: 'おぼえる',
    href: 'games/mane.html',
  },
  {
    id: 'eawase',
    cat: 'memory',
    emoji: '🃏',
    title: '絵あわせ',
    desc: 'ふせたカードをめくって、同じ絵を2まいそろえる。',
    tag: '場所をおぼえる',
    href: 'games/eawase.html',
  },
  {
    id: 'keisan10',
    cat: 'calc',
    emoji: '🔢',
    title: 'けいさん10もん',
    desc: '自分のペースで10問。答えを4つの中からえらぶ。',
    tag: 'けいさん',
    href: 'games/keisan10.html',
  },
];
