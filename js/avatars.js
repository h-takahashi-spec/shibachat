// ハルの見た目（2条件）。どちらもオリジナルのイラスト。
// 背景の色・線の太さ・目と口の形・大きさをそろえて、違いが「種族」だけになるようにしています。
(function () {
  const LINE = '#3a2a20';
  const BG = '#ffe9c7';

  const shiba = `
<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" class="avatar-svg" role="img" aria-label="ハル">
  <circle cx="100" cy="100" r="96" fill="${BG}"/>
  <g stroke="${LINE}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
    <!-- 胴 -->
    <path d="M52 196 C54 158 74 146 100 146 C126 146 146 158 148 196 Z" fill="#e3913f"/>
    <path d="M78 196 C80 170 88 160 100 160 C112 160 120 170 122 196 Z" fill="#fff7ea" stroke="none"/>
    <!-- 耳 -->
    <path d="M50 78 L58 30 L92 58 Z" fill="#e3913f"/>
    <path d="M150 78 L142 30 L108 58 Z" fill="#e3913f"/>
    <path d="M60 66 L63 44 L80 58 Z" fill="#f6c9a0" stroke="none"/>
    <path d="M140 66 L137 44 L120 58 Z" fill="#f6c9a0" stroke="none"/>
    <!-- 顔 -->
    <path d="M42 100 C42 66 68 50 100 50 C132 50 158 66 158 100 C158 134 132 156 100 156 C68 156 42 134 42 100 Z" fill="#e3913f"/>
    <!-- 白い部分（裏白） -->
    <path d="M58 116 C64 100 82 98 100 108 C118 98 136 100 142 116 C140 140 122 152 100 152 C78 152 60 140 58 116 Z" fill="#fff7ea" stroke="none"/>
    <ellipse cx="74" cy="80" rx="7" ry="4" fill="#fff7ea" stroke="none"/>
    <ellipse cx="126" cy="80" rx="7" ry="4" fill="#fff7ea" stroke="none"/>
  </g>
  <!-- 目・鼻・口 -->
  <g class="eyes">
    <ellipse cx="78" cy="98" rx="6" ry="7.5" fill="${LINE}"/>
    <ellipse cx="122" cy="98" rx="6" ry="7.5" fill="${LINE}"/>
    <circle cx="80" cy="95" r="2" fill="#fff"/><circle cx="124" cy="95" r="2" fill="#fff"/>
  </g>
  <ellipse cx="100" cy="116" rx="8" ry="5.5" fill="${LINE}"/>
  <path d="M86 128 Q100 140 114 128" fill="none" stroke="${LINE}" stroke-width="4" stroke-linecap="round"/>
  <ellipse cx="64" cy="118" rx="8" ry="5" fill="#f4a9a0" opacity=".55"/>
  <ellipse cx="136" cy="118" rx="8" ry="5" fill="#f4a9a0" opacity=".55"/>
</svg>`;

  const man = `
<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" class="avatar-svg" role="img" aria-label="ハル">
  <circle cx="100" cy="100" r="96" fill="${BG}"/>
  <g stroke="${LINE}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
    <!-- 胴（シャツとジャケット） -->
    <path d="M40 198 C42 162 66 148 100 148 C134 148 158 162 160 198 Z" fill="#56657a"/>
    <path d="M84 150 L100 176 L116 150 Z" fill="#f4f1ea"/>
    <path d="M100 176 L94 198 M100 176 L106 198" fill="none"/>
    <!-- 首 -->
    <path d="M86 132 L86 150 Q100 158 114 150 L114 132 Z" fill="#efc7a2"/>
    <!-- 耳 -->
    <ellipse cx="52" cy="100" rx="9" ry="13" fill="#efc7a2"/>
    <ellipse cx="148" cy="100" rx="9" ry="13" fill="#efc7a2"/>
    <!-- 顔 -->
    <path d="M54 92 C54 60 74 44 100 44 C126 44 146 60 146 92 L146 104 C146 132 126 148 100 148 C74 148 54 132 54 104 Z" fill="#efc7a2"/>
    <!-- 髪（短め・横分け） -->
    <path d="M52 92 C48 56 72 34 102 34 C132 34 154 54 148 92 C144 78 138 66 128 60 C112 66 86 64 70 58 C60 66 56 78 52 92 Z" fill="#3b3029"/>
    <!-- 眉 -->
    <path d="M70 82 Q78 77 88 81" fill="none"/>
    <path d="M112 81 Q122 77 130 82" fill="none"/>
  </g>
  <!-- 目・鼻・口（柴犬と同じ形・大きさ） -->
  <g class="eyes">
    <ellipse cx="78" cy="98" rx="6" ry="7.5" fill="${LINE}"/>
    <ellipse cx="122" cy="98" rx="6" ry="7.5" fill="${LINE}"/>
    <circle cx="80" cy="95" r="2" fill="#fff"/><circle cx="124" cy="95" r="2" fill="#fff"/>
  </g>
  <path d="M100 104 Q104 114 98 118" fill="none" stroke="${LINE}" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M86 128 Q100 140 114 128" fill="none" stroke="${LINE}" stroke-width="4" stroke-linecap="round"/>
  <path d="M74 136 Q100 154 126 136" fill="none" stroke="#9c8574" stroke-width="2" stroke-dasharray="1 5" stroke-linecap="round" opacity=".7"/>
  <ellipse cx="64" cy="118" rx="8" ry="5" fill="#f4a9a0" opacity=".45"/>
  <ellipse cx="136" cy="118" rx="8" ry="5" fill="#f4a9a0" opacity=".45"/>
</svg>`;

  window.AVATARS = { shiba: shiba, man: man };
  window.COND_LABEL = { shiba: '柴犬', man: '大人の男性' };
})();
